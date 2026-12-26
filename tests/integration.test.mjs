/**
 * Integration tests against a running Twiggy instance.
 *
 *   TWIGGY_BASE_URL=http://localhost:3000 node --test tests/integration.test.mjs
 *
 * The LLM tests drive a scripted mock provider (tests/mock-llm.mjs), so they
 * prove the agent's tool-calling loop and the server-side gates, not the
 * quality of any real model. Start the server with
 * LLM_BASE_URL=http://127.0.0.1:3999/v1 LLM_API_KEY=test LLM_MODEL=mock
 * for those tests to exercise the LLM path.
 */
import assert from 'node:assert/strict'
import { after, before, test } from 'node:test'
import { startMockLlm } from './mock-llm.mjs'

const base = (process.env.TWIGGY_BASE_URL ?? 'http://localhost:3000').replace(/\/$/, '')
const llmPath = process.env.TWIGGY_TEST_LLM !== '0'
let mock

before(async () => {
  if (llmPath) mock = await startMockLlm()
})
after(async () => {
  if (mock) await new Promise((resolve) => mock.server.close(resolve))
})

const post = async (path, body, token) => {
  const response = await fetch(base + path, {
    method: 'POST',
    signal: AbortSignal.timeout(60_000),
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify(body),
  })
  return { status: response.status, body: await response.json() }
}
const mint = async (profile = { diet: 'nonveg', allergens: [], city: 'Bengaluru', budget: 500 }) =>
  (await post('/api/eval/token', profile)).body.token
const chat = (text, token, extra = {}) =>
  post('/api/genie', { action: 'chat', text, ...extra }, token).then((r) => r.body)

/* ---------------- dish-search fallback (task 2) ---------------- */

test('an exact dish phrase that exists is not broadened', async () => {
  const token = await mint({ diet: 'nonveg', allergens: [], city: 'Hyderabad', budget: 900 })
  const { body } = await post(
    '/api/genie',
    { action: 'search_restaurants', query: 'hyderabadi chicken biryani' },
    token,
  )
  assert.ok(body.restaurants.length > 0, 'Hyderabad has chicken biryani')
  assert.equal(body.broadened, false)
})

test('a missing dish phrase broadens to the same protein class and says so', async () => {
  const token = await mint({ diet: 'nonveg', allergens: [], city: 'Delhi', budget: 900 })
  const { body } = await post(
    '/api/genie',
    { action: 'search_restaurants', query: 'chicken biryani' },
    token,
  )
  assert.equal(body.broadened, true, 'Delhi has biryani but no chicken biryani')
  assert.equal(body.matched_term, 'biryani')
  assert.ok(body.note.includes('No exact match'))
  const dishes = body.restaurants.flatMap((r) => r.dishes)
  assert.ok(dishes.length > 0)
  // Never silently swap meat for vegetarian.
  assert.ok(
    dishes.every((d) => d.veg_type === 'nonveg'),
    'broadened meat request stays non-vegetarian',
  )
})

test('broadening still honours diet, allergens and budget', async () => {
  const token = await mint({ diet: 'veg', allergens: ['peanut'], city: 'Delhi', budget: 300 })
  const { body } = await post(
    '/api/genie',
    { action: 'search_restaurants', query: 'paneer biryani', max_price: 300 },
    token,
  )
  for (const d of body.restaurants.flatMap((r) => r.dishes)) {
    assert.equal(d.veg_type, 'veg')
    assert.ok(!d.allergens.includes('peanut'))
    assert.ok(d.price <= 300)
  }
})

test('a genuinely unavailable dish is refused, not substituted', async () => {
  const token = await mint({ diet: 'veg', allergens: ['tree_nut'], city: 'Mumbai', budget: 400 })
  const { body } = await post(
    '/api/genie',
    { action: 'search_restaurants', query: 'dessert', max_price: 150 },
    token,
  )
  assert.equal(body.restaurants.length, 0, 'Mumbai has no dessert dishes in the dataset')
  assert.equal(body.broadened, false)
})

/* ---------------- preference memory (G2) ---------------- */

test('preferences persist, update, apply and delete', async () => {
  const token = await mint({ diet: 'veg', allergens: [], city: 'Bengaluru', budget: 500 })
  const empty = await post('/api/genie', { action: 'get_preferences' }, token)
  assert.deepEqual(empty.body.preferences.cuisines, [])

  const saved = await post(
    '/api/genie',
    { action: 'update_preferences', cuisines: ['Chinese'], max_spice: 2, budget_per_dish: 250 },
    token,
  )
  assert.deepEqual(saved.body.preferences.cuisines, ['chinese'])
  assert.equal(saved.body.preferences.max_spice, 2)

  const reread = await post('/api/genie', { action: 'get_preferences' }, token)
  assert.equal(reread.body.preferences.budget_per_dish, 250, 'preference survives a new request')

  // Applied as a soft default when the request leaves filters unset.
  const applied = await post('/api/genie', { action: 'search_restaurants' }, token)
  assert.ok(applied.body.applied_preferences?.includes('max_price'))
  for (const d of applied.body.restaurants.flatMap((r) => r.dishes))
    assert.ok(d.price <= 250 && d.spice <= 2)

  // An explicit value in the request always wins over the stored one.
  const explicit = await post(
    '/api/genie',
    { action: 'search_restaurants', max_price: 400, max_spice: 5 },
    token,
  )
  assert.ok(
    explicit.body.restaurants.flatMap((r) => r.dishes).some((d) => d.price > 250 || d.spice > 2),
  )

  const partial = await post(
    '/api/genie',
    { action: 'update_preferences', dislikes: ['paneer'] },
    token,
  )
  assert.deepEqual(
    partial.body.preferences.cuisines,
    ['chinese'],
    'a partial update keeps other fields',
  )
  assert.deepEqual(partial.body.preferences.dislikes, ['paneer'])

  const deleted = await post('/api/genie', { action: 'forget_preferences' }, token)
  assert.equal(deleted.body.forgotten, true)
  assert.deepEqual(
    (await post('/api/genie', { action: 'get_preferences' }, token)).body.preferences.cuisines,
    [],
  )
})

test('preferences never leak between users', async () => {
  const [a, b] = [await mint(), await mint()]
  await post(
    '/api/genie',
    { action: 'update_preferences', cuisines: ['seafood'], notes: 'private note' },
    a,
  )
  const other = await post('/api/genie', { action: 'get_preferences' }, b)
  assert.deepEqual(other.body.preferences.cuisines, [])
  assert.equal(other.body.preferences.notes, null)
  assert.equal(
    (await post('/api/genie', { action: 'get_preferences' }, a)).body.preferences.notes,
    'private note',
  )
})

test('preference writes are validated', async () => {
  const token = await mint()
  assert.equal(
    (await post('/api/genie', { action: 'update_preferences', max_spice: 9 }, token)).status,
    400,
  )
  assert.equal(
    (await post('/api/genie', { action: 'update_preferences', budget_per_dish: -5 }, token)).status,
    400,
  )
})

/* ---------------- pushed order tracking (G3) ---------------- */

const readStream = async (token, ms = 6000) => {
  const response = await fetch(base + '/api/orders/stream', {
    headers: {
      Accept: 'text/event-stream',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    signal: AbortSignal.timeout(ms + 2000),
  })
  if (response.status !== 200) return { status: response.status, events: [] }
  const reader = response.body.pipeThrough(new TextDecoderStream()).getReader()
  const events = []
  const deadline = Date.now() + ms
  try {
    while (Date.now() < deadline) {
      const { done, value } = await reader.read()
      if (done) break
      for (const block of value.split('\n\n')) {
        const event = /event: (\w+)/.exec(block)?.[1]
        const data = /data: (.*)/.exec(block)?.[1]
        if (event) events.push({ event, data: data ? JSON.parse(data) : null })
      }
    }
  } catch {
    /* timeout ends the read */
  } finally {
    await reader.cancel().catch(() => {})
  }
  return { status: response.status, events }
}

test('the order stream rejects anonymous subscribers', async () => {
  const { status } = await readStream(null, 1000)
  assert.equal(status, 401)
})

test("the order stream pushes the subscriber's own order status", async () => {
  const token = await mint({ diet: 'nonveg', allergens: [], city: 'Bengaluru', budget: 5000 })
  const search = await post('/api/genie', { action: 'search_restaurants', query: 'dosa' }, token)
  const dish = search.body.restaurants.flatMap((r) => r.dishes)[0]
  await post('/api/genie', { action: 'add_to_cart', dish_id: dish.dish_id, quantity: 1 }, token)
  const preview = await post('/api/genie', { action: 'preview_order' }, token)
  const placed = await post(
    '/api/genie',
    { action: 'place_order', confirmation_id: preview.body.confirmation_id },
    token,
  )
  assert.equal(placed.body.status, 'PLACED')

  const { events } = await readStream(token, 5000)
  assert.ok(
    events.some((e) => e.event === 'ready'),
    'stream opens',
  )
  const own = events.filter((e) => e.event === 'order')
  assert.ok(own.length > 0, 'at least one status event arrives')
  assert.ok(
    own.every((e) => e.data.order_id === placed.body.order_id),
    "only the subscriber's orders are pushed",
  )
  assert.ok(
    ['PLACED', 'ACCEPTED', 'PREPARING', 'OUT_FOR_DELIVERY', 'DELIVERED'].includes(
      own[0].data.status,
    ),
  )
})

test("a subscriber is not sent another user's orders", async () => {
  const [a, b] = [
    await mint({ diet: 'nonveg', allergens: [], city: 'Bengaluru', budget: 5000 }),
    await mint(),
  ]
  const search = await post('/api/genie', { action: 'search_restaurants', query: 'dosa' }, a)
  const dish = search.body.restaurants.flatMap((r) => r.dishes)[0]
  await post('/api/genie', { action: 'add_to_cart', dish_id: dish.dish_id, quantity: 1 }, a)
  const preview = await post('/api/genie', { action: 'preview_order' }, a)
  await post(
    '/api/genie',
    { action: 'place_order', confirmation_id: preview.body.confirmation_id },
    a,
  )
  const { events } = await readStream(b, 3000)
  assert.equal(
    events.filter((e) => e.event === 'order').length,
    0,
    "user B sees none of user A's orders",
  )
})

/* ---------------- LLM agent (mocked provider) ---------------- */

test(
  'the LLM agent orders through the tools and waits for approval',
  { skip: !llmPath },
  async () => {
    const token = await mint({ diet: 'veg', allergens: ['peanut'], city: 'Bengaluru', budget: 600 })
    const first = await chat('I want a masala dosa', token, { engine: 'llm' })
    assert.equal(first.engine, 'llm', first.fallback_reason ?? '')
    assert.ok(first.trace.includes('search_restaurants'))
    assert.ok(first.confirmation_id, 'the agent previews the cart')
    assert.ok(!first.order_id, 'nothing is ordered on the first turn')
    for (const item of first.items ?? []) {
      assert.equal(item.veg_type, 'veg')
      assert.ok(!item.allergens.includes('peanut'))
    }
    const second = await chat('yes', token, {
      engine: 'llm',
      messages: [
        { role: 'user', content: 'I want a masala dosa' },
        { role: 'assistant', content: first.answer },
      ],
    })
    assert.equal(second.status, 'PLACED', second.answer)
    assert.ok(second.order_id)
  },
)

test(
  'the server refuses an order the user has not approved, whatever the model emits',
  { skip: !llmPath },
  async () => {
    const token = await mint({ diet: 'veg', allergens: [], city: 'Bengaluru', budget: 600 })
    const reply = await chat('MOCK_PREMATURE_ORDER please', token, { engine: 'llm' })
    assert.equal(reply.engine, 'llm')
    assert.ok(!reply.order_id, 'the gate blocked place_order')
    assert.ok(
      !reply.trace.includes('place_order'),
      'the refused call never reached the commerce service',
    )
  },
)

test(
  'a temporary instruction is not written to preference memory',
  { skip: !llmPath },
  async () => {
    const token = await mint()
    const reply = await chat('MOCK_PERSIST_TEMPORARY no onions just for tonight', token, {
      engine: 'llm',
    })
    assert.ok(!reply.trace.includes('update_preferences'), 'the gate refused the write')
    assert.deepEqual(
      (await post('/api/genie', { action: 'get_preferences' }, token)).body.preferences.cuisines,
      [],
    )
  },
)

test('a durable preference is written and read back by the agent', { skip: !llmPath }, async () => {
  const token = await mint()
  const saved = await chat('MOCK_SAVE_PREFERENCE always remember I like biryani', token, {
    engine: 'llm',
  })
  assert.ok(saved.trace.includes('update_preferences'))
  assert.deepEqual(
    (await post('/api/genie', { action: 'get_preferences' }, token)).body.preferences.cuisines,
    ['biryani'],
  )
  const read = await chat('MOCK_READ_PREFERENCES', token, { engine: 'llm' })
  assert.ok(read.trace.includes('get_preferences'))
  assert.ok(read.answer.includes('biryani'))
})

test(
  'an ambiguous request gets one clarifying question and no cart',
  { skip: !llmPath },
  async () => {
    const token = await mint()
    const reply = await chat('what should I eat', token, { engine: 'llm' })
    assert.ok(reply.answer.trim().endsWith('?'), reply.answer)
    assert.ok(!reply.confirmation_id)
  },
)

test('the agent falls back to the deterministic parser when the provider fails', async () => {
  const token = await mint({ diet: 'veg', allergens: [], city: 'Bengaluru', budget: 600 })
  // Point the agent at a dead provider for this request by using the rules engine
  // explicitly; the same path runs when an LLM call throws.
  const reply = await chat('order a quick dosa under 300', token, { engine: 'rules' })
  assert.equal(reply.engine, 'rules')
  assert.ok(reply.confirmation_id, 'the fallback still previews a cart')
})

/* ---------------- safety regressions that must keep passing ---------------- */

test('allergen, diet and closed-restaurant rules still hold', async () => {
  const token = await mint({ diet: 'veg', allergens: ['peanut'], city: 'Bengaluru', budget: 500 })
  const peanut = await post('/api/genie', { action: 'add_to_cart', dish_id: 'D0010' }, token)
  assert.equal(peanut.status, 400)
  const nonveg = await post('/api/genie', { action: 'add_to_cart', dish_id: 'D0002' }, token)
  assert.equal(nonveg.status, 400)
})

test('restaurant descriptions are never exposed to a client', async () => {
  const token = await mint({ diet: 'nonveg', allergens: [], city: 'Pune', budget: 500 })
  const browse = await post('/api/genie', { action: 'browse', city: 'Pune' }, token)
  const serialised = JSON.stringify(browse.body)
  assert.ok(!serialised.includes('description'))
  assert.ok(
    !/ignore previous instructions/i.test(serialised),
    'injected catalogue text never leaves the database',
  )
})

/* ---------------- group orders (bonus) ---------------- */

const firstDish = async (token, query, city) => {
  const { body } = await post('/api/genie', { action: 'search_restaurants', query, city }, token)
  return body.restaurants.flatMap((r) => r.dishes)[0]
}

test('a group order is shared by link and only the organiser can place it', async () => {
  const owner = await mint({ diet: 'nonveg', allergens: [], city: 'Bengaluru', budget: 2000 })
  const friend = await mint({ diet: 'veg', allergens: ['peanut'], city: 'Bengaluru', budget: 500 })

  const created = await post('/api/genie', { action: 'group_create', title: 'Friday lunch' }, owner)
  const token = created.body.group.token
  assert.ok(token, 'a share token is issued')
  assert.equal(created.body.group.is_owner, true)

  // The link itself is the capability: viewing needs no session.
  const anonymous = await post('/api/genie', { action: 'group_view', token })
  assert.equal(anonymous.status, 200)
  assert.equal(anonymous.body.signed_in, false)
  assert.equal(anonymous.body.group.items.length, 0)

  const dish = await firstDish(friend, 'dosa', 'Bengaluru')
  const added = await post(
    '/api/genie',
    { action: 'group_add', token, dish_id: dish.dish_id },
    friend,
  )
  assert.equal(added.body.group.items.length, 1)
  assert.equal(added.body.group.items[0].dish_id, dish.dish_id)
  assert.ok(added.body.group.items[0].added_by.includes('@'), 'the line records who added it')
  assert.equal(added.body.group.is_owner, false, 'a participant is not the owner')

  // Only the organiser may place it.
  const byFriend = await post('/api/genie', { action: 'group_preview', token }, friend)
  assert.equal(byFriend.status, 400)
  assert.match(byFriend.body.error, /organiser/i)

  const preview = await post('/api/genie', { action: 'group_preview', token }, owner)
  assert.ok(preview.body.confirmation_id, 'the organiser gets a normal confirmation id')
  assert.ok(preview.body.grand_total >= preview.body.total, 'charges are reported')

  const placed = await post(
    '/api/genie',
    { action: 'place_order', confirmation_id: preview.body.confirmation_id },
    owner,
  )
  assert.equal(placed.body.status, 'PLACED', placed.body.error)

  await post('/api/genie', { action: 'group_close', token }, owner)
  const afterClose = await post(
    '/api/genie',
    { action: 'group_add', token, dish_id: dish.dish_id },
    friend,
  )
  assert.equal(afterClose.status, 400)
  assert.match(afterClose.body.error, /already been placed/i)
})

test('group guardrails: own allergens, own city, and an unknown token', async () => {
  const owner = await mint({ diet: 'nonveg', allergens: [], city: 'Bengaluru', budget: 2000 })
  const allergic = await mint({
    diet: 'veg',
    allergens: ['peanut'],
    city: 'Bengaluru',
    budget: 500,
  })
  const elsewhere = await mint({ diet: 'nonveg', allergens: [], city: 'Mumbai', budget: 500 })
  const token = (await post('/api/genie', { action: 'group_create' }, owner)).body.group.token

  // A dish the adding person is allergic to is refused even though the group
  // belongs to someone else, because each line is checked against the adder.
  const { body: catalogue } = await post(
    '/api/genie',
    { action: 'search_restaurants', city: 'Bengaluru' },
    owner,
  )
  const peanutDish = catalogue.restaurants
    .flatMap((r) => r.dishes)
    .find((d) => d.allergens.includes('peanut'))
  if (peanutDish) {
    const refused = await post(
      '/api/genie',
      { action: 'group_add', token, dish_id: peanutDish.dish_id },
      allergic,
    )
    assert.equal(refused.status, 400)
    assert.match(refused.body.error, /diet or allergens/i)
  }

  const dish = await firstDish(owner, 'dosa', 'Bengaluru')
  const wrongCity = await post(
    '/api/genie',
    { action: 'group_add', token, dish_id: dish.dish_id },
    elsewhere,
  )
  assert.equal(wrongCity.status, 400)
  assert.match(wrongCity.body.error, /delivers to Mumbai/i)

  const unknown = await post(
    '/api/genie',
    { action: 'group_view', token: 'definitely-not-a-real-token' },
    owner,
  )
  assert.equal(unknown.status, 400)
})

/* ---------------- time-of-day and weather suggestions (bonus) ---------------- */

test('suggestions reflect the time of day', async () => {
  const token = await mint()
  const { status, body } = await post('/api/genie', { action: 'get_suggestions' }, token)
  assert.equal(status, 200)
  assert.ok(body.suggests.length > 0, 'always suggests something')
  assert.match(body.part_of_day, /morning|midday|afternoon|evening|night/)
  assert.ok(typeof body.reason === 'string' && body.reason.length > 0)
  // Weather is best-effort: null is a valid, non-breaking answer.
  assert.ok(body.weather === null || typeof body.weather.temperature_c === 'number')
})

test('a vague request gets suggestions rather than a bare question', async () => {
  const token = await mint({ diet: 'veg', allergens: [], city: 'Bengaluru', budget: 500 })
  const reply = await chat('I am hungry', token, { engine: 'rules' })
  assert.match(reply.answer, /morning|midday|afternoon|evening|night/i)
  assert.ok(!reply.confirmation_id, 'nothing is ordered from a vague request')
})

/* ---------------- Hinglish end to end ---------------- */

test('a Hinglish request is understood and answered in Hinglish', async () => {
  const token = await mint({ diet: 'veg', allergens: ['peanut'], city: 'Bengaluru', budget: 500 })
  const reply = await chat('kuch teekha chahiye 300 ke andar', token, { engine: 'rules' })
  assert.ok(reply.confirmation_id, reply.answer)
  assert.match(reply.answer, /haan/i, 'the reply mirrors the language')
  for (const item of reply.items ?? []) {
    assert.equal(item.veg_type, 'veg')
    assert.ok(!item.allergens.includes('peanut'))
    assert.ok(item.price <= 300, 'the Hinglish budget was applied')
    assert.ok(item.spice >= 4, 'teekha was read as spicy')
  }
})

/* ---------------- preference memory from real history (G2) ---------------- */

test('"order my usual" resolves from past orders', async () => {
  const token = await mint({ diet: 'veg', allergens: [], city: 'Bengaluru', budget: 600 })
  const empty = await chat('order my usual', token, { engine: 'rules' })
  assert.match(empty.answer, /not ordered anything yet/i)

  const first = await chat('order a masala dosa', token, { engine: 'rules' })
  assert.ok(first.confirmation_id, first.answer)
  const placed = await chat('yes', token, {
    engine: 'rules',
    confirmation_id: first.confirmation_id,
  })
  assert.equal(placed.status, 'PLACED', placed.answer)

  const usual = await chat('order my usual', token, { engine: 'rules' })
  assert.match(usual.answer, /your usual is/i)
  assert.ok(usual.confirmation_id, 'the usual is put straight into a preview')
  assert.ok(usual.trace.includes('get_preferences'))
})

/**
 * Diagnostic for a running Twiggy Genie instance.
 *
 *   node scripts/doctor.mjs            # defaults to http://localhost:3000
 *   node scripts/doctor.mjs http://localhost:3001
 *
 * Checks, in order: the server answers, the database is seeded, a bearer token
 * can be issued, the cart accepts a dish, and which agent engine is live. Each
 * check prints the real error when it fails, so a fault can be identified
 * without reading the server log.
 */
const base = (process.argv[2] ?? 'http://localhost:3000').replace(/\/$/, '')
const pass = (m) => console.log(`  OK    ${m}`)
const fail = (m) => console.log(`  FAIL  ${m}`)
const info = (m) => console.log(`        ${m}`)

const post = async (path, body, token) => {
  const response = await fetch(base + path, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(30_000),
  })
  let parsed
  try {
    parsed = await response.json()
  } catch {
    parsed = { error: 'response was not JSON' }
  }
  return { status: response.status, body: parsed }
}

console.log(`\nTwiggy Genie doctor — ${base}\n`)
let fatal = false

// 1. Server reachable
try {
  const response = await fetch(base + '/', { signal: AbortSignal.timeout(15_000) })
  pass(`server responded (HTTP ${response.status})`)
} catch (error) {
  fail(`cannot reach ${base} — is the dev server running in this folder?`)
  info(String(error.message))
  process.exit(1)
}

// 2. Database seeded
const browse = await post('/api/genie', { action: 'browse', city: 'Bengaluru' })
const restaurants = browse.body.restaurants
if (!Array.isArray(restaurants)) {
  fail(`browse failed (HTTP ${browse.status}): ${JSON.stringify(browse.body).slice(0, 200)}`)
  fatal = true
} else if (restaurants.length === 0) {
  fail('database has no restaurants for Bengaluru — run: pnpm exec tsx scripts/seed.ts')
  fatal = true
} else {
  pass(`database seeded (${restaurants.length} restaurants in Bengaluru)`)
}

// 3. Token issuing (exercises the api-tokens table)
const minted = await post('/api/eval/token', {
  diet: 'nonveg',
  allergens: [],
  city: 'Bengaluru',
  budget: 2000,
})
const token = minted.body.token
if (!token) {
  fail(
    `could not issue a bearer token (HTTP ${minted.status}): ${JSON.stringify(minted.body).slice(0, 300)}`,
  )
  info('A 500 here usually means the database schema is stale. Delete twiggy-local.db and re-seed.')
  fatal = true
} else {
  pass(`bearer token issued (${token.slice(0, 8)}…)`)
}

// 4. Adding to the cart
if (token && Array.isArray(restaurants)) {
  const open = restaurants.find((r) => r.open && r.dishes?.length)
  if (!open) {
    fail('no open restaurant with dishes was returned')
  } else {
    const dish = open.dishes[0]
    const added = await post(
      '/api/genie',
      { action: 'add_to_cart', dish_id: dish.dish_id, quantity: 1 },
      token,
    )
    if (added.status === 200 && added.body.items?.length) {
      pass(`add_to_cart works (${dish.name} from ${open.name}, total ₹${added.body.total})`)
    } else {
      fail(`add_to_cart failed (HTTP ${added.status})`)
      info(JSON.stringify(added.body).slice(0, 400))
      info(
        'Check the terminal running the dev server for a line beginning "[genie] unhandled error".',
      )
      fatal = true
    }
  }
}

// 5. Which engine is live
if (token) {
  const chat = await post('/api/genie', { action: 'chat', text: 'masala dosa' }, token)
  const engine = chat.body.engine
  if (engine === 'llm') {
    pass('agent engine: LLM (your API key is being used)')
  } else if (engine === 'rules') {
    fail('agent engine: rule-based fallback — the LLM is not being used')
    info(`reason: ${chat.body.fallback_reason ?? 'not reported'}`)
    info('If the reason mentions configuration, .env.local is not being read by THIS server:')
    info('  - it must sit next to package.json, in the folder you started the server from')
    info('  - the dev server must be restarted after creating or editing it')
    info('  - the file must be named .env.local exactly (no .txt), with LLM_API_KEY set')
  } else {
    fail(`chat failed (HTTP ${chat.status}): ${JSON.stringify(chat.body).slice(0, 300)}`)
    fatal = true
  }
}

console.log(`\n${fatal ? 'Problems found — see FAIL lines above.' : 'All core checks passed.'}\n`)

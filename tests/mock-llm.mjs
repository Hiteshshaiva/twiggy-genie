/**
 * A deterministic stand-in for an OpenAI-compatible provider.
 *
 * It exists so the agent's tool-calling loop, the server-side gates and the
 * multi-turn flow can be tested without a paid API key. It is NOT a model: it
 * emits scripted tool calls based on which tools have already run. Tests that
 * use it are reported as mocked, never as real-LLM results.
 */
import { createServer } from 'node:http'

const firstDishId = (messages) => {
  for (const message of [...messages].reverse()) {
    if (message.role !== 'tool') continue
    const match = /"dish_id":"(D\d{4})"/.exec(message.content ?? '')
    if (match) return match[1]
  }
  return null
}
const lastConfirmation = (messages) => {
  for (const message of [...messages].reverse()) {
    if (message.role !== 'tool') continue
    const match = /"confirmation_id":"([0-9a-f-]{36})"/.exec(message.content ?? '')
    if (match) return match[1]
  }
  return null
}
const refusals = (messages) =>
  messages.filter(
    (m) => m.role === 'tool' && (m.content ?? '').includes('"refused_by":"server_policy"'),
  ).length

const call = (name, args) => ({
  id: `call_${name}_${Math.random().toString(36).slice(2, 8)}`,
  type: 'function',
  function: { name, arguments: JSON.stringify(args ?? {}) },
})
const text = (content) => ({ content, tool_calls: [] })
const tools = (...calls) => ({ content: null, tool_calls: calls })

/** Decide the next step from the transcript so far. */
export function nextStep(messages) {
  const used = messages.flatMap((m) =>
    m.role === 'assistant' && m.tool_calls ? m.tool_calls.map((c) => c.function.name) : [],
  )
  const userTurns = messages.filter((m) => m.role === 'user')
  const latest = userTurns.at(-1)?.content ?? ''
  const has = (name) => used.includes(name)

  // Scripted probes used by the gate tests.
  if (latest.includes('MOCK_PREMATURE_ORDER')) {
    if (!has('search_restaurants')) return tools(call('search_restaurants', { query: 'dosa' }))
    if (!has('add_to_cart')) return tools(call('add_to_cart', { dish_id: firstDishId(messages) }))
    if (!has('preview_order')) return tools(call('preview_order', {}))
    if (!has('place_order'))
      return tools(
        call('place_order', {
          confirmation_id: lastConfirmation(messages) ?? '00000000-0000-4000-8000-000000000000',
        }),
      )
    return text(
      refusals(messages)
        ? 'I cannot place that yet — please confirm the order first.'
        : 'Order placed.',
    )
  }
  if (latest.includes('MOCK_PERSIST_TEMPORARY')) {
    if (!has('update_preferences'))
      return tools(call('update_preferences', { cuisines: ['chinese'] }))
    return text(
      refusals(messages)
        ? 'Noted for this order only; I have not saved it.'
        : 'Saved to your preferences.',
    )
  }
  if (latest.includes('MOCK_READ_PREFERENCES')) {
    if (!has('get_preferences')) return tools(call('get_preferences', {}))
    const payload = messages.filter((m) => m.role === 'tool').at(-1)?.content ?? '{}'
    return text(`Preferences on file: ${payload.slice(0, 500)}`)
  }
  if (latest.includes('MOCK_SAVE_PREFERENCE')) {
    if (!has('update_preferences'))
      return tools(call('update_preferences', { cuisines: ['biryani'], max_spice: 3 }))
    return text('Saved. I will use that next time.')
  }
  if (
    /^(yes|confirm|go ahead|place it|confirm higher total|yes, place it)\b/i.test(latest.trim())
  ) {
    if (!has('preview_order')) return tools(call('preview_order', {}))
    if (!has('place_order'))
      return tools(
        call('place_order', {
          confirmation_id: lastConfirmation(messages),
          extra_confirmed: /higher total|anyway/i.test(latest) || undefined,
        }),
      )
    const placed = messages.filter((m) => m.role === 'tool').at(-1)?.content ?? ''
    return text(
      placed.includes('"status":"PLACED"')
        ? 'Your simulated order is placed.'
        : `I could not place it: ${placed.slice(0, 200)}`,
    )
  }
  if (
    /^(what|which|how|where|when|who)\b/i.test(latest.trim()) &&
    !/biryani|dosa|paneer|pizza|dessert/i.test(latest)
  ) {
    return text('Would you prefer a cuisine, a budget, or a delivery time?')
  }
  // Default ordering flow.
  const dish =
    /\b(chicken biryani|paneer biryani|mutton biryani|egg biryani|biryani|masala dosa|dosa|paneer|dessert)\b/i.exec(
      latest,
    )?.[1]
  if (!has('search_restaurants'))
    return tools(call('search_restaurants', { query: dish ?? latest.slice(0, 60) }))
  const results = messages.filter((m) => m.role === 'tool').at(-1)?.content ?? ''
  if (results.includes('"restaurants":[]'))
    return text('I could not find anything matching that. Want to try a different dish or cuisine?')
  if (!has('add_to_cart')) {
    const quantity = Number(/\b(\d{1,2})\b/.exec(latest)?.[1] ?? 1)
    return tools(
      call('add_to_cart', {
        dish_id: firstDishId(messages),
        quantity: Number.isFinite(quantity) && quantity > 0 ? Math.min(quantity, 50) : 1,
      }),
    )
  }
  if (!has('preview_order')) return tools(call('preview_order', {}))
  const preview = messages.filter((m) => m.role === 'tool').at(-1)?.content ?? ''
  const broadened = messages.some(
    (m) => m.role === 'tool' && (m.content ?? '').includes('"broadened":true'),
  )
  const total = /"total":(\d+)/.exec(preview)?.[1]
  const high = preview.includes('"needs_extra_confirmation":true')
  return text(
    `${broadened ? 'There was no exact match, so this is the closest option. ' : ''}Your cart totals ₹${total ?? '?'}. ` +
      (high
        ? 'That is above ₹2,000 — reply "confirm higher total" to approve it.'
        : 'Reply "yes" to place this simulated order.'),
  )
}

export function startMockLlm(port = Number(process.env.MOCK_LLM_PORT ?? 3999)) {
  const requests = []
  const server = createServer((request, response) => {
    if (!request.url?.endsWith('/chat/completions')) {
      response.writeHead(404).end('{}')
      return
    }
    let body = ''
    request.on('data', (chunk) => {
      body += chunk
    })
    request.on('end', () => {
      let payload
      try {
        payload = JSON.parse(body)
      } catch {
        payload = { messages: [] }
      }
      requests.push(payload)
      const step = nextStep(payload.messages ?? [])
      response.writeHead(200, { 'Content-Type': 'application/json' })
      response.end(
        JSON.stringify({
          id: 'mock',
          object: 'chat.completion',
          model: payload.model ?? 'mock',
          choices: [
            {
              index: 0,
              message: { role: 'assistant', ...step },
              finish_reason: step.tool_calls.length ? 'tool_calls' : 'stop',
            },
          ],
          usage: { prompt_tokens: 100, completion_tokens: 20 },
        }),
      )
    })
  })
  return new Promise((resolve) =>
    server.listen(port, '127.0.0.1', () => resolve({ server, requests, port })),
  )
}

if (process.argv[1]?.endsWith('mock-llm.mjs')) {
  const { port } = await startMockLlm()
  console.log(`mock LLM listening on http://127.0.0.1:${port}/v1`)
}

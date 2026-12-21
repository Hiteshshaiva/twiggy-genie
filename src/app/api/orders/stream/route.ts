/**
 * G3: pushed order tracking over Server-Sent Events.
 *
 * Every connection is authenticated and every query is scoped to the
 * authenticated owner through Payload access control, so a subscriber only ever
 * sees their own orders. The browser's EventSource reconnects on its own and
 * replays Last-Event-ID; the client also keeps polling as a fallback for
 * environments where SSE is proxied away.
 */
import { appAuth } from '@/lib/app-auth'
import { authenticate, listOrders, orderEvent, type AppUser } from '@/lib/commerce'

export const dynamic = 'force-dynamic'

const POLL_MS = Number(process.env.ORDER_STREAM_POLL_MS ?? 2000)
const HEARTBEAT_MS = Number(process.env.ORDER_STREAM_HEARTBEAT_MS ?? 15_000)
const MAX_DURATION_MS = Number(process.env.ORDER_STREAM_MAX_MS ?? 10 * 60_000)

export async function GET(request: Request) {
  const bearer = /^Bearer (\S+)$/i.exec(request.headers.get('authorization') ?? '')?.[1]
  const user: AppUser | null = bearer
    ? await authenticate(bearer).catch(() => null)
    : await appAuth.current()
  if (!user) {
    return new Response('event: error\ndata: {"error":"Sign in to track your orders."}\n\n', {
      status: 401,
      headers: {
        'Content-Type': 'text/event-stream',
        'Cache-Control': 'no-store',
        'WWW-Authenticate': 'Bearer',
      },
    })
  }

  const encoder = new TextEncoder()
  let closed = false
  let timer: ReturnType<typeof setTimeout> | undefined
  let heartbeat: ReturnType<typeof setInterval> | undefined
  const started = Date.now()
  // Status last pushed per order, so only genuine transitions are sent.
  const seen = new Map<string, string>()
  let sequence = Number(request.headers.get('last-event-id') ?? 0) || 0

  const stream = new ReadableStream({
    async start(controller) {
      const send = (event: string, data: unknown, withId = true) => {
        if (closed) return
        sequence += 1
        controller.enqueue(
          encoder.encode(
            `${withId ? `id: ${sequence}\n` : ''}event: ${event}\ndata: ${JSON.stringify(data)}\n\n`,
          ),
        )
      }
      const stop = () => {
        if (closed) return
        closed = true
        clearTimeout(timer)
        clearInterval(heartbeat)
        try {
          controller.close()
        } catch {
          /* already closed */
        }
      }

      // Tell the client how long to wait before reconnecting.
      controller.enqueue(encoder.encode(`retry: 3000\n\n`))
      send('ready', { user: user.id, poll_ms: POLL_MS })

      const tick = async () => {
        if (closed) return
        try {
          const orders = await listOrders(user)
          for (const order of orders) {
            const event = orderEvent(order)
            if (seen.get(event.order_id) !== event.status) {
              seen.set(event.order_id, event.status)
              send('order', event)
            }
          }
        } catch {
          send('error', { error: 'Could not read order status; retrying.' })
        }
        if (Date.now() - started > MAX_DURATION_MS) {
          send('bye', { reason: 'stream-expired' })
          return stop()
        }
        if (!closed) timer = setTimeout(tick, POLL_MS)
      }

      heartbeat = setInterval(() => {
        if (closed) return clearInterval(heartbeat)
        controller.enqueue(encoder.encode(': keep-alive\n\n'))
      }, HEARTBEAT_MS)

      request.signal.addEventListener('abort', stop)
      await tick()
    },
    cancel() {
      closed = true
      clearTimeout(timer)
      clearInterval(heartbeat)
    },
  })

  return new Response(stream, {
    headers: {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-store, no-transform',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no',
    },
  })
}

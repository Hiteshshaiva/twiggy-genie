import { appAuth } from '@/lib/app-auth'
import {
  authenticate,
  CommerceError,
  database,
  fail,
  listOrders,
  orderEvent,
  profileData,
  profileView,
  search,
  tool,
} from '@/lib/commerce'
import { genie } from '@/lib/genie'
import { runAgent, sanitizeHistory } from '@/lib/agent'
import { rateLimited } from '@/lib/rate-limit'
import {
  addToGroup,
  closeGroup,
  createGroup,
  listGroups,
  previewGroup,
  viewGroup,
} from '@/lib/group'
import { llmEnabled } from '@/lib/llm'

export async function POST(request: Request) {
  const limited = rateLimited(request, 'genie', Number(process.env.RATE_LIMIT_GENIE ?? 600), 60)
  if (limited) return limited
  let action: unknown
  try {
    if (
      request.headers.get('sec-fetch-site') === 'cross-site' ||
      !request.headers.get('content-type')?.startsWith('application/json')
    )
      return Response.json({ error: 'Expected a same-site JSON request.' }, { status: 403 })
    const a = await request.json()
    action = a?.action
    if (!a || typeof a !== 'object' || Array.isArray(a))
      return Response.json({ error: 'Expected a JSON object.' }, { status: 400 })
    if (a.action === 'logout') {
      await appAuth.signOut()
      return Response.json({ user: null, items: [], total: 0 })
    }
    if (a.action === 'login' || a.action === 'signup') {
      const email = String(a.email ?? '')
          .trim()
          .toLowerCase(),
        password = String(a.password ?? '')
      if (
        !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
        email.length > 254 ||
        password.length < 8 ||
        password.length > 128
      )
        return fail('Enter a valid email and a password of 8–128 characters.')
      if (a.action === 'signup') {
        const profile = profileData(a)
        try {
          await (
            await database()
          ).create({
            collection: 'users',
            data: { email, password, ...profile },
            overrideAccess: false,
          })
        } catch {
          return fail('Could not create this account. Try signing in or use a different email.')
        }
      }
      const user = await appAuth.signIn(email, password).catch(() => null)
      if (!user) return fail('Email or password was not accepted.')
      return Response.json({ user: profileView(user), ...(await tool('view_cart', {}, user)) })
    }
    const bearer = /^Bearer (\S+)$/i.exec(request.headers.get('authorization') ?? '')?.[1]
    const user = bearer ? await authenticate(bearer) : await appAuth.current()
    if (bearer && !user) return Response.json({ error: 'Invalid bearer token.' }, { status: 401 })
    if (a.action === 'browse') return Response.json(await search(a, user, true))
    if (a.action === 'chat') {
      // engine: 'llm' | 'rules' | undefined. Default is the LLM when one is
      // configured, with the deterministic parser as the always-available
      // fallback, so the app keeps working with no provider at all.
      const requested = a.engine === 'llm' || a.engine === 'rules' ? a.engine : undefined
      const useLlm = requested === 'llm' || (requested === undefined && llmEnabled())
      const history = sanitizeHistory(a.messages)
      const text = String(a.text ?? '')
      const run = (onTool?: (name: string) => void) =>
        useLlm
          ? runAgent(text, history, user, onTool, {
              confirmation_id:
                typeof a.confirmation_id === 'string' ? a.confirmation_id : undefined,
              city: typeof a.city === 'string' ? a.city : undefined,
            })
          : genie(a, user, onTool).then((reply) => ({ ...reply, engine: 'rules' as const }))
      if (!request.headers.get('accept')?.includes('application/x-ndjson'))
        return Response.json(await run())
      const encoder = new TextEncoder()
      let cancelled = false
      const stream = new ReadableStream({
        async start(controller) {
          const send = (event: object) => {
            if (!cancelled) controller.enqueue(encoder.encode(JSON.stringify(event) + '\n'))
          }
          try {
            const reply = await run((name) => send({ tool: name }))
            send({ reply })
          } catch {
            send({ reply: { error: 'Twiggy could not complete this request. Please try again.' } })
          } finally {
            if (!cancelled) controller.close()
          }
        },
        cancel() {
          cancelled = true
        },
      })
      return new Response(stream, {
        headers: {
          'Content-Type': 'application/x-ndjson',
          'Cache-Control': 'no-store, no-transform',
          'X-Accel-Buffering': 'no',
        },
      })
    }
    if (a.action === 'session')
      return Response.json(
        user
          ? { user: profileView(user), ...(await tool('view_cart', {}, user)) }
          : { user: null, items: [], total: 0 },
      )
    // A group link is the capability, so viewing one needs no session.
    if (a.action === 'group_view')
      return Response.json({ group: await viewGroup(a.token, user), signed_in: Boolean(user) })
    if (!user)
      return Response.json({ error: 'Sign in to use your cart and orders.' }, { status: 401 })
    if (a.action === 'profile') {
      const doc = await (
        await database()
      ).update({
        collection: 'users',
        id: user.id,
        user,
        overrideAccess: false,
        data: profileData(a),
      })
      return Response.json({
        user: profileView(doc),
        ...(await tool('view_cart', {}, doc as typeof user)),
      })
    }
    if (a.action === 'orders')
      return Response.json({ orders: (await listOrders(user)).map(orderEvent) })
    // Group orders (bonus). Viewing is gated by the link token, which is why
    // group_view is also reachable above without a session.
    if (a.action === 'group_create')
      return Response.json({ group: await createGroup(user, a.title) })
    if (a.action === 'group_add')
      return Response.json({ group: await addToGroup(a.token, user, a.dish_id, a.quantity) })
    if (a.action === 'group_preview') return Response.json(await previewGroup(a.token, user))
    if (a.action === 'group_close') return Response.json(await closeGroup(a.token, user))
    if (a.action === 'group_list') return Response.json({ groups: await listGroups(user) })
    if (
      ![
        'search_restaurants',
        'get_menu',
        'add_to_cart',
        'view_cart',
        'preview_order',
        'place_order',
        'track_order',
        'cancel_order',
        'get_preferences',
        'update_preferences',
        'forget_preferences',
        'get_suggestions',
      ].includes(a.action)
    )
      return fail('Unknown action.')
    return Response.json(await tool(a.action, a, user))
  } catch (e) {
    // A CommerceError is an expected, user-facing refusal. Anything else is a
    // real fault: log it server-side so it is diagnosable, and return an opaque
    // message so internals are never exposed to the client.
    if (!(e instanceof CommerceError) && !(e instanceof SyntaxError)) {
      console.error('[genie] unhandled error on action', JSON.stringify(action ?? 'unknown'), e)
    }
    return Response.json(
      {
        error:
          e instanceof CommerceError
            ? e.message
            : 'Twiggy could not complete this request. Please try again.',
      },
      { status: e instanceof CommerceError || e instanceof SyntaxError ? 400 : 500 },
    )
  }
}

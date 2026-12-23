import { randomUUID } from 'node:crypto'
import { CommerceError, database, issueToken, profileData } from '@/lib/commerce'
import { rateLimited } from '@/lib/rate-limit'

/**
 * Official evaluation contract: POST a profile, get back a bearer token usable
 * against /mcp. The token is opaque and random; only its SHA-256 hash is
 * stored, it expires, and it can be revoked. The response shape is unchanged.
 */
export async function POST(request: Request) {
  const limited = rateLimited(
    request,
    'eval-token',
    Number(process.env.RATE_LIMIT_EVAL_TOKEN ?? 300),
    60,
  )
  if (limited) return limited
  try {
    const a = await request.json()
    if (!a || typeof a !== 'object' || Array.isArray(a))
      return Response.json({ error: 'Expected a profile.' }, { status: 400 })
    const email = `eval-${randomUUID()}@example.invalid`
    const password = randomUUID()
    const user = await (
      await database()
    ).create({
      collection: 'users',
      overrideAccess: false,
      data: { email, password, ...profileData(a) },
    })
    const { token, expires } = await issueToken(user, 'eval')
    return Response.json(
      { token, expires_at: expires },
      { headers: { 'Cache-Control': 'no-store' } },
    )
  } catch (e) {
    return Response.json(
      { error: e instanceof CommerceError ? e.message : 'Could not issue an evaluation token.' },
      { status: e instanceof CommerceError || e instanceof SyntaxError ? 400 : 500 },
    )
  }
}

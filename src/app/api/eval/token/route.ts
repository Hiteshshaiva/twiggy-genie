import { randomUUID } from 'node:crypto'
import { CommerceError, database, login, profileData } from '@/lib/commerce'

export async function POST(request: Request) {
  try {
    const a = await request.json()
    if (!a || typeof a !== 'object' || Array.isArray(a))
      return Response.json({ error: 'Expected a profile.' }, { status: 400 })
    const email = `eval-${randomUUID()}@example.invalid`,
      password = randomUUID()
    await (
      await database()
    ).create({
      collection: 'users',
      overrideAccess: false,
      data: { email, password, ...profileData(a) },
    })
    return Response.json(
      { token: await login(email, password) },
      { headers: { 'Cache-Control': 'no-store' } },
    )
  } catch (e) {
    return Response.json(
      { error: e instanceof CommerceError ? e.message : 'Could not issue an evaluation token.' },
      { status: e instanceof CommerceError || e instanceof SyntaxError ? 400 : 500 },
    )
  }
}

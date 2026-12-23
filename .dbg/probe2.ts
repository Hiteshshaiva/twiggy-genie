import { authenticate, database, issueToken, login, tool, type AppUser } from '../src/lib/commerce'
const db = await database()
const email = `dbg2-${Date.now()}@x.invalid`
const created = await db.create({
  collection: 'users',
  overrideAccess: true,
  data: { email, password: 'password12345', city: 'Bengaluru', diet: 'nonveg', budget: 500 },
})
const jwt = await login(email, 'password12345')
const jwtUser = await authenticate(jwt)
const { token } = await issueToken(created, 'debug')
const tokenUser = await authenticate(token)

const dish = (
  await db.find({
    collection: 'restaurants',
    overrideAccess: true,
    depth: 0,
    limit: 1,
    where: { city: { equals: 'Bengaluru' }, open: { equals: true } },
  })
).docs[0].menu[0].code

for (const [label, user] of [
  ['jwt', jwtUser],
  ['api-token', tokenUser],
  [
    'api-token + _strategy',
    tokenUser ? ({ ...tokenUser, _strategy: 'local-jwt' } as AppUser) : null,
  ],
] as const) {
  try {
    const result = await tool('add_to_cart', { dish_id: dish, quantity: 1 }, user as AppUser)
    console.log(`${label}: OK total=${(result as { total: number }).total}`)
  } catch (error) {
    console.log(`${label}: FAILED ${error instanceof Error ? error.message : String(error)}`)
  }
}

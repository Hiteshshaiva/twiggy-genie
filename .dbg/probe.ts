import { authenticate, database, issueToken } from '../src/lib/commerce'
import { commerceContext } from '../src/collections/Commerce'
const db = await database()
const u = await db.create({
  collection: 'users',
  overrideAccess: true,
  data: {
    email: `dbg-${Date.now()}@x.invalid`,
    password: 'password12345',
    city: 'Bengaluru',
    diet: 'nonveg',
    budget: 500,
  },
})
const { token } = await issueToken(u, 'debug')
const fromToken = await authenticate(token)
console.log('token user keys:', Object.keys(fromToken ?? {}).slice(0, 12))
console.log('collection:', (fromToken as Record<string, unknown>)?.collection)
console.log('_strategy:', (fromToken as Record<string, unknown>)?._strategy)
const { user: fromJwt } = await db.auth({
  headers: new Headers({
    Authorization: `JWT ${(await db.login({ collection: 'users', data: { email: u.email, password: 'password12345' } })).token}`,
  }),
})
console.log(
  'jwt user collection:',
  (fromJwt as Record<string, unknown>)?.collection,
  '_strategy:',
  (fromJwt as Record<string, unknown>)?._strategy,
)
console.log('commerceContext type:', typeof commerceContext, String(commerceContext).slice(0, 40))

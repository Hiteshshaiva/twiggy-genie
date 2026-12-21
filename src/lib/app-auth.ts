import { cookies } from 'next/headers'
import { authenticate, login } from './commerce'

export function createAppAuth(collection: 'users') {
  const cookie = 'app-session'
  return {
    async current() {
      const user = await authenticate((await cookies()).get(cookie)?.value)
      return user?.collection === collection ? user : null
    },
    async signIn(email: string, password: string) {
      const token = await login(email, password)
      ;(await cookies()).set(cookie, token, {
        httpOnly: true,
        secure: true,
        sameSite: 'lax',
        path: '/',
        maxAge: 86400,
      })
      return authenticate(token)
    },
    async signOut() {
      ;(await cookies()).delete(cookie)
    },
  }
}
export const appAuth = createAppAuth('users')

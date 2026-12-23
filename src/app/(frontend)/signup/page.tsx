import type { Metadata } from 'next'
import { AuthForm } from '@/components/AuthForm'
import { SiteFooter, SiteNav } from '@/components/SiteChrome'
import { ui } from '@/lib/ui'

export const metadata: Metadata = { title: 'Create account · Twiggy Genie' }

export default function Page() {
  return (
    <div className={ui.page}>
      <SiteNav />
      <main className={`${ui.shell} py-10`}>
        <div className="mx-auto w-full max-w-lg">
          <AuthForm mode="signup" />
        </div>
      </main>
      <SiteFooter />
    </div>
  )
}

import type { Metadata } from 'next'
import { GroupOrder } from '@/components/GroupOrder'
import { SiteFooter, SiteNav } from '@/components/SiteChrome'
import { ui } from '@/lib/ui'

export const metadata: Metadata = {
  title: 'Group order · Twiggy Genie',
  description: 'Add your items to a shared Twiggy order.',
  robots: { index: false, follow: false },
}

export default async function GroupPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params
  return (
    <div className={ui.page}>
      <SiteNav />
      <main className={`${ui.shell} grid gap-6 py-8`}>
        <p className={ui.eyebrow}>Group order</p>
        <GroupOrder token={token} />
      </main>
      <SiteFooter />
    </div>
  )
}

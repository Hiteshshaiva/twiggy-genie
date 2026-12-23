import type { Metadata } from 'next'
import { ProfilePanel } from '@/components/ProfilePanel'
import { SiteFooter, SiteNav } from '@/components/SiteChrome'
import { ui } from '@/lib/ui'

export const metadata: Metadata = {
  title: 'Profile · Twiggy Genie',
  description: 'Manage your diet, allergens, budget and the preferences Genie remembers.',
}

export default function ProfilePage() {
  return (
    <div className={ui.page}>
      <SiteNav />
      <main className={`${ui.shell} grid gap-6 py-8`}>
        <div className="grid gap-1">
          <p className={ui.eyebrow}>Your account</p>
          <h1 className={ui.sectionTitle}>Profile and preferences</h1>
        </div>
        <ProfilePanel />
      </main>
      <SiteFooter />
    </div>
  )
}

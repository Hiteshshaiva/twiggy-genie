import type { Metadata } from 'next'
import { Discovery } from '@/components/Discovery'
import { SiteFooter, SiteNav } from '@/components/SiteChrome'
import { ui } from '@/lib/ui'

export const metadata: Metadata = {
  title: 'Restaurants · Twiggy Genie',
  description:
    'Browse open kitchens with filters for cuisine, diet, price, rating and delivery time.',
}

export default async function RestaurantsPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string }>
}) {
  const { q } = await searchParams
  return (
    <div className={ui.page}>
      <SiteNav />
      <main className={`${ui.shell} grid gap-6 py-8`}>
        <div className="grid gap-1">
          <p className={ui.eyebrow}>Discovery</p>
          <h1 className={ui.sectionTitle}>Find something to eat</h1>
        </div>
        <Discovery initialQuery={q ?? ''} />
      </main>
      <SiteFooter />
    </div>
  )
}

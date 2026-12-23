import type { Metadata } from 'next'
import { OrdersBoard } from '@/components/OrdersBoard'
import { SiteFooter, SiteNav } from '@/components/SiteChrome'
import { ui } from '@/lib/ui'

export const metadata: Metadata = {
  title: 'Orders · Twiggy Genie',
  description: 'Track active orders live and review your order history.',
}

export default function OrdersPage() {
  return (
    <div className={ui.page}>
      <SiteNav />
      <main className={`${ui.shell} grid gap-6 py-8`}>
        <div className="grid gap-1">
          <p className={ui.eyebrow}>Tracking</p>
          <h1 className={ui.sectionTitle}>Your orders</h1>
        </div>
        <OrdersBoard />
      </main>
      <SiteFooter />
    </div>
  )
}

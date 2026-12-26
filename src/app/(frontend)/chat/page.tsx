import Link from 'next/link'
import type { Metadata } from 'next'
import {
  Brain,
  MessageSquarePlus,
  Receipt,
  ShieldCheck,
  Sparkles,
  Store,
  UserRound,
} from 'lucide-react'
import GenieHome from '../GenieHome'
import { Logo } from '@/components/SiteChrome'
import { StartGroupOrder } from '@/components/StartGroupOrder'
import { ui } from '@/lib/ui'

export const metadata: Metadata = {
  title: 'Ask Genie · Twiggy Genie',
  description:
    'Order food in plain language. Genie searches, builds your cart and waits for your confirmation.',
}

const shortcuts = [
  { href: '/restaurants', label: 'Restaurants', icon: Store },
  { href: '/orders', label: 'Order history', icon: Receipt },
  { href: '/profile', label: 'Preferences', icon: Brain },
  { href: '/profile', label: 'Profile', icon: UserRound },
]

export default async function ChatPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string }>
}) {
  const { q } = await searchParams
  return (
    <div className={`${ui.page} lg:grid lg:grid-cols-[250px_1fr]`}>
      <aside className="hidden border-r border-[#E8E1D4] bg-white lg:grid lg:content-start lg:gap-6 lg:p-5">
        <Logo />
        <Link href="/chat" className={`${ui.primary} !min-h-10 text-sm`}>
          <MessageSquarePlus size={16} aria-hidden /> New conversation
        </Link>
        <nav className="grid gap-1">
          <p className={`${ui.eyebrow} px-3 pb-1`}>Workspace</p>
          {shortcuts.map(({ href, label, icon: Icon }) => (
            <Link key={label} href={href} className={ui.ghost}>
              <Icon size={17} aria-hidden /> {label}
            </Link>
          ))}
        </nav>
        <StartGroupOrder />
        <div className="grid gap-2 rounded-xl bg-[#F6F2E9] p-4 text-sm">
          <p className="flex items-center gap-2 font-bold">
            <ShieldCheck size={16} className="text-[#1F8A4C]" aria-hidden /> Safe by default
          </p>
          <p className={ui.muted}>
            Genie never places an order without your explicit yes, and your allergens are enforced
            in the commerce layer on every cart change.
          </p>
        </div>
        <p className={`${ui.muted} text-xs`}>
          Conversation history is kept for this session. Sign in to keep your cart and orders.
        </p>
      </aside>
      <div className="min-w-0">
        <div className="flex items-center justify-between gap-3 border-b border-[#E8E1D4] bg-white px-4 py-3 lg:hidden">
          <Logo />
          <Link href="/restaurants" className={`${ui.ghost} text-sm`}>
            <Sparkles size={16} aria-hidden /> Browse
          </Link>
        </div>
        <GenieHome initialPrompt={q ?? ''} />
      </div>
    </div>
  )
}

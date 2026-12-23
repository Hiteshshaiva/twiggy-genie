import Link from 'next/link'
import type { Metadata } from 'next'
import {
  ArrowRight,
  BadgeCheck,
  Clock,
  Flame,
  Leaf,
  MessageSquare,
  Plug,
  ShieldCheck,
  Soup,
  Sparkles,
  Star,
  Store,
  Wallet,
} from 'lucide-react'
import { getPayload } from 'payload'
import config from '@/payload.config'
import { SiteFooter, SiteNav } from '@/components/SiteChrome'
import { ui } from '@/lib/ui'

export const metadata: Metadata = {
  title: 'Twiggy Genie · Order food by just saying what you want',
  description:
    'Tell Genie what you are craving and it finds the dish, respects your diet and allergens, and waits for your confirmation before ordering.',
}

export const dynamic = 'force-dynamic'

const prompts = [
  'Find spicy vegetarian food under ₹300',
  'Show me Jain-friendly restaurants',
  'Order my usual meal',
  'Find something without peanuts',
  'Show meals that arrive within 30 minutes',
]

const categories = [
  { label: 'Biryani', icon: Flame },
  { label: 'South Indian', icon: Soup },
  { label: 'Pure veg', icon: Leaf },
  { label: 'Desserts', icon: Star },
  { label: 'Under 30 min', icon: Clock },
  { label: 'Budget picks', icon: Wallet },
]

const steps = [
  {
    title: 'Say what you want',
    body: 'Plain language, including constraints: budget, spice, delivery time, allergens, diet.',
    icon: MessageSquare,
  },
  {
    title: 'Genie does the work',
    body: 'It searches restaurants, reads menus and filters out anything your profile forbids. You can watch every tool call.',
    icon: Sparkles,
  },
  {
    title: 'You confirm, then it orders',
    body: 'Genie always shows the cart and total first. Nothing is ordered until you say yes.',
    icon: BadgeCheck,
  },
]

const benefits = [
  {
    title: 'Allergens enforced in code',
    body: 'Your allergens are checked in the commerce layer on every single cart change, not suggested to a model. An unknown allergen name fails closed.',
    icon: ShieldCheck,
  },
  {
    title: 'Works in your assistant',
    body: 'The same tools are exposed over MCP, so you can order from Claude, Cursor or any MCP client with a bearer token.',
    icon: Plug,
  },
  {
    title: 'Diet-aware by default',
    body: 'Vegetarian, Jain and eggetarian rules come from your profile. Jain needs explicit Jain-friendly metadata, never a guess from the dish name.',
    icon: Leaf,
  },
]

async function featured() {
  try {
    const payload = await getPayload({ config })
    const { docs } = await payload.find({
      collection: 'restaurants',
      overrideAccess: false,
      depth: 0,
      limit: 6,
      sort: '-rating',
      where: { open: { equals: true } },
    })
    return docs.map((r) => ({
      code: r.code,
      name: r.name,
      city: r.city,
      cuisine: r.cuisine,
      rating: r.rating,
      from: Math.min(...r.menu.map((d) => d.price)),
      eta: Math.min(...r.menu.map((d) => d.prep)) + 8,
    }))
  } catch {
    return []
  }
}

export default async function LandingPage() {
  const restaurants = await featured()
  return (
    <div className={ui.page}>
      <SiteNav />

      <section
        className={`${ui.shell} grid gap-10 pt-12 pb-6 lg:grid-cols-[1.1fr_0.9fr] lg:items-center lg:pt-20`}
      >
        <div className="grid gap-5">
          <p className={ui.eyebrow}>AI ordering, done safely</p>
          <h1 className="text-4xl font-black leading-[1.05] tracking-tight sm:text-5xl lg:text-6xl">
            Just say what you&rsquo;re craving.
            <br />
            <span className="text-[#1F8A4C]">Genie handles the rest.</span>
          </h1>
          <p className={`${ui.muted} max-w-xl text-lg`}>
            &ldquo;Order something spicy under ₹300 that arrives in 30 minutes, no peanuts,
            I&rsquo;m vegetarian.&rdquo; Genie understands it, finds the dish, and shows you the
            cart before anything is ordered.
          </p>
          <div className="flex flex-wrap gap-3">
            <Link href="/chat" className={ui.primary}>
              <Sparkles size={18} aria-hidden /> Start ordering
            </Link>
            <Link href="/restaurants" className={ui.secondary}>
              <Store size={18} aria-hidden /> Browse restaurants
            </Link>
          </div>
          <div className={`${ui.muted} flex flex-wrap items-center gap-x-5 gap-y-2 text-sm`}>
            <span className="flex items-center gap-1.5">
              <ShieldCheck size={16} aria-hidden /> Allergen-safe by design
            </span>
            <span className="flex items-center gap-1.5">
              <BadgeCheck size={16} aria-hidden /> Confirmation required
            </span>
            <span className="flex items-center gap-1.5">
              <Plug size={16} aria-hidden /> MCP-ready
            </span>
          </div>
        </div>

        <div className={`${ui.card} grid gap-3 p-5`}>
          <p className="flex items-center gap-2 text-sm font-bold">
            <Sparkles size={17} className="text-[#1F8A4C]" aria-hidden /> Try asking Genie
          </p>
          {prompts.map((prompt) => (
            <Link
              key={prompt}
              href={`/chat?q=${encodeURIComponent(prompt)}`}
              className="group flex items-center justify-between gap-3 rounded-xl border border-[#E8E1D4] bg-[#FBF7F0] px-4 py-3 text-left text-sm font-medium transition-colors hover:border-[#1F8A4C] hover:bg-white"
            >
              {prompt}
              <ArrowRight
                size={16}
                aria-hidden
                className="shrink-0 text-[#9AA39C] transition-colors group-hover:text-[#1F8A4C]"
              />
            </Link>
          ))}
        </div>
      </section>

      <section className={`${ui.shell} py-10`}>
        <h2 className={ui.sectionTitle}>Popular right now</h2>
        <div className="mt-5 flex flex-wrap gap-2.5">
          {categories.map(({ label, icon: Icon }) => (
            <Link
              key={label}
              href={`/restaurants?q=${encodeURIComponent(label)}`}
              className={`${ui.secondary} !min-h-10 !px-4 text-sm`}
            >
              <Icon size={16} aria-hidden /> {label}
            </Link>
          ))}
        </div>
      </section>

      {restaurants.length > 0 && (
        <section className={`${ui.shell} py-6`}>
          <div className="flex flex-wrap items-end justify-between gap-3">
            <h2 className={ui.sectionTitle}>Top-rated kitchens</h2>
            <Link href="/restaurants" className={`${ui.ghost} !px-0`}>
              See all <ArrowRight size={16} aria-hidden />
            </Link>
          </div>
          <ul className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {restaurants.map((r) => (
              <li key={r.code} className={`${ui.card} p-5`}>
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="font-bold">{r.name}</p>
                    <p className={`${ui.muted} text-sm`}>
                      {r.cuisine} · {r.city}
                    </p>
                  </div>
                  <span className={ui.chip}>
                    <Star size={13} aria-hidden /> {r.rating.toFixed(1)}
                  </span>
                </div>
                <p className={`${ui.muted} mt-4 flex items-center gap-4 text-sm`}>
                  <span className="flex items-center gap-1.5">
                    <Wallet size={15} aria-hidden /> from ₹{r.from}
                  </span>
                  <span className="flex items-center gap-1.5">
                    <Clock size={15} aria-hidden /> ~{r.eta} min
                  </span>
                </p>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className={`${ui.shell} py-12`}>
        <h2 className={ui.sectionTitle}>How Genie works</h2>
        <ol className="mt-6 grid gap-4 md:grid-cols-3">
          {steps.map(({ title, body, icon: Icon }, index) => (
            <li key={title} className={`${ui.card} grid content-start gap-3 p-6`}>
              <span className="grid size-10 place-items-center rounded-xl bg-[#EAF4ED] text-[#166B3B]">
                <Icon size={20} aria-hidden />
              </span>
              <p className="font-bold">
                {index + 1}. {title}
              </p>
              <p className={`${ui.muted} text-sm`}>{body}</p>
            </li>
          ))}
        </ol>
      </section>

      <section className={`${ui.shell} py-6`}>
        <h2 className={ui.sectionTitle}>Why it&rsquo;s safe to let an agent order</h2>
        <ul className="mt-6 grid gap-4 md:grid-cols-3">
          {benefits.map(({ title, body, icon: Icon }) => (
            <li key={title} className={`${ui.card} grid content-start gap-3 p-6`}>
              <span className="grid size-10 place-items-center rounded-xl bg-[#EAF4ED] text-[#166B3B]">
                <Icon size={20} aria-hidden />
              </span>
              <p className="font-bold">{title}</p>
              <p className={`${ui.muted} text-sm`}>{body}</p>
            </li>
          ))}
        </ul>
      </section>

      <section className={`${ui.shell} py-12`}>
        <div className={`${ui.card} grid gap-4 p-8 text-center`}>
          <h2 className={ui.sectionTitle}>Hungry now?</h2>
          <p className={`${ui.muted} mx-auto max-w-xl`}>
            Set your diet and allergens once. Genie remembers your preferences and applies them to
            every order, while your newest instruction always wins.
          </p>
          <div className="flex flex-wrap justify-center gap-3">
            <Link href="/chat" className={ui.primary}>
              <Sparkles size={18} aria-hidden /> Ask Genie
            </Link>
            <Link href="/signup" className={ui.secondary}>
              Create an account
            </Link>
          </div>
        </div>
      </section>

      <SiteFooter />
    </div>
  )
}

'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { useEffect, useState } from 'react'
import { ChefHat, LogOut, Menu, Receipt, Sparkles, Store, User, X } from 'lucide-react'
import { action, ui } from '@/lib/ui'

type Session = { user?: { email: string; city: string; diet: string } | null }

const links = [
  { href: '/restaurants', label: 'Restaurants', icon: Store },
  { href: '/chat', label: 'Ask Genie', icon: Sparkles },
  { href: '/orders', label: 'Orders', icon: Receipt },
]

export function Logo({ compact = false }: { compact?: boolean }) {
  return (
    <Link href="/" className="flex items-center gap-2 font-black tracking-tight">
      <span className="grid size-9 place-items-center rounded-xl bg-[#1F8A4C] text-white">
        <ChefHat size={20} aria-hidden />
      </span>
      {!compact && (
        <span className="text-lg">
          Twiggy <span className="text-[#1F8A4C]">Genie</span>
        </span>
      )}
    </Link>
  )
}

export function SiteNav() {
  const pathname = usePathname()
  const [session, setSession] = useState<Session['user']>(null)
  const [open, setOpen] = useState(false)

  useEffect(() => {
    const controller = new AbortController()
    void action<Session>({ action: 'session' }, controller.signal)
      .then((result) => setSession(result.user ?? null))
      .catch(() => {})
    return () => controller.abort()
  }, [pathname])

  async function signOut() {
    await action({ action: 'logout' })
    window.location.href = '/'
  }

  return (
    <header className="sticky top-0 z-40 border-b border-[#E8E1D4] bg-[#FBF7F0]/90 backdrop-blur">
      <nav className={`${ui.shell} flex h-16 items-center justify-between gap-3`}>
        <Logo />
        <div className="hidden items-center gap-1 md:flex">
          {links.map(({ href, label, icon: Icon }) => (
            <Link
              key={href}
              href={href}
              aria-current={pathname === href ? 'page' : undefined}
              className={`${ui.ghost} ${pathname === href ? 'bg-[#EAF4ED] text-[#166B3B]' : ''}`}
            >
              <Icon size={17} aria-hidden /> {label}
            </Link>
          ))}
        </div>
        <div className="hidden items-center gap-2 md:flex">
          {session ? (
            <>
              <Link href="/profile" className={ui.ghost}>
                <User size={17} aria-hidden /> {session.email.split('@')[0]}
              </Link>
              <button onClick={signOut} className={ui.ghost} aria-label="Sign out">
                <LogOut size={17} aria-hidden />
              </button>
            </>
          ) : (
            <>
              <Link href="/signin" className={ui.ghost}>
                Sign in
              </Link>
              <Link href="/signup" className={ui.primary}>
                Get started
              </Link>
            </>
          )}
        </div>
        <button
          className={`${ui.ghost} md:hidden`}
          onClick={() => setOpen((v) => !v)}
          aria-expanded={open}
          aria-label={open ? 'Close menu' : 'Open menu'}
        >
          {open ? <X size={20} aria-hidden /> : <Menu size={20} aria-hidden />}
        </button>
      </nav>
      {open && (
        <div className="border-t border-[#E8E1D4] bg-white md:hidden">
          <div className={`${ui.shell} grid gap-1 py-3`}>
            {links.map(({ href, label, icon: Icon }) => (
              <Link key={href} href={href} className={ui.ghost} onClick={() => setOpen(false)}>
                <Icon size={17} aria-hidden /> {label}
              </Link>
            ))}
            {session ? (
              <>
                <Link href="/profile" className={ui.ghost} onClick={() => setOpen(false)}>
                  <User size={17} aria-hidden /> Profile
                </Link>
                <button onClick={signOut} className={`${ui.ghost} justify-start`}>
                  <LogOut size={17} aria-hidden /> Sign out
                </button>
              </>
            ) : (
              <>
                <Link href="/signin" className={ui.ghost} onClick={() => setOpen(false)}>
                  Sign in
                </Link>
                <Link
                  href="/signup"
                  className={`${ui.primary} mt-1`}
                  onClick={() => setOpen(false)}
                >
                  Get started
                </Link>
              </>
            )}
          </div>
        </div>
      )}
    </header>
  )
}

export function SiteFooter() {
  return (
    <footer className="mt-16 border-t border-[#E8E1D4] bg-white">
      <div className={`${ui.shell} grid gap-6 py-10 sm:grid-cols-[1.4fr_1fr_1fr]`}>
        <div className="grid gap-2">
          <Logo />
          <p className={`${ui.muted} max-w-sm text-sm`}>
            Order food in plain language, from Twiggy Genie or from any MCP-capable assistant.
            Dietary and allergen rules are enforced on the server, not in a prompt.
          </p>
        </div>
        <div className="grid content-start gap-2 text-sm">
          <p className="font-bold">Product</p>
          <Link href="/restaurants" className={ui.muted}>
            Restaurants
          </Link>
          <Link href="/chat" className={ui.muted}>
            Ask Genie
          </Link>
          <Link href="/orders" className={ui.muted}>
            Orders
          </Link>
        </div>
        <div className="grid content-start gap-2 text-sm">
          <p className="font-bold">Developers</p>
          <span className={ui.muted}>MCP endpoint: /mcp</span>
          <span className={ui.muted}>Test token: POST /api/eval/token</span>
          <Link href="/admin" className={ui.muted}>
            Admin
          </Link>
        </div>
      </div>
      <p className={`${ui.shell} ${ui.muted} pb-8 text-xs`}>
        Simulated ordering for an AI engineering challenge. No real food is delivered and no payment
        is taken.
      </p>
    </footer>
  )
}

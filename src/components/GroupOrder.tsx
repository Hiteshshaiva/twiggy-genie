'use client'

import Link from 'next/link'
import { useCallback, useEffect, useState } from 'react'
import { Check, Copy, Link2, Loader2, Lock, Plus, Search, Users } from 'lucide-react'
import { action, ui } from '@/lib/ui'

type Line = {
  dish_id: string
  name: string
  restaurant: string
  price: number
  quantity: number
  eta: number
  veg_type: string
  allergens: string[]
  added_by: string
}
type Group = {
  token: string
  title: string
  city: string
  closed: boolean
  is_owner: boolean
  owner_email: string
  participants: string[]
  items: Line[]
  total: number
  delivery_fee: number
  taxes: number
  grand_total: number
}
type Dish = { dish_id: string; name: string; price: number; eta: number; veg_type: string }
type Restaurant = { restaurant_id: string; name: string; dishes: Dish[] }

export function GroupOrder({ token }: { token: string }) {
  const [group, setGroup] = useState<Group | null>(null)
  const [signedIn, setSignedIn] = useState(false)
  const [query, setQuery] = useState('')
  const [results, setResults] = useState<Restaurant[]>([])
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [busy, setBusy] = useState('')
  const [copied, setCopied] = useState(false)
  const [confirmation, setConfirmation] = useState('')

  const load = useCallback(async () => {
    const result = await action<{ group?: Group; signed_in?: boolean; error?: string }>({
      action: 'group_view',
      token,
    })
    if (result.error) return setError(result.error)
    if (result.group) setGroup(result.group)
    setSignedIn(Boolean(result.signed_in))
  }, [token])

  useEffect(() => {
    void load()
    // Other people are adding items, so refresh periodically.
    const timer = setInterval(() => void load(), 6000)
    return () => clearInterval(timer)
  }, [load])

  useEffect(() => {
    if (!query.trim() || !signedIn) return setResults([])
    const controller = new AbortController()
    const timer = setTimeout(() => {
      void action<{ restaurants?: Restaurant[] }>(
        { action: 'search_restaurants', query, city: group?.city },
        controller.signal,
      )
        .then((result) => setResults((result.restaurants ?? []).slice(0, 4)))
        .catch(() => {})
    }, 250)
    return () => {
      controller.abort()
      clearTimeout(timer)
    }
  }, [query, signedIn, group?.city])

  async function add(dishId: string, quantity = 1) {
    setBusy(dishId)
    setError('')
    const result = await action<{ group?: Group; error?: string }>({
      action: 'group_add',
      token,
      dish_id: dishId,
      quantity,
    })
    setBusy('')
    if (result.error) return setError(result.error)
    if (result.group) setGroup(result.group)
  }

  async function place() {
    setBusy('place')
    setError('')
    const preview = await action<{
      confirmation_id?: string
      needs_extra_confirmation?: boolean
      error?: string
    }>({
      action: 'group_preview',
      token,
    })
    if (preview.error) {
      setBusy('')
      return setError(preview.error)
    }
    const placed = await action<{ order_id?: string; error?: string }>({
      action: 'place_order',
      confirmation_id: preview.confirmation_id,
      extra_confirmed: preview.needs_extra_confirmation ? true : undefined,
    })
    setBusy('')
    if (placed.error) return setError(placed.error)
    await action({ action: 'group_close', token })
    setConfirmation(placed.order_id ?? '')
    setNotice('Order placed for the group.')
    void load()
  }

  function copyLink() {
    void navigator.clipboard?.writeText(window.location.href).then(() => {
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    })
  }

  if (error && !group)
    return (
      <div className={`${ui.card} grid gap-3 p-8 text-center`}>
        <p className="font-bold">{error}</p>
        <Link href="/" className={`${ui.secondary} mx-auto`}>
          Back to Twiggy Genie
        </Link>
      </div>
    )
  if (!group)
    return (
      <p className={`${ui.muted} flex items-center gap-2 text-sm`}>
        <Loader2 size={16} className="animate-spin" aria-hidden /> Loading the group order…
      </p>
    )

  return (
    <div className="grid gap-6 lg:grid-cols-[1.1fr_0.9fr]">
      <div className={`${ui.card} grid content-start gap-4 p-6`}>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="text-2xl font-black tracking-tight">{group.title}</h1>
            <p className={`${ui.muted} text-sm`}>
              {group.city} · organised by {group.owner_email}
            </p>
          </div>
          <button onClick={copyLink} className={`${ui.secondary} !min-h-10 text-sm`}>
            {copied ? <Check size={15} aria-hidden /> : <Copy size={15} aria-hidden />}
            {copied ? 'Copied' : 'Copy link'}
          </button>
        </div>

        {group.closed && (
          <p className={`${ui.warn} flex items-center gap-2`}>
            <Lock size={15} aria-hidden /> This group order has been placed and is now closed.
          </p>
        )}
        {error && (
          <p className={ui.danger} role="alert">
            {error}
          </p>
        )}
        {notice && (
          <p className={`${ui.chip} !px-3 !py-2`} role="status">
            {notice} {confirmation && `Order ${confirmation}.`}
          </p>
        )}

        <div className="grid gap-2">
          <p className="flex items-center gap-2 text-sm font-bold">
            <Users size={16} className="text-[#1F8A4C]" aria-hidden />
            {group.participants.length}{' '}
            {group.participants.length === 1 ? 'person has' : 'people have'} added items
          </p>
          {group.items.length === 0 && (
            <p className={`${ui.muted} text-sm`}>Nothing in the shared cart yet.</p>
          )}
          {group.items.map((line) => (
            <div
              key={`${line.dish_id}-${line.added_by}`}
              className="flex items-start justify-between gap-3 border-t border-[#EFE9DD] pt-2 text-sm"
            >
              <div>
                <p className="font-semibold">
                  {line.quantity} × {line.name}
                </p>
                <p className={`${ui.muted} text-xs`}>
                  {line.restaurant} · ~{line.eta} min · added by {line.added_by}
                  {line.allergens.length ? ` · contains ${line.allergens.join(', ')}` : ''}
                </p>
              </div>
              <div className="flex shrink-0 items-center gap-2">
                <span className="font-bold">₹{line.price * line.quantity}</span>
                {signedIn && !group.closed && (
                  <button
                    onClick={() => add(line.dish_id, -1)}
                    disabled={busy === line.dish_id}
                    className={`${ui.ghost} !min-h-8 !px-2`}
                    aria-label={`Remove one ${line.name}`}
                  >
                    −
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>

        <div className="grid gap-1 border-t border-[#EFE9DD] pt-3 text-sm">
          <p className="flex justify-between">
            <span>Food subtotal</span>
            <span>₹{group.total}</span>
          </p>
          <p className="flex justify-between">
            <span>Delivery</span>
            <span>₹{group.delivery_fee}</span>
          </p>
          <p className="flex justify-between">
            <span>Taxes</span>
            <span>₹{group.taxes}</span>
          </p>
          <p className="flex justify-between font-extrabold">
            <span>Total</span>
            <span>₹{group.grand_total}</span>
          </p>
        </div>

        {group.is_owner && !group.closed && (
          <button
            onClick={place}
            disabled={busy === 'place' || !group.items.length}
            className={ui.primary}
          >
            {busy === 'place' && <Loader2 size={17} className="animate-spin" aria-hidden />}
            Place the group order
          </button>
        )}
        {!group.is_owner && !group.closed && (
          <p className={`${ui.muted} text-sm`}>Only {group.owner_email} can place this order.</p>
        )}
      </div>

      <div className={`${ui.card} grid content-start gap-3 p-6`}>
        <h2 className="flex items-center gap-2 text-lg font-black tracking-tight">
          <Plus size={18} className="text-[#1F8A4C]" aria-hidden /> Add your items
        </h2>
        {!signedIn ? (
          <>
            <p className={`${ui.muted} text-sm`}>
              Sign in to add to this order. Your own diet and allergens are enforced on anything you
              add.
            </p>
            <Link href="/signin" className={`${ui.primary} w-fit`}>
              Sign in
            </Link>
          </>
        ) : group.closed ? (
          <p className={`${ui.muted} text-sm`}>This order is closed.</p>
        ) : (
          <>
            <label className="relative block">
              <Search
                size={18}
                aria-hidden
                className="absolute left-3 top-1/2 -translate-y-1/2 text-[#9AA39C]"
              />
              <input
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Search a dish to add"
                aria-label="Search a dish to add"
                className={`${ui.field} pl-10`}
              />
            </label>
            {results.map((restaurant) => (
              <div key={restaurant.restaurant_id} className="grid gap-1">
                <p className="text-sm font-bold">{restaurant.name}</p>
                {restaurant.dishes.slice(0, 4).map((dish) => (
                  <button
                    key={dish.dish_id}
                    onClick={() => add(dish.dish_id)}
                    disabled={busy === dish.dish_id}
                    className="flex items-center justify-between gap-3 rounded-xl border border-[#E8E1D4] bg-[#FBF7F0] px-3 py-2 text-left text-sm hover:border-[#1F8A4C] hover:bg-white"
                  >
                    <span>
                      {dish.name}
                      <span className={`${ui.muted} ml-2 text-xs`}>~{dish.eta} min</span>
                    </span>
                    <span className="font-bold">₹{dish.price}</span>
                  </button>
                ))}
              </div>
            ))}
            {query && results.length === 0 && (
              <p className={`${ui.muted} text-sm`}>Nothing matches that in {group.city}.</p>
            )}
          </>
        )}
        <p className={`${ui.muted} flex items-start gap-2 border-t border-[#EFE9DD] pt-3 text-xs`}>
          <Link2 size={14} className="mt-0.5 shrink-0" aria-hidden />
          Anyone with this link can see and add to the order. Only the organiser can place it.
        </p>
      </div>
    </div>
  )
}

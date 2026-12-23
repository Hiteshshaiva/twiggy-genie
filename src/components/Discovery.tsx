'use client'

import Link from 'next/link'
import { useEffect, useMemo, useState } from 'react'
import { Clock, Leaf, Loader2, Search, Star, Utensils, Wallet, X } from 'lucide-react'
import { action, CITIES, ui } from '@/lib/ui'

type Dish = {
  dish_id: string
  name: string
  price: number
  eta: number
  veg_type: 'veg' | 'egg' | 'nonveg'
  jain: boolean
  spice: number
  allergens: string[]
  rating: number
}
type Restaurant = {
  restaurant_id: string
  name: string
  cuisine: string
  rating: number
  eta: number
  open: boolean
  from: number
  dishes: Dish[]
}

const vegBadge = (type: Dish['veg_type']) =>
  type === 'veg'
    ? 'bg-[#EAF4ED] text-[#166B3B]'
    : type === 'egg'
      ? 'bg-[#FDF6EA] text-[#7A5312]'
      : 'bg-[#FDF0ED] text-[#91300C]'

export function Discovery({ initialQuery = '' }: { initialQuery?: string }) {
  const [city, setCity] = useState<string>(CITIES[0])
  const [query, setQuery] = useState(initialQuery)
  const [cuisine, setCuisine] = useState('')
  const [maxPrice, setMaxPrice] = useState('')
  const [minRating, setMinRating] = useState('')
  const [maxEta, setMaxEta] = useState('')
  const [vegOnly, setVegOnly] = useState(false)
  const [restaurants, setRestaurants] = useState<Restaurant[]>([])
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(true)
  const [openMenu, setOpenMenu] = useState<string | null>(null)

  useEffect(() => {
    const controller = new AbortController()
    void action<{ user?: { city?: string } | null }>({ action: 'session' }, controller.signal)
      .then((result) => result.user?.city && setCity(result.user.city))
      .catch(() => {})
    return () => controller.abort()
  }, [])

  useEffect(() => {
    const controller = new AbortController()
    const timer = setTimeout(() => {
      setBusy(true)
      void action<{
        restaurants?: Restaurant[]
        note?: string
        broadened?: boolean
        error?: string
      }>(
        {
          action: 'search_restaurants',
          city,
          query: query || undefined,
          cuisine: cuisine || undefined,
          veg_only: vegOnly || undefined,
          max_price: maxPrice ? Number(maxPrice) : undefined,
          min_rating: minRating ? Number(minRating) : undefined,
          max_eta_minutes: maxEta ? Number(maxEta) : undefined,
        },
        controller.signal,
      )
        .then((result) => {
          setRestaurants(result.restaurants ?? [])
          setNote(result.broadened ? (result.note ?? '') : '')
        })
        .catch(() => {})
        .finally(() => setBusy(false))
    }, 250)
    return () => {
      controller.abort()
      clearTimeout(timer)
    }
  }, [city, query, cuisine, vegOnly, maxPrice, minRating, maxEta])

  const cuisines = useMemo(
    () => [...new Set(restaurants.map((r) => r.cuisine))].sort(),
    [restaurants],
  )
  const clear = () => {
    setQuery('')
    setCuisine('')
    setMaxPrice('')
    setMinRating('')
    setMaxEta('')
    setVegOnly(false)
  }

  return (
    <div className="grid gap-6">
      <div className={`${ui.card} grid gap-3 p-4 sm:p-5`}>
        <div className="grid gap-3 sm:grid-cols-[1fr_auto]">
          <label className="relative block">
            <Search
              size={18}
              aria-hidden
              className="absolute left-3 top-1/2 -translate-y-1/2 text-[#9AA39C]"
            />
            <input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search dishes, cuisines or restaurants"
              aria-label="Search dishes, cuisines or restaurants"
              className={`${ui.field} pl-10`}
            />
          </label>
          <select
            value={city}
            onChange={(event) => setCity(event.target.value)}
            aria-label="Delivery city"
            className={`${ui.field} sm:w-44`}
          >
            {CITIES.map((value) => (
              <option key={value}>{value}</option>
            ))}
          </select>
        </div>
        <div className="flex flex-wrap items-end gap-3">
          <label className={`${ui.label} w-40`}>
            Cuisine
            <select
              value={cuisine}
              onChange={(event) => setCuisine(event.target.value)}
              className={ui.field}
            >
              <option value="">Any</option>
              {cuisines.map((value) => (
                <option key={value}>{value}</option>
              ))}
            </select>
          </label>
          <label className={`${ui.label} w-32`}>
            Max price
            <input
              value={maxPrice}
              onChange={(event) => setMaxPrice(event.target.value)}
              type="number"
              min={1}
              placeholder="₹"
              className={ui.field}
            />
          </label>
          <label className={`${ui.label} w-32`}>
            Min rating
            <select
              value={minRating}
              onChange={(event) => setMinRating(event.target.value)}
              className={ui.field}
            >
              <option value="">Any</option>
              {['3', '3.5', '4', '4.5'].map((value) => (
                <option key={value}>{value}</option>
              ))}
            </select>
          </label>
          <label className={`${ui.label} w-36`}>
            Max ETA (min)
            <input
              value={maxEta}
              onChange={(event) => setMaxEta(event.target.value)}
              type="number"
              min={5}
              placeholder="30"
              className={ui.field}
            />
          </label>
          <label className="flex min-h-11 cursor-pointer items-center gap-2 rounded-xl border border-[#D8D0C0] bg-white px-3 text-sm font-semibold has-checked:border-[#1F8A4C] has-checked:bg-[#EAF4ED] has-checked:text-[#166B3B]">
            <input
              type="checkbox"
              checked={vegOnly}
              onChange={(event) => setVegOnly(event.target.checked)}
              className="accent-[#1F8A4C]"
            />
            <Leaf size={15} aria-hidden /> Veg only
          </label>
          <button onClick={clear} className={ui.ghost}>
            <X size={16} aria-hidden /> Clear
          </button>
        </div>
        <p className={`${ui.muted} text-sm`}>
          Results already exclude anything your profile forbids. Closed kitchens are hidden.
        </p>
      </div>

      {note && <p className={ui.warn}>{note}</p>}

      {busy && (
        <p className={`${ui.muted} flex items-center gap-2 text-sm`}>
          <Loader2 size={16} className="animate-spin" aria-hidden /> Searching…
        </p>
      )}

      {!busy && restaurants.length === 0 && (
        <div className={`${ui.card} grid gap-2 p-8 text-center`}>
          <p className="font-bold">Nothing matches those filters</p>
          <p className={`${ui.muted} text-sm`}>
            Try widening the price, rating or ETA, or ask Genie to find an alternative.
          </p>
          <Link href="/chat" className={`${ui.secondary} mx-auto mt-2`}>
            Ask Genie instead
          </Link>
        </div>
      )}

      <ul className="grid gap-4 md:grid-cols-2">
        {restaurants.map((restaurant) => {
          const expanded = openMenu === restaurant.restaurant_id
          return (
            <li key={restaurant.restaurant_id} className={`${ui.card} p-5`}>
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="font-bold">{restaurant.name}</p>
                  <p className={`${ui.muted} text-sm`}>{restaurant.cuisine}</p>
                </div>
                <span className={ui.chip}>
                  <Star size={13} aria-hidden /> {restaurant.rating.toFixed(1)}
                </span>
              </div>
              <p className={`${ui.muted} mt-3 flex flex-wrap items-center gap-4 text-sm`}>
                <span className="flex items-center gap-1.5">
                  <Wallet size={15} aria-hidden /> from ₹{restaurant.from}
                </span>
                <span className="flex items-center gap-1.5">
                  <Clock size={15} aria-hidden /> ~{restaurant.eta} min
                </span>
                <span className="flex items-center gap-1.5">
                  <Utensils size={15} aria-hidden /> {restaurant.dishes.length} dishes
                </span>
              </p>
              <button
                onClick={() => setOpenMenu(expanded ? null : restaurant.restaurant_id)}
                aria-expanded={expanded}
                className={`${ui.secondary} mt-4 !min-h-10 w-full text-sm`}
              >
                {expanded ? 'Hide menu' : 'View menu'}
              </button>
              {expanded && (
                <ul className="mt-3 grid gap-2">
                  {restaurant.dishes.slice(0, 12).map((dish) => (
                    <li
                      key={dish.dish_id}
                      className="flex items-start justify-between gap-3 border-t border-[#EFE9DD] pt-2 text-sm"
                    >
                      <div>
                        <p className="font-semibold">{dish.name}</p>
                        <p className={`${ui.muted} text-xs`}>
                          ~{dish.eta} min · spice {dish.spice}/5
                          {dish.jain ? ' · Jain-friendly' : ''}
                          {dish.allergens.length ? ` · contains ${dish.allergens.join(', ')}` : ''}
                        </p>
                      </div>
                      <div className="flex shrink-0 items-center gap-2">
                        <span
                          className={`rounded-md px-1.5 py-0.5 text-[11px] font-bold ${vegBadge(dish.veg_type)}`}
                        >
                          {dish.veg_type === 'veg'
                            ? 'VEG'
                            : dish.veg_type === 'egg'
                              ? 'EGG'
                              : 'NON-VEG'}
                        </span>
                        <span className="font-bold">₹{dish.price}</span>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </li>
          )
        })}
      </ul>
    </div>
  )
}

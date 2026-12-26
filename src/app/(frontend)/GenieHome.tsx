'use client'

import Image from 'next/image'
import { useEffect, useRef, useState, type FormEvent } from 'react'
import { listen, speak, speechSupported, stopSpeaking } from '@/lib/voice'

type Dish = {
  dish_id: string
  name: string
  price: number
  eta: number
  veg_type: string
  allergens: string[]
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
type Line = Dish & { quantity: number }
type Profile = {
  email: string
  city: string
  diet: string
  address?: string
  latitude?: number
  longitude?: number
  budget: number
  allergens: string[]
}
type Preferences = {
  cuisines: string[]
  dislikes: string[]
  favourite_dishes: string[]
  min_spice?: number | null
  max_spice?: number | null
  budget_per_dish?: number | null
  notes?: string | null
}
type TrackedOrder = { order_id: string; status: string; total?: number }
type Charges = { subtotal?: number; delivery_fee?: number; taxes?: number; grand_total?: number }
type Reply = Charges & {
  error?: string
  restaurants?: Restaurant[]
  items?: Line[]
  total?: number
  user?: Profile | null
  confirmation_id?: string
  status?: string
  order_id?: string
  answer?: string
  trace?: string[]
  needs_extra_confirmation?: boolean
  engine?: 'llm' | 'rules'
  fallback_reason?: string
  preferences?: Preferences
  orders?: TrackedOrder[]
}
const spiceLabels = ['0 · none', '1', '2', '3', '4', '5 · fiery']
const cities = ['Bengaluru', 'Mumbai', 'Delhi', 'Hyderabad', 'Chennai', 'Pune']
const prompts = [
  'Find spicy vegetarian food under ₹300',
  'Show me Jain-friendly restaurants',
  'Order my usual meal',
  'Find something without peanuts',
  'Show meals that arrive within 30 minutes',
]
const filters = [
  'All cuisines',
  'North Indian',
  'Biryani',
  'South Indian',
  'Chinese',
  'Desserts',
  'Street Food',
]
const field = 'min-h-11 w-full rounded-xl border border-[#e5ded6] bg-white px-3 text-sm'
const primary =
  'min-h-11 rounded-xl bg-[#bb3c0c] px-4 font-bold text-white hover:bg-[#9e3007] disabled:opacity-60'
const paths: Record<string, string> = {
  spark: 'M12 2l2.5 7.5L22 12l-7.5 2.5L12 22l-2.5-7.5L2 12l7.5-2.5L12 2Z',
  pin: 'M20 10c0 6-8 12-8 12S4 16 4 10a8 8 0 1 1 16 0ZM12 13a3 3 0 1 0 0-6 3 3 0 0 0 0 6Z',
  bag: 'M5 7h14l2 14H3L5 7Zm4 2V5a3 3 0 0 1 6 0v4',
  user: 'M16 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0ZM4 21v-2a5 5 0 0 1 5-5h6a5 5 0 0 1 5 5v2',
  arrow: 'M3 12h17m-7-7 7 7-7 7',
  send: 'm3 3 18 9-18 9 4-9-4-9Zm4 9h14',
  clock: 'M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0ZM12 6v6l4 2',
  shield: 'm12 2 8 4v6c0 4-4 8-8 10-4-2-8-6-8-10V6l8-4Zm-3 10 2 2 4-4',
  star: 'm12 2 3 6 7 1-5 5 1 7-6-3-6 3 1-7-5-5 7-1 3-6Z',
  grid: 'M3 3h7v7H3zm11 0h7v7h-7zM3 14h7v7H3zm11 0h7v7h-7z',
  close: 'm5 5 14 14M19 5 5 19',
  chevron: 'm6 9 6 6 6-6',
  search: 'M17 10a7 7 0 1 1-14 0 7 7 0 0 1 14 0Zm-2 5 6 6',
  fork: 'M4 3v6a3 3 0 0 0 6 0V3M7 3v19M20 3c-4 2-5 6-5 10h5m0-10v19',
}
function Icon({ name, size = 19 }: { name: string; size?: number }) {
  return (
    <svg
      aria-hidden="true"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d={paths[name]} />
    </svg>
  )
}
function FoodImage({ index, alt }: { index: number; alt: string }) {
  const [failed, setFailed] = useState(false)
  return failed ? (
    <div className="grid h-full place-items-center bg-[#41261c] text-[#ffb895]">
      <Icon name="fork" size={48} />
    </div>
  ) : (
    <Image
      src={`/twiggy-${index}.webp`}
      fill
      alt={alt}
      sizes="(max-width: 640px) 100vw, 55vw"
      className="object-cover"
      onError={() => setFailed(true)}
    />
  )
}
async function request(action: string, args: Record<string, unknown> = {}): Promise<Reply> {
  try {
    return await (
      await fetch('/api/genie', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action, ...args }),
      })
    ).json()
  } catch {
    return { error: 'Could not reach Twiggy. Please try again.' }
  }
}

async function streamChat(
  args: Record<string, unknown>,
  onTool: (tool: string) => void,
): Promise<Reply> {
  try {
    const response = await fetch('/api/genie', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/x-ndjson' },
      body: JSON.stringify({ action: 'chat', ...args }),
    })
    if (!response.body || !response.headers.get('content-type')?.includes('application/x-ndjson'))
      return await response.json()
    const reader = response.body.pipeThrough(new TextDecoderStream()).getReader()
    let pending = ''
    let reply: Reply = { error: 'The reply was interrupted. Please try again.' }
    while (true) {
      const { done, value } = await reader.read()
      if (done) return reply
      const lines = (pending + value).split('\n')
      pending = lines.pop() ?? ''
      for (const line of lines) {
        const event = JSON.parse(line)
        if (event.tool) onTool(event.tool)
        if (event.reply) reply = event.reply
      }
    }
  } catch {
    return { error: 'Could not reach Twiggy. Please try again.' }
  }
}

export default function HomePage({ initialPrompt = '' }: { initialPrompt?: string }) {
  const [city, setCity] = useState('Bengaluru')
  const [filter, setFilter] = useState(filters[0])
  const [search, setSearch] = useState('')
  const [restaurants, setRestaurants] = useState<Restaurant[]>([])
  const [loading, setLoading] = useState(true)
  const [browseError, setBrowseError] = useState('')
  const [showAll, setShowAll] = useState(false)
  const [panel, setPanel] = useState<'menu' | 'cart' | 'profile' | 'orders' | 'prefs' | null>(null)
  const [menu, setMenu] = useState<Restaurant | null>(null)
  const [profile, setProfile] = useState<Profile | null>(null)
  const [items, setItems] = useState<Line[]>([])
  const [total, setTotal] = useState(0)
  const [charges, setCharges] = useState<Charges>({})
  const [authMode, setAuthMode] = useState('login')
  const [notice, setNotice] = useState('')
  const [input, setInput] = useState(initialPrompt)
  // Voice ordering (bonus). Controls only appear where the browser supports it.
  const [voiceReady, setVoiceReady] = useState(false)
  const [listening, setListening] = useState(false)
  const [speakReplies, setSpeakReplies] = useState(false)
  const [voiceError, setVoiceError] = useState('')
  const stopListening = useRef<(() => void) | null>(null)
  const [messages, setMessages] = useState<{ user?: boolean; text: string; trace?: string[] }[]>([])
  const [busy, setBusy] = useState(false)
  const [liveTrace, setLiveTrace] = useState<string[]>([])
  const [confirmation, setConfirmation] = useState<string>()
  const [extra, setExtra] = useState(false)
  const [order, setOrder] = useState<{ id: string; status: string } | null>(null)
  const [orders, setOrders] = useState<TrackedOrder[]>([])
  const [live, setLive] = useState<'off' | 'connecting' | 'live' | 'polling'>('off')
  const [prefs, setPrefs] = useState<Preferences | null>(null)
  const [engine, setEngine] = useState<'llm' | 'rules' | null>(null)
  const chat = useRef<HTMLInputElement>(null)
  const dialog = useRef<HTMLDialogElement>(null)
  const chatLog = useRef<HTMLDivElement>(null)
  function sync(result: Reply) {
    if (result.items && !result.order_id) {
      setItems(result.items)
      setTotal(result.total ?? 0)
      setCharges({
        subtotal: result.subtotal,
        delivery_fee: result.delivery_fee,
        taxes: result.taxes,
        grand_total: result.grand_total,
      })
    }
    if (result.user !== undefined) {
      setProfile(result.user)
      if (result.user) setCity(result.user.city)
    }
    if (result.order_id && result.status) {
      setOrder({ id: result.order_id, status: result.status })
      setOrders((list) => [
        { order_id: result.order_id!, status: result.status!, total: result.total },
        ...list.filter((o) => o.order_id !== result.order_id),
      ])
    }
    if (result.orders) setOrders(result.orders)
    if (result.preferences) setPrefs(result.preferences)
    if (result.engine) setEngine(result.engine)
  }
  useEffect(() => {
    void request('session').then(sync)
  }, [])
  useEffect(() => {
    let active = true
    void request('browse', { city }).then((result) => {
      if (active) {
        setRestaurants(result.restaurants ?? [])
        setBrowseError(result.error ?? '')
        setLoading(false)
      }
    })
    return () => {
      active = false
    }
  }, [city, profile])
  useEffect(() => {
    if (panel && !dialog.current?.open) dialog.current?.showModal()
    if (!panel && dialog.current?.open) dialog.current.close()
  }, [panel])
  useEffect(() => {
    if (chatLog.current) chatLog.current.scrollTop = chatLog.current.scrollHeight
  }, [messages, busy])
  // G3: pushed order status. EventSource reconnects on its own; if the stream
  // never opens (proxy, old browser) the poll below keeps tracking working.
  useEffect(() => {
    if (!profile || typeof EventSource === 'undefined') {
      setLive('off')
      return
    }
    setLive('connecting')
    const source = new EventSource('/api/orders/stream')
    source.addEventListener('ready', () => setLive('live'))
    source.addEventListener('order', (event) => {
      const data = JSON.parse((event as MessageEvent).data) as TrackedOrder
      setOrders((list) => [data, ...list.filter((o) => o.order_id !== data.order_id)])
      setOrder((current) =>
        current && current.id === data.order_id
          ? { id: data.order_id, status: data.status }
          : current,
      )
    })
    source.onerror = () => setLive((current) => (current === 'live' ? 'connecting' : 'polling'))
    return () => {
      source.close()
      setLive('off')
    }
  }, [profile?.email])
  useEffect(() => {
    if (!profile || live === 'live') return
    if (!order || ['DELIVERED', 'CANCELLED'].includes(order.status)) return
    const timer = setInterval(() => {
      void request('track_order', { order_id: order.id }).then(sync)
    }, 5000)
    return () => clearInterval(timer)
  }, [profile?.email, live, order?.id, order?.status])
  function open(next: typeof panel) {
    setNotice('')
    setPanel(next)
    if (next === 'prefs' && profile) void request('get_preferences').then(sync)
    if (next === 'orders' && profile) void request('orders').then(sync)
  }
  function focusGenie() {
    chat.current?.scrollIntoView({ block: 'center' })
    chat.current?.focus({ preventScroll: true })
  }
  async function send(text: string) {
    if (!text.trim() || busy) return
    setInput('')
    setBusy(true)
    setLiveTrace([])
    setMessages((m) => [...m, { user: true, text }])
    const history = messages
      .slice(-10)
      .map((m) => ({ role: m.user ? 'user' : 'assistant', content: m.text }))
    const r = await streamChat(
      { text, city, messages: history, confirmation_id: confirmation, extra_confirmed: extra },
      (name) => setLiveTrace((current) => [...current, name]),
    )
    sync(r)
    setConfirmation(r.confirmation_id)
    setExtra(!!r.needs_extra_confirmation)
    if (r.order_id) {
      setItems([])
      setTotal(0)
    }
    const reply = r.error ?? r.answer ?? 'Try another request.'
    setMessages((m) => [...m, { text: reply, trace: r.trace }])
    if (speakReplies) speak(reply)
    setBusy(false)
  }

  useEffect(() => {
    setVoiceReady(speechSupported())
    return () => {
      stopListening.current?.()
      stopSpeaking()
    }
  }, [])

  function toggleListening() {
    setVoiceError('')
    if (listening) {
      stopListening.current?.()
      stopListening.current = null
      setListening(false)
      return
    }
    stopSpeaking()
    const stop = listen(
      (transcript, final) => {
        setInput(transcript)
        if (final && transcript.trim()) void send(transcript)
      },
      (error) => {
        setListening(false)
        stopListening.current = null
        if (error) setVoiceError(error)
      },
    )
    if (!stop) return setVoiceError('Speech recognition is not available in this browser.')
    stopListening.current = stop
    setListening(true)
  }
  async function mutate(action: string, args: Record<string, unknown> = {}) {
    if (busy) return
    setBusy(true)
    setNotice('')
    const r = await request(action, args)
    sync(r)
    setBusy(false)
    if (r.error) {
      setNotice(r.error)
      return
    }
    setConfirmation(r.confirmation_id)
    setExtra(!!r.needs_extra_confirmation)
    if (action === 'place_order') {
      setItems([])
      setTotal(0)
      setNotice('Your simulated order is placed.')
      setPanel('orders')
    }
    if (action === 'logout') {
      setOrder(null)
      setOrders([])
      setPrefs(null)
      setMessages([])
      setPanel(null)
    }
    if (action === 'forget_preferences') setNotice('Saved preferences deleted.')
    if (action === 'update_preferences') setNotice('Preferences saved.')
    if (action === 'login' || action === 'signup' || action === 'profile') setPanel(null)
  }
  function submitPreferences(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const values = Object.fromEntries(new FormData(e.currentTarget))
    const list = (key: string) =>
      String(values[key] ?? '')
        .split(',')
        .map((x) => x.trim())
        .filter(Boolean)
    const number = (key: string) =>
      values[key] === '' || values[key] == null ? null : Number(values[key])
    void mutate('update_preferences', {
      cuisines: list('cuisines'),
      dislikes: list('dislikes'),
      favourite_dishes: list('favourite_dishes'),
      min_spice: number('min_spice'),
      max_spice: number('max_spice'),
      budget_per_dish: number('budget_per_dish'),
      notes: String(values.notes ?? '').slice(0, 300) || null,
    })
  }
  function submitProfile(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const values = Object.fromEntries(new FormData(e.currentTarget))
    void mutate(profile ? 'profile' : authMode, {
      ...values,
      budget: Number(values.budget ?? 500),
      allergens: String(values.allergens ?? '')
        .split(',')
        .map((x) => x.trim())
        .filter(Boolean),
    })
  }
  const visible = restaurants.filter((r) => {
    const matches = (value: string) =>
      `${r.name} ${r.cuisine} ${r.dishes.map((d) => d.name).join(' ')}`
        .toLowerCase()
        .includes(value.toLowerCase())
    return (
      (filter === 'All cuisines' ||
        (filter === 'Biryani' ? matches(filter) : r.cuisine === filter)) &&
      matches(search)
    )
  })
  const count = items.reduce((n, x) => n + x.quantity, 0)
  return (
    <main className="min-h-screen bg-[#fbf8f3] text-[#211913]">
      <header className="border-b border-[#eee7de] bg-[#fffcf8]">
        <div className="mx-auto flex min-h-[76px] max-w-[1440px] flex-wrap items-center gap-x-6 gap-y-2 px-5 py-3 sm:px-10 lg:px-14">
          <a
            href="/"
            className="flex items-center gap-2.5 text-[24px] font-extrabold tracking-[-.06em]"
          >
            <span className="grid size-10 place-items-center rounded-[13px] bg-[#c84413] text-white">
              <Icon name="spark" size={23} />
            </span>
            twiggy<span className="-ml-1 text-[#ae360b]">genie</span>
            <span className="-ml-2 text-[#ae360b]">.</span>
          </a>
          <div className="flex min-h-11 items-center gap-2 sm:border-l sm:border-[#e7dfd5] sm:pl-5">
            <span className="text-[#ae360b]">
              <Icon name="pin" />
            </span>
            <span>
              <span className="block text-xs font-bold uppercase tracking-wider text-[#69584c]">
                Delivery city
              </span>
              {profile ? (
                <button className="min-h-11 text-sm font-bold" onClick={() => open('profile')}>
                  {profile.city}
                </button>
              ) : (
                <select
                  aria-label="Delivery city"
                  value={city}
                  onChange={(e) => {
                    setLoading(true)
                    setCity(e.target.value)
                    setShowAll(false)
                  }}
                  className="min-h-11 bg-transparent text-sm font-bold"
                >
                  {cities.map((c) => (
                    <option key={c}>{c}</option>
                  ))}
                </select>
              )}
            </span>
          </div>
          <nav aria-label="Main" className="ml-auto flex flex-wrap gap-1 sm:gap-3">
            <a
              href="#restaurants"
              className="hidden min-h-11 items-center px-3 text-sm font-bold md:flex"
            >
              Explore
            </a>
            <button
              onClick={focusGenie}
              className="hidden min-h-11 items-center gap-2 px-3 text-sm font-bold text-[#a8320a] md:flex"
            >
              <Icon name="spark" size={16} /> Ask Genie
            </button>
            <button
              onClick={() => open('profile')}
              className="flex min-h-11 items-center gap-2 rounded-xl px-3 text-sm font-bold"
            >
              <Icon name="user" />
              {profile ? 'Profile' : 'Sign in'}
            </button>
            <button
              onClick={() => open('cart')}
              className="flex min-h-11 items-center gap-2 rounded-xl bg-[#f9e9de] px-3 text-sm font-bold text-[#8d2b0a]"
            >
              <Icon name="bag" /> Cart{' '}
              <span className="rounded-full bg-[#ab340b] px-1.5 text-xs text-white">{count}</span>
            </button>
          </nav>
        </div>
      </header>
      <div className="mx-auto max-w-[1440px] px-5 pb-10 pt-6 sm:px-10 lg:px-14 lg:pt-8">
        <section className="relative isolate overflow-hidden rounded-[28px] bg-[#231611] text-white">
          <div className="absolute inset-y-0 right-0 w-full sm:w-[66%]">
            <FoodImage index={0} alt="Smoky paneer tikka with lime and sliced onion" />
          </div>
          <div className="absolute inset-0 bg-gradient-to-r from-[#241610] from-15% via-[#241610]/95 via-43% to-[#241610]/15" />
          <div className="relative max-w-[690px] px-6 py-10 sm:px-11 lg:px-14 lg:py-12">
            <p className="mb-5 inline-flex items-center gap-2 rounded-full border border-[#ffba8a]/40 bg-[#3c2419] px-3 py-1.5 text-xs font-extrabold uppercase tracking-[.14em] text-[#ffd0af]">
              <Icon name="spark" size={14} /> The food delivery sidekick
            </p>
            <h1 className="text-[clamp(2.9rem,6vw,5.55rem)] font-extrabold leading-[.96] tracking-[-.075em]">
              Good food.
              <br />
              <span className="text-[#ff9258]">Just ask.</span>
            </h1>
            <p className="mt-5 max-w-[370px] text-[16px] leading-relaxed text-[#f1dfd3]">
              A craving, a budget, or a picky palate? Tell Genie what you want and find food that
              fits.
            </p>
            <div className="mt-7 flex flex-wrap gap-3">
              <button
                onClick={focusGenie}
                className="flex min-h-12 items-center gap-2 rounded-xl bg-[#ff9258] px-5 text-sm font-extrabold text-[#28150d] hover:bg-[#ffad83]"
              >
                <Icon name="spark" size={17} /> Ask Genie <Icon name="arrow" size={16} />
              </button>
              <a
                href="#restaurants"
                className="flex min-h-12 items-center rounded-xl border border-[#ffebdb]/50 bg-[#261610]/70 px-5 text-sm font-bold"
              >
                Browse restaurants
              </a>
            </div>
          </div>
          <span className="absolute bottom-6 right-6 hidden items-center gap-2 rounded-full bg-[#211610]/95 px-3 py-2 text-xs font-bold text-[#ffdfce] md:flex">
            <Icon name="fork" size={14} /> From craving to cart
          </span>
        </section>
        <div className="mt-8 grid items-start gap-7 lg:grid-cols-[minmax(0,1fr)_350px] xl:grid-cols-[minmax(0,1fr)_385px]">
          <section id="restaurants" className="min-w-0 scroll-mt-5">
            <div className="flex flex-wrap items-end justify-between gap-3">
              <div>
                <p className="mb-1.5 text-xs font-extrabold uppercase tracking-[.19em] text-[#a8320a]">
                  Discover local
                </p>
                <h2 className="text-[34px] font-extrabold leading-none tracking-[-.055em] sm:text-[40px]">
                  Restaurants near you
                </h2>
                <p className="mt-2 text-sm text-[#66574d]">Explore kitchens across {city}.</p>
              </div>
              <label className="flex min-h-11 items-center gap-2 rounded-xl border border-[#e8ddd3] bg-[#fffcf8] px-3 text-[#66574d]">
                <Icon name="search" size={16} />
                <input
                  aria-label="Search restaurants or dishes"
                  placeholder="Search food"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  className="w-28 bg-transparent text-sm text-[#211913]"
                />
              </label>
            </div>
            <div className="my-5 flex flex-wrap gap-2">
              {filters.map((f, i) => (
                <button
                  key={f}
                  aria-pressed={filter === f}
                  onClick={() => {
                    setFilter(f)
                    setShowAll(false)
                  }}
                  className={`flex min-h-11 items-center gap-2 rounded-full px-3.5 text-sm font-bold ${filter === f ? 'bg-[#2b1d16] text-white' : 'border border-[#e9dfd6] bg-[#fffaf5] hover:bg-[#f8e9df]'}`}
                >
                  {i === 0 && <Icon name="grid" size={14} />} {f}
                </button>
              ))}
            </div>
            {loading ? (
              <p role="status" className="rounded-2xl border border-[#e8ddd3] p-6">
                Finding local kitchens…
              </p>
            ) : !visible.length ? (
              <p role="status" className="rounded-2xl border border-[#e8ddd3] p-6">
                {browseError || 'No restaurants match. Try another cuisine or search.'}
              </p>
            ) : (
              <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
                {visible.slice(0, showAll ? visible.length : 6).map((r, i) => (
                  <button
                    key={r.restaurant_id}
                    onClick={() => {
                      setMenu(r)
                      open('menu')
                    }}
                    className="group overflow-hidden rounded-[20px] border border-[#eee3da] bg-[#fffcf8] text-left shadow-[0_4px_18px_#4727120a] hover:border-[#de9c7b]"
                  >
                    <div className="relative aspect-[1.6] overflow-hidden bg-[#42281d]">
                      <FoodImage
                        key={i}
                        index={
                          r.cuisine === 'South Indian'
                            ? 2
                            : r.cuisine === 'North Indian'
                              ? 0
                              : i % 2
                                ? 1
                                : 3
                        }
                        alt={`${r.cuisine} serving suggestion`}
                      />
                      <span className="absolute left-3 top-3 rounded-full bg-[#fffbf5] px-2.5 py-1 text-xs font-extrabold text-[#483226]">
                        {r.open ? 'OPEN NOW' : 'CLOSED'}
                      </span>
                    </div>
                    <div className="p-3.5">
                      <div className="flex items-start justify-between gap-2">
                        <h3 className="text-[19px] font-extrabold leading-snug tracking-[-.04em]">
                          {r.name}
                        </h3>
                        <span className="flex shrink-0 items-center gap-1 rounded-lg bg-[#e8f1e4] px-1.5 py-1 text-xs font-extrabold text-[#295135]">
                          <Icon name="star" size={12} />
                          {r.rating.toFixed(1)}
                        </span>
                      </div>
                      <p className="mt-1 text-sm text-[#66574d]">{r.cuisine}</p>
                      <div className="mt-3 flex items-center gap-2 border-t border-[#f0e7df] pt-3 text-sm font-bold">
                        <Icon name="clock" size={15} /> {r.eta} min{' '}
                        <span className="ml-auto text-[#92360f]">From ₹{r.from}</span>
                      </div>
                    </div>
                  </button>
                ))}
              </div>
            )}
            {visible.length > 6 && (
              <button
                onClick={() => setShowAll((x) => !x)}
                className="mt-4 flex min-h-11 items-center gap-2 rounded-xl border border-[#e8ddd3] bg-[#fffaf5] px-4 text-sm font-bold"
              >
                {showAll ? 'Show fewer' : 'See all restaurants'} <Icon name="arrow" size={16} />
              </button>
            )}
          </section>
          <aside
            className="overflow-hidden rounded-[24px] border border-[#eddfd4] bg-[#fffdf9] shadow-[0_8px_32px_#4921110c]"
            aria-label="Genie chat"
          >
            <div className="flex items-center gap-3 border-b border-[#f0dfd1] bg-[#f9e9df] p-4">
              <span className="grid size-11 shrink-0 place-items-center rounded-[14px] bg-[#bd4010] text-white">
                <Icon name="spark" size={23} />
              </span>
              <div>
                <h2 className="text-[21px] font-extrabold tracking-[-.04em]">Ask Genie</h2>
                <p className="text-sm text-[#685044]">Your personal food assistant</p>
              </div>
              <span className="ml-auto rounded-full bg-[#fffaf4] px-2.5 py-1 text-xs font-extrabold text-[#85310e]">
                GENIE CHAT
              </span>
            </div>
            <div className="p-4">
              <div ref={chatLog} role="log" className="max-h-[320px] space-y-3 overflow-y-auto">
                <div className="rounded-2xl rounded-tl-sm bg-[#f5efe8] p-3.5 text-sm leading-relaxed">
                  <strong className="block text-base">What are you craving?</strong> Tell me your
                  taste, budget, or dietary needs. I’ll find something that fits.
                </div>
                {messages.map((m, i) => (
                  <div
                    key={i}
                    className={`rounded-2xl p-3 text-sm leading-relaxed ${m.user ? 'ml-6 bg-[#f9e4d7]' : 'mr-4 bg-[#f5efe8]'}`}
                  >
                    {m.text}
                    {m.trace?.length ? (
                      <details className="mt-2 text-[#6c4937]">
                        <summary className="min-h-11 cursor-pointer font-bold">
                          Tool calls · {m.trace.length}
                        </summary>
                        {m.trace.join(' → ')}
                      </details>
                    ) : null}
                  </div>
                ))}
                {busy && (
                  <p className="text-sm text-[#66574d]">
                    {liveTrace.length ? liveTrace.join(' → ') : 'Genie is working…'}
                  </p>
                )}
              </div>
              <p className="mb-2 mt-4 text-xs font-extrabold uppercase tracking-[.15em] text-[#69584c]">
                Try asking
              </p>
              <div className="flex flex-wrap gap-2">
                {prompts.map((t) => (
                  <button
                    key={t}
                    disabled={busy}
                    onClick={() => void send(t)}
                    className="min-h-11 rounded-full border border-[#ebd9cb] bg-[#fff8f2] px-3 text-sm font-bold text-[#82300f] hover:bg-[#f8e5d7]"
                  >
                    {t}
                  </button>
                ))}
              </div>
              <form
                onSubmit={(e) => {
                  e.preventDefault()
                  void send(input)
                }}
                className="mt-4 flex items-center gap-2 rounded-2xl border border-[#e5d7ca] p-1.5"
              >
                <input
                  ref={chat}
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  aria-label="Message Genie"
                  placeholder="Tell Genie what you’re craving…"
                  className="min-h-11 min-w-0 flex-1 rounded-xl px-2 text-sm"
                />
                {voiceReady && (
                  <button
                    type="button"
                    onClick={toggleListening}
                    aria-label={listening ? 'Stop dictation' : 'Speak your order'}
                    aria-pressed={listening}
                    className={`grid size-11 shrink-0 place-items-center rounded-xl border text-sm font-bold ${
                      listening
                        ? 'animate-pulse border-[#bc3d0d] bg-[#fdeee7] text-[#bc3d0d]'
                        : 'border-[#e5d7ca] text-[#69584c]'
                    }`}
                  >
                    {listening ? '■' : '🎤'}
                  </button>
                )}
                <button
                  disabled={busy || !input.trim()}
                  aria-label="Send message"
                  className="grid size-11 shrink-0 place-items-center rounded-xl bg-[#bc3d0d] text-white disabled:bg-[#a44321]"
                >
                  <Icon name="send" size={18} />
                </button>
              </form>
              {voiceReady && (
                <p className="mt-2 flex items-center gap-3 text-xs text-[#69584c]">
                  <label className="flex cursor-pointer items-center gap-1.5">
                    <input
                      type="checkbox"
                      checked={speakReplies}
                      onChange={(e) => {
                        setSpeakReplies(e.target.checked)
                        if (!e.target.checked) stopSpeaking()
                      }}
                      className="accent-[#bc3d0d]"
                    />
                    Read replies aloud
                  </label>
                  {listening && <span className="font-bold text-[#bc3d0d]">Listening…</span>}
                  {voiceError && <span className="text-[#91300c]">{voiceError}</span>}
                </p>
              )}
              <p className="mt-3 flex items-center gap-2 text-sm text-[#69584c]">
                <Icon name="shield" size={17} /> Genie won’t order without confirmation.
                {engine ? (
                  <span className="ml-auto rounded-full bg-[#f3eae1] px-2 py-0.5 text-xs font-bold">
                    {engine === 'llm' ? 'LLM agent' : 'Rule-based fallback'}
                  </span>
                ) : null}
              </p>
            </div>
            <section className="border-t border-[#eddfd4] bg-[#fff8f2] p-4" aria-label="Live cart">
              <div className="flex items-center justify-between gap-3">
                <h3 className="flex items-center gap-2 font-extrabold">
                  <Icon name="bag" size={17} /> Live cart
                </h3>
                <button
                  onClick={() => open('cart')}
                  className="min-h-11 rounded-lg px-2 text-sm font-bold text-[#8d2b0a]"
                >
                  {confirmation ? 'Review order' : 'View cart'}
                </button>
              </div>
              {items.length ? (
                <>
                  <ul className="space-y-1 text-sm">
                    {items.map((item) => (
                      <li key={item.dish_id}>
                        {item.quantity} × {item.name}
                      </li>
                    ))}
                  </ul>
                  <p className="mt-2 text-sm font-extrabold">Total · ₹{total}</p>
                </>
              ) : (
                <p className="text-sm text-[#66574d]">Your cart is empty.</p>
              )}
            </section>
          </aside>
        </div>
        <footer className="mt-8 flex flex-wrap items-center justify-between gap-2 border-t border-[#eee3da] py-4 text-sm text-[#66574d]">
          <span>Twiggy Genie · Food delivery simulator</span>
          <span className="flex flex-wrap items-center gap-3">
            <button onClick={() => open('prefs')} className="min-h-11 font-bold text-[#91300c]">
              Remembered preferences
            </button>
            <button onClick={() => open('orders')} className="min-h-11 font-bold text-[#91300c]">
              Track an order
            </button>
          </span>
        </footer>
      </div>
      <dialog
        ref={dialog}
        onClose={() => setPanel(null)}
        aria-labelledby="panel-title"
        className="m-auto max-h-[85vh] w-[min(92vw,520px)] rounded-3xl bg-[#fffaf5] p-5 text-[#211913] shadow-2xl backdrop:bg-[#20140d]/60"
      >
        <div className="mb-4 flex items-center justify-between gap-2">
          <h2 id="panel-title" className="text-2xl font-extrabold">
            {panel === 'menu'
              ? menu?.name
              : panel === 'cart'
                ? 'Your cart'
                : panel === 'orders'
                  ? 'Track your orders'
                  : panel === 'prefs'
                    ? 'Remembered preferences'
                    : profile
                      ? 'Your profile'
                      : authMode === 'login'
                        ? 'Sign in'
                        : 'Create an account'}
          </h2>
          <button
            className="grid size-11 place-items-center rounded-lg border border-[#ebddd1]"
            aria-label="Close dialog"
            onClick={() => setPanel(null)}
          >
            <Icon name="close" />
          </button>
        </div>
        {notice && (
          <p role="status" className="mb-3 rounded-xl bg-[#fae8db] p-3 text-sm">
            {notice}
          </p>
        )}
        {panel === 'menu' &&
          menu?.dishes.map((d) => (
            <div
              key={d.dish_id}
              className="flex items-center justify-between gap-3 border-t border-[#eee3da] py-3"
            >
              <div>
                <strong>{d.name}</strong>
                <p className="text-sm text-[#66574d]">
                  ₹{d.price} · {d.eta} min · {d.veg_type}
                  {d.allergens.length ? ` · Contains ${d.allergens.join(', ')}` : ''}
                </p>
              </div>
              <button
                disabled={!menu.open || busy}
                className={primary}
                onClick={() =>
                  profile
                    ? void mutate('add_to_cart', { dish_id: d.dish_id, quantity: 1 }).then(() => {})
                    : open('profile')
                }
              >
                Add
              </button>
            </div>
          ))}
        {panel === 'cart' && (
          <div className="space-y-3">
            {!items.length && <p>Your cart is empty. Browse a menu or ask Genie for ideas.</p>}
            {items.map((d) => (
              <div
                key={d.dish_id}
                className="flex items-center justify-between gap-3 border-b border-[#eee3da] pb-2"
              >
                <div>
                  <strong>{d.name}</strong>
                  <p className="text-sm">
                    ₹{d.price} × {d.quantity}
                  </p>
                </div>
                <div className="flex gap-2">
                  <button
                    className="size-11 rounded-lg border border-[#e5d7ca]"
                    aria-label={`Remove one ${d.name}`}
                    disabled={busy}
                    onClick={() => void mutate('add_to_cart', { dish_id: d.dish_id, quantity: -1 })}
                  >
                    −
                  </button>
                  <button
                    className="size-11 rounded-lg border border-[#e5d7ca]"
                    aria-label={`Add one ${d.name}`}
                    disabled={busy}
                    onClick={() => void mutate('add_to_cart', { dish_id: d.dish_id, quantity: 1 })}
                  >
                    +
                  </button>
                </div>
              </div>
            ))}
            {!!items.length && (
              <>
                <div className="grid gap-1 border-t border-[#eee3da] pt-2 text-sm">
                  <p className="flex justify-between">
                    <span>Subtotal</span>
                    <span>₹{charges.subtotal ?? total}</span>
                  </p>
                  <p className="flex justify-between">
                    <span>Delivery fee</span>
                    <span>₹{charges.delivery_fee ?? 0}</span>
                  </p>
                  <p className="flex justify-between">
                    <span>Taxes</span>
                    <span>₹{charges.taxes ?? 0}</span>
                  </p>
                  <p className="flex justify-between font-extrabold">
                    <span>Total payable</span>
                    <span>₹{charges.grand_total ?? total}</span>
                  </p>
                  <p className="text-xs text-[#66574d]">
                    Diet and allergen checks are applied to every line. Budget limits are judged on
                    the ₹{charges.subtotal ?? total} food subtotal.
                  </p>
                </div>
                {confirmation ? (
                  <>
                    <p>
                      {extra
                        ? 'This order exceeds ₹2,000. Confirm the higher total to place it.'
                        : 'Review your total before placing this simulated order.'}
                    </p>
                    <button
                      disabled={busy}
                      className={primary}
                      onClick={() =>
                        void mutate('place_order', {
                          confirmation_id: confirmation,
                          extra_confirmed: extra,
                        })
                      }
                    >
                      {extra ? 'Confirm high-value order' : 'Confirm and place order'}
                    </button>
                  </>
                ) : (
                  <button
                    disabled={busy}
                    className={primary}
                    onClick={() => void mutate('preview_order')}
                  >
                    Preview order
                  </button>
                )}
              </>
            )}
          </div>
        )}
        {panel === 'orders' && (
          <div className="space-y-3">
            <p className="text-sm text-[#66574d]">
              {live === 'live'
                ? 'Live updates are streaming.'
                : live === 'polling'
                  ? 'Live stream unavailable — falling back to polling.'
                  : live === 'connecting'
                    ? 'Connecting to live updates…'
                    : 'Sign in to track orders.'}
            </p>
            {!orders.length && <p>No orders yet.</p>}
            {orders.map((o) => (
              <div key={o.order_id} className="border-t border-[#eee3da] pt-3">
                <p className="font-bold">{o.status.replaceAll('_', ' ')}</p>
                <p className="break-all text-sm">
                  Order {o.order_id}
                  {o.total != null ? ` · ₹${o.total}` : ''}
                </p>
                {['PLACED', 'ACCEPTED', 'PREPARING'].includes(o.status) && (
                  <button
                    disabled={busy}
                    className={primary}
                    onClick={() => void mutate('cancel_order', { order_id: o.order_id })}
                  >
                    Cancel order
                  </button>
                )}
              </div>
            ))}
          </div>
        )}
        {panel === 'prefs' &&
          (profile ? (
            <form
              key={prefs ? JSON.stringify(prefs) : 'empty'}
              className="grid gap-3"
              onSubmit={submitPreferences}
            >
              <p className="text-sm text-[#66574d]">
                Genie applies these to future chats when you do not say otherwise. Your diet and
                allergens live on your profile and always take priority.
              </p>
              <label className="grid gap-1 text-sm font-bold">
                Favourite cuisines (comma separated)
                <input
                  name="cuisines"
                  defaultValue={prefs?.cuisines.join(', ')}
                  className={field}
                />
              </label>
              <label className="grid gap-1 text-sm font-bold">
                Dishes to avoid
                <input
                  name="dislikes"
                  defaultValue={prefs?.dislikes.join(', ')}
                  className={field}
                />
              </label>
              <label className="grid gap-1 text-sm font-bold">
                Usual orders
                <input
                  name="favourite_dishes"
                  defaultValue={prefs?.favourite_dishes.join(', ')}
                  className={field}
                />
              </label>
              <div className="grid grid-cols-2 gap-2">
                <label className="grid gap-1 text-sm font-bold">
                  Min spice
                  <select name="min_spice" defaultValue={prefs?.min_spice ?? ''} className={field}>
                    <option value="">Any</option>
                    {spiceLabels.map((label, i) => (
                      <option key={label} value={i}>
                        {label}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="grid gap-1 text-sm font-bold">
                  Max spice
                  <select name="max_spice" defaultValue={prefs?.max_spice ?? ''} className={field}>
                    <option value="">Any</option>
                    {spiceLabels.map((label, i) => (
                      <option key={label} value={i}>
                        {label}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
              <label className="grid gap-1 text-sm font-bold">
                Budget per dish (₹)
                <input
                  name="budget_per_dish"
                  type="number"
                  min="1"
                  max="50000"
                  defaultValue={prefs?.budget_per_dish ?? ''}
                  className={field}
                />
              </label>
              <label className="grid gap-1 text-sm font-bold">
                Notes
                <textarea
                  name="notes"
                  maxLength={300}
                  defaultValue={prefs?.notes ?? ''}
                  className={`${field} min-h-20 py-2`}
                />
              </label>
              <button disabled={busy} className={primary}>
                Save preferences
              </button>
              <button
                type="button"
                disabled={busy}
                className="min-h-11 font-bold text-[#91300c]"
                onClick={() => void mutate('forget_preferences')}
              >
                Delete everything Genie remembers
              </button>
            </form>
          ) : (
            <p>Sign in to let Genie remember your preferences.</p>
          ))}
        {panel === 'profile' && (
          <form key={profile?.email ?? authMode} className="grid gap-3" onSubmit={submitProfile}>
            {!profile && (
              <>
                <label className="grid gap-1 text-sm font-bold">
                  Email
                  <input
                    className={field}
                    name="email"
                    type="email"
                    required
                    autoComplete="email"
                  />
                </label>
                <label className="grid gap-1 text-sm font-bold">
                  Password
                  <input
                    className={field}
                    name="password"
                    type="password"
                    required
                    minLength={8}
                    autoComplete={authMode === 'login' ? 'current-password' : 'new-password'}
                  />
                </label>
              </>
            )}
            {(profile || authMode === 'signup') && (
              <>
                <label className="grid gap-1 text-sm font-bold">
                  City
                  <select name="city" defaultValue={profile?.city ?? city} className={field}>
                    {cities.map((c) => (
                      <option key={c}>{c}</option>
                    ))}
                  </select>
                </label>
                <label className="grid gap-1 text-sm font-bold">
                  Address
                  <input
                    name="address"
                    maxLength={300}
                    defaultValue={profile?.address}
                    className={field}
                  />
                </label>
                <label className="grid gap-1 text-sm font-bold">
                  Diet
                  <select name="diet" defaultValue={profile?.diet ?? 'nonveg'} className={field}>
                    <option value="nonveg">No diet restriction</option>
                    <option value="veg">Vegetarian</option>
                    <option value="jain">Jain</option>
                    <option value="eggetarian">Eggetarian</option>
                  </select>
                </label>
                <label className="grid gap-1 text-sm font-bold">
                  Allergens (comma separated)
                  <input
                    name="allergens"
                    defaultValue={profile?.allergens.join(', ')}
                    className={field}
                  />
                </label>
                <label className="grid gap-1 text-sm font-bold">
                  Default budget (₹)
                  <input
                    name="budget"
                    type="number"
                    min="1"
                    max="50000"
                    defaultValue={profile?.budget ?? 500}
                    className={field}
                  />
                </label>
              </>
            )}
            {(profile || authMode === 'signup') && (
              <fieldset className="grid grid-cols-2 gap-2">
                <legend className="mb-1 text-sm font-bold">Delivery coordinates (optional)</legend>
                <label className="grid gap-1 text-sm">
                  Latitude
                  <input
                    type="number"
                    step="any"
                    min="-90"
                    max="90"
                    name="latitude"
                    defaultValue={profile?.latitude}
                    className={field}
                  />
                </label>
                <label className="grid gap-1 text-sm">
                  Longitude
                  <input
                    type="number"
                    step="any"
                    min="-180"
                    max="180"
                    name="longitude"
                    defaultValue={profile?.longitude}
                    className={field}
                  />
                </label>
                <p className="col-span-2 text-sm text-[#66574d]">
                  Without coordinates, delivery estimates use the city centre.
                </p>
              </fieldset>
            )}
            <button disabled={busy} className={primary}>
              {profile ? 'Save profile' : authMode === 'login' ? 'Sign in' : 'Create account'}
            </button>
            {profile ? (
              <button
                type="button"
                className="min-h-11 font-bold"
                onClick={() => void mutate('logout')}
              >
                Sign out
              </button>
            ) : (
              <button
                type="button"
                className="min-h-11 font-bold text-[#91300c]"
                onClick={() => {
                  setNotice('')
                  setAuthMode(authMode === 'login' ? 'signup' : 'login')
                }}
              >
                {authMode === 'login'
                  ? 'New to Twiggy? Create an account'
                  : 'Already have an account? Sign in'}
              </button>
            )}
          </form>
        )}
      </dialog>
    </main>
  )
}

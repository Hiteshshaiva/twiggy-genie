import { createHash, randomBytes, randomUUID, timingSafeEqual } from 'node:crypto'
import { getPayload } from 'payload'
import config from '@/payload.config'
import type { Order, Preference, Restaurant, User } from '@/payload-types'
import { cities, commerceContext, diets } from '@/collections/Commerce'
import { charges } from './charges'
import { mealContext } from './context'
import {
  broadeningTerms,
  entryAllergens,
  eligible,
  etaFor,
  normalize,
  proteinClass,
  type Entry,
} from './matching'

export { normalize, eligible, broadeningTerms, proteinClass } from './matching'
export { charges, DELIVERY_FEE, TAX_RATE } from './charges'

export const database = () => getPayload({ config })
export class CommerceError extends Error {}
export const fail = (message: string): never => {
  throw new CommerceError(message)
}
export function cityOf(value: unknown): User['city'] {
  return (cities.find((c) => c.toLowerCase() === String(value).toLowerCase()) ??
    'Bengaluru') as User['city']
}
export function profileData(a: Record<string, unknown>) {
  if (a.city !== undefined && !cities.some((c) => c.toLowerCase() === String(a.city).toLowerCase()))
    fail('Choose a supported city.')
  if (a.diet !== undefined && !diets.includes(String(a.diet))) fail('Choose a supported diet.')
  const budget = a.budget ?? 500
  if (typeof budget !== 'number' || !Number.isFinite(budget) || budget < 1 || budget > 50000)
    return fail('Enter a budget in rupees between 1 and 50,000.')
  if (
    a.allergens !== undefined &&
    (!Array.isArray(a.allergens) ||
      a.allergens.length > 24 ||
      a.allergens.some((x) => typeof x !== 'string' || x.length > 40))
  )
    fail('Enter up to 24 allergen names.')
  const latitude = a.latitude === '' || a.latitude == null ? null : Number(a.latitude)
  const longitude = a.longitude === '' || a.longitude == null ? null : Number(a.longitude)
  if (
    (latitude === null) !== (longitude === null) ||
    (latitude !== null && (!Number.isFinite(latitude) || Math.abs(latitude) > 90)) ||
    (longitude !== null && (!Number.isFinite(longitude) || Math.abs(longitude) > 180))
  )
    fail('Enter a valid latitude and longitude together.')
  return {
    city: cityOf(a.city),
    diet: (a.diet ?? 'nonveg') as User['diet'],
    budget,
    latitude,
    longitude,
    address: typeof a.address === 'string' ? a.address.trim().slice(0, 300) : '',
    allergens: (Array.isArray(a.allergens) ? a.allergens : [])
      .map((x) => ({ name: normalize(x) }))
      .filter((x) => x.name),
  }
}
export const profileView = (u: User) => ({
  email: u.email,
  city: u.city,
  diet: u.diet,
  address: u.address,
  latitude: u.latitude,
  longitude: u.longitude,
  budget: u.budget,
  allergens: (u.allergens ?? []).map((a) => a.name),
})
export type AppUser = User & { collection: 'users' }

/* ---------------- bearer tokens (hashed at rest, revocable) ---------------- */

export const TOKEN_PREFIX = 'twg_'
const hashToken = (token: string) => createHash('sha256').update(token, 'utf8').digest('hex')
const sameHash = (a: string, b: string) => {
  const x = Buffer.from(a),
    y = Buffer.from(b)
  return x.length === y.length && timingSafeEqual(x, y)
}

/** Mint an opaque bearer token. Only its SHA-256 hash is stored. */
export async function issueToken(
  owner: User,
  label = 'api',
  ttlHours = Number(process.env.API_TOKEN_TTL_HOURS ?? 24),
) {
  const token = `${TOKEN_PREFIX}${randomBytes(32).toString('base64url')}`
  const expires = new Date(Date.now() + ttlHours * 3_600_000).toISOString()
  await (
    await database()
  ).create({
    collection: 'api-tokens',
    overrideAccess: true,
    depth: 0,
    data: { hash: hashToken(token), owner: owner.id, label, expires, revoked: false },
  })
  return { token, expires }
}

/** Revoke one token, or every token belonging to a user. */
export async function revokeToken(token?: string, owner?: User) {
  const db = await database()
  if (token) {
    const { docs } = await db.find({
      collection: 'api-tokens',
      overrideAccess: true,
      depth: 0,
      limit: 1,
      where: { hash: { equals: hashToken(token) } },
    })
    if (!docs[0]) return false
    await db.update({
      collection: 'api-tokens',
      overrideAccess: true,
      id: docs[0].id,
      data: { revoked: true },
    })
    return true
  }
  if (owner) {
    const { docs } = await db.update({
      collection: 'api-tokens',
      overrideAccess: true,
      where: { owner: { equals: owner.id } },
      data: { revoked: true },
    })
    return docs.length > 0
  }
  return false
}

async function userFromApiToken(token: string): Promise<AppUser | null> {
  const db = await database()
  const { docs } = await db.find({
    collection: 'api-tokens',
    overrideAccess: true,
    depth: 0,
    limit: 1,
    where: { hash: { equals: hashToken(token) } },
  })
  const record = docs[0]
  if (!record || !sameHash(record.hash, hashToken(token))) return null
  if (record.revoked || !record.expires || Date.parse(record.expires) <= Date.now()) return null
  const ownerId = typeof record.owner === 'object' && record.owner ? record.owner.id : record.owner
  const user = await db
    .findByID({
      collection: 'users',
      overrideAccess: true,
      depth: 0,
      id: ownerId as string | number,
    })
    .catch(() => null)
  if (!user) return null
  // Best-effort activity stamp; a failure here must never block a request.
  void db
    .update({
      collection: 'api-tokens',
      overrideAccess: true,
      id: record.id,
      data: { lastUsed: new Date().toISOString() },
    })
    .catch(() => {})
  return { ...user, collection: 'users' } as AppUser
}

/**
 * Resolve a bearer token. Opaque API tokens (twg_...) are looked up by hash;
 * anything else is treated as a Payload JWT, which is what the browser session
 * cookie holds.
 */
export async function authenticate(token?: string | null): Promise<AppUser | null> {
  if (!token) return null
  if (token.startsWith(TOKEN_PREFIX)) return userFromApiToken(token).catch(() => null)
  const { user } = await (
    await database()
  ).auth({ headers: new Headers({ Authorization: `JWT ${token}` }) })
  return user?.collection === 'users' ? user : null
}
export async function login(email: string, password: string) {
  const result = await (
    await database()
  ).login({ collection: 'users', data: { email, password }, overrideAccess: false })
  return result.token ?? fail('Sign-in failed.')
}

export function eta(r: Restaurant, d: Entry, u?: AppUser | null) {
  return etaFor(r, d.prep, u)
}
const dish = (r: Restaurant, d: Entry, u?: AppUser | null) => ({
  dish_id: d.code,
  restaurant_id: r.code,
  name: d.name,
  price: d.price,
  eta: eta(r, d, u),
  veg_type: d.vegType,
  jain: !!d.jain,
  spice: d.spice,
  allergens: entryAllergens(d),
  rating: d.rating,
})
type Dish = ReturnType<typeof dish>
type Selection = {
  dish_id: string
  quantity: number
  avoid?: string[]
  diet?: string
  max_total?: number
  max_eta_minutes?: number
}
type Line = Dish & { quantity: number }
async function catalogue(city: User['city']) {
  return (
    await (
      await database()
    ).find({
      collection: 'restaurants',
      overrideAccess: false,
      depth: 0,
      where: { city: { equals: city } },
      limit: 50,
    })
  ).docs
}
const num = (value: unknown, fallback: number) =>
  typeof value === 'number' && Number.isFinite(value) ? value : fallback
const id = (value: unknown, pattern: RegExp) =>
  typeof value === 'string' && pattern.test(value) ? value : fail('Invalid identifier.')

/* ------------------------------------------------------------------ *
 * Preference memory (G2)
 * ------------------------------------------------------------------ */

export type StoredPreferences = {
  cuisines: string[]
  dislikes: string[]
  favourite_dishes: string[]
  min_spice?: number | null
  max_spice?: number | null
  budget_per_dish?: number | null
  notes?: string | null
}
const emptyPreferences = (): StoredPreferences => ({
  cuisines: [],
  dislikes: [],
  favourite_dishes: [],
  min_spice: null,
  max_spice: null,
  budget_per_dish: null,
  notes: null,
})

const preferenceView = (p?: Preference | null): StoredPreferences =>
  p
    ? {
        cuisines: (p.cuisines ?? []).map((x) => x.value),
        dislikes: (p.dislikes ?? []).map((x) => x.value),
        favourite_dishes: (p.favouriteDishes ?? []).map((x) => x.value),
        min_spice: p.minSpice ?? null,
        max_spice: p.maxSpice ?? null,
        budget_per_dish: p.budgetPerDish ?? null,
        notes: p.notes ?? null,
      }
    : emptyPreferences()

const strings = (value: unknown, limit = 12): string[] | undefined => {
  if (value === undefined) return undefined
  if (
    !Array.isArray(value) ||
    value.length > limit ||
    value.some((x) => typeof x !== 'string' || x.length > 60)
  )
    return fail(`Enter up to ${limit} short text values.`)
  return [...new Set((value as string[]).map((x) => x.trim().toLowerCase()).filter(Boolean))]
}
const spice = (value: unknown): number | null | undefined => {
  if (value === undefined) return undefined
  if (value === null) return null
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 0 || value > 5)
    return fail('Spice levels run from 0 to 5.')
  return value
}

async function loadPreferences(
  u: AppUser,
): Promise<{ doc: Preference | null; view: StoredPreferences }> {
  const db = await database()
  const doc =
    (
      await db.find({
        collection: 'preferences',
        user: u,
        overrideAccess: false,
        depth: 0,
        limit: 1,
      })
    ).docs[0] ?? null
  return { doc, view: preferenceView(doc) }
}

async function savePreferences(u: AppUser, a: Record<string, unknown>) {
  const db = await database(),
    options = {
      user: u,
      overrideAccess: false as const,
      depth: 0 as const,
      context: { commerce: commerceContext },
    }
  const { doc } = await loadPreferences(u)
  const cuisines = strings(a.cuisines),
    dislikes = strings(a.dislikes),
    favourites = strings(a.favourite_dishes)
  const minSpice = spice(a.min_spice),
    maxSpice = spice(a.max_spice)
  if (
    a.budget_per_dish !== undefined &&
    a.budget_per_dish !== null &&
    (typeof a.budget_per_dish !== 'number' ||
      !Number.isFinite(a.budget_per_dish) ||
      a.budget_per_dish < 1 ||
      a.budget_per_dish > 50000)
  )
    fail('Enter a per-dish budget between 1 and 50,000.')
  if (
    a.notes !== undefined &&
    a.notes !== null &&
    (typeof a.notes !== 'string' || a.notes.length > 300)
  )
    fail('Notes must be shorter than 300 characters.')
  const data = {
    owner: u.id,
    ...(cuisines !== undefined ? { cuisines: cuisines.map((value) => ({ value })) } : {}),
    ...(dislikes !== undefined ? { dislikes: dislikes.map((value) => ({ value })) } : {}),
    ...(favourites !== undefined
      ? { favouriteDishes: favourites.map((value) => ({ value })) }
      : {}),
    ...(minSpice !== undefined ? { minSpice } : {}),
    ...(maxSpice !== undefined ? { maxSpice } : {}),
    ...(a.budget_per_dish !== undefined
      ? { budgetPerDish: a.budget_per_dish as number | null }
      : {}),
    ...(a.notes !== undefined ? { notes: a.notes as string | null } : {}),
  }
  const saved = doc
    ? await db.update({ collection: 'preferences', ...options, id: doc.id, data })
    : await db.create({ collection: 'preferences', ...options, data })
  return preferenceView(saved)
}

/** Recent order history, used for "your usual" style suggestions. */
async function orderHistory(u: AppUser) {
  const db = await database()
  const orders = (
    await db.find({
      collection: 'orders',
      user: u,
      overrideAccess: false,
      depth: 0,
      limit: 20,
      sort: '-createdAt',
    })
  ).docs
  const counts = new Map<
    string,
    { dish_id: string; name: string; restaurant_id: string; times: number }
  >()
  for (const order of orders) {
    for (const line of (Array.isArray(order.items) ? order.items : []) as Line[]) {
      if (!line?.dish_id) continue
      const seen = counts.get(line.dish_id) ?? {
        dish_id: line.dish_id,
        name: line.name,
        restaurant_id: line.restaurant_id,
        times: 0,
      }
      seen.times += 1
      counts.set(line.dish_id, seen)
    }
  }
  const usual = [...counts.values()].sort((a, b) => b.times - a.times).slice(0, 5)
  return { orders_placed: orders.length, usual }
}

/**
 * Stored preferences are soft defaults only: they fill in filters the current
 * request left unset and are ignored the moment the user states something
 * explicitly. Diet and allergens stay on the profile and remain hard checks.
 */
function withPreferences(
  a: Record<string, unknown>,
  prefs?: StoredPreferences | null,
): Record<string, unknown> {
  if (!prefs) return a
  const applied: string[] = []
  const next = { ...a }
  if (next.cuisine === undefined && next.query === undefined && prefs.cuisines.length === 1) {
    next.cuisine = prefs.cuisines[0]
    applied.push('cuisine')
  }
  if (next.min_spice === undefined && prefs.min_spice != null) {
    next.min_spice = prefs.min_spice
    applied.push('min_spice')
  }
  if (next.max_spice === undefined && prefs.max_spice != null) {
    next.max_spice = prefs.max_spice
    applied.push('max_spice')
  }
  if (next.max_price === undefined && prefs.budget_per_dish != null) {
    next.max_price = prefs.budget_per_dish
    applied.push('max_price')
  }
  if (applied.length) next.__applied_preferences = applied
  return next
}

/* ------------------------------------------------------------------ *
 * Search
 * ------------------------------------------------------------------ */

type SearchOptions = {
  browse?: boolean
  prefs?: StoredPreferences | null
  term?: string
  vegClass?: 'veg' | 'egg' | 'nonveg'
  /**
   * Which text the query is matched against. Tried narrowest first, so a query
   * like "biryani" is satisfied by an actual biryani dish before a restaurant
   * merely called "Biryani Express" that serves something else entirely.
   */
  scope?: 'dish' | 'cuisine' | 'restaurant' | 'any'
}

export async function search(
  a: Record<string, unknown>,
  u?: AppUser | null,
  browse = false,
  prefs?: StoredPreferences | null,
) {
  return searchOnce(withPreferences(a, prefs), u, { browse })
}

/** Does this dish satisfy the query, under the requested matching scope? */
function matchesQuery(
  r: Pick<Restaurant, 'name' | 'cuisine'>,
  dishName: string,
  q: string,
  scope: SearchOptions['scope'] = 'dish',
): boolean {
  const haystack =
    scope === 'dish'
      ? dishName
      : scope === 'cuisine'
        ? r.cuisine
        : scope === 'restaurant'
          ? r.name
          : `${r.name} ${r.cuisine} ${dishName}`
  return haystack.toLowerCase().includes(q)
}

async function searchOnce(
  a: Record<string, unknown>,
  u: AppUser | null | undefined,
  options: SearchOptions = {},
) {
  const city = u?.city ?? cityOf(a.city)
  const avoid = [
    ...(u?.allergens ?? []).map((x) => normalize(x.name)),
    ...(Array.isArray(a.exclude_allergens)
      ? a.exclude_allergens.filter((x) => typeof x === 'string').map(normalize)
      : []),
  ]
  const q = String(options.term ?? a.query ?? '')
    .trim()
    .toLowerCase()
    .slice(0, 150)
  const cuisine = String(a.cuisine ?? '').toLowerCase()
  const dislikes = (options.prefs?.dislikes ?? []).filter(Boolean)
  const restaurants = (await catalogue(city))
    .flatMap((r) => {
      if (
        (!options.browse && !r.open) ||
        !r.cuisine.toLowerCase().includes(cuisine) ||
        r.rating < num(a.min_rating, 0)
      )
        return []
      const dishes = r.menu
        .filter(
          (d) =>
            eligible(d, u?.diet, avoid) &&
            eligible(d, a.veg_only ? 'veg' : (a.diet as string | undefined), avoid),
        )
        .filter((d) => !options.vegClass || d.vegType === options.vegClass)
        .map((d) => dish(r, d, u))
        .filter(
          (d) =>
            (!q || matchesQuery(r, d.name, q, options.scope)) &&
            d.price <= num(a.max_price, Infinity) &&
            d.eta <= num(a.max_eta_minutes, Infinity) &&
            d.spice >= num(a.min_spice, 0) &&
            d.spice <= num(a.max_spice, 5),
        )
        .filter((d) => !dislikes.some((word) => d.name.toLowerCase().includes(word)))
      return dishes.length
        ? [
            {
              restaurant_id: r.code,
              name: r.name,
              cuisine: r.cuisine,
              rating: r.rating,
              eta: Math.min(...dishes.map((d) => d.eta)),
              open: !!r.open,
              from: Math.min(...dishes.map((d) => d.price)),
              dishes,
            },
          ]
        : []
    })
    .sort((a, b) => Number(b.open) - Number(a.open) || b.rating - a.rating)
  return { restaurants }
}

export type SearchResult = Awaited<ReturnType<typeof searchOnce>> & {
  broadened: boolean
  requested_term?: string
  matched_term?: string
  terms_tried?: string[]
  applied_preferences?: string[]
  note?: string
}

/**
 * Exact-first dish search with keyword broadening (task 2).
 *
 * Every attempt runs through the same eligibility pipeline, so diet, allergens,
 * city, budget, spice, ETA and closed-restaurant rules hold for broadened
 * matches exactly as they do for exact ones. Broadening also pins the protein
 * class of the requested phrase, so "chicken biryani" can fall back to another
 * meat biryani but never to a vegetarian one.
 */
export async function searchWithFallback(
  a: Record<string, unknown>,
  u?: AppUser | null,
  prefs?: StoredPreferences | null,
): Promise<SearchResult> {
  const prepared = withPreferences(a, prefs)
  const applied_preferences = prepared.__applied_preferences as string[] | undefined
  delete prepared.__applied_preferences
  const requested = String(prepared.query ?? '').trim()
  // Dish names first, then restaurant and cuisine text.
  const base = await searchOnce(prepared, u, { prefs, scope: 'dish' })
  if (base.restaurants.length || !requested)
    return { ...base, broadened: false, ...(applied_preferences ? { applied_preferences } : {}) }
  // A cuisine match is still what the user asked for ("chinese", "desserts").
  const byCuisine = await searchOnce(prepared, u, { prefs, scope: 'cuisine' })
  if (byCuisine.restaurants.length)
    return {
      ...byCuisine,
      broadened: false,
      ...(applied_preferences ? { applied_preferences } : {}),
    }
  // A restaurant-name match is not: nothing on the menu is called this, so say so.
  const byRestaurant = await searchOnce(prepared, u, { prefs, scope: 'restaurant' })
  if (byRestaurant.restaurants.length)
    return {
      ...byRestaurant,
      broadened: true,
      requested_term: requested,
      matched_term: requested,
      ...(applied_preferences ? { applied_preferences } : {}),
      note: `Nothing on the menus here is called "${requested}" within your constraints. These places match that name, so here is what they do have.`,
    }

  const vegClass = proteinClass(requested)
  const terms = broadeningTerms(requested)
  const tried = [terms[0]]
  for (const term of terms.slice(1)) {
    tried.push(term)
    const byDish = await searchOnce(prepared, u, { prefs, term, vegClass, scope: 'dish' })
    const attempt = byDish.restaurants.length
      ? byDish
      : await searchOnce(prepared, u, { prefs, term, vegClass, scope: 'any' })
    if (attempt.restaurants.length) {
      return {
        ...attempt,
        broadened: true,
        requested_term: requested,
        matched_term: term,
        terms_tried: tried,
        ...(applied_preferences ? { applied_preferences } : {}),
        note: `No exact match for "${requested}" here. These are the closest "${term}" options${vegClass ? ` in the same ${vegClass === 'nonveg' ? 'non-vegetarian' : vegClass} category` : ''}, within every constraint you gave.`,
      }
    }
  }
  return {
    ...base,
    broadened: false,
    requested_term: requested,
    terms_tried: tried,
    ...(applied_preferences ? { applied_preferences } : {}),
  }
}

/* ------------------------------------------------------------------ *
 * Orders and tools
 * ------------------------------------------------------------------ */

const internal = (user: AppUser) => ({
  user,
  overrideAccess: false as const,
  depth: 0,
  context: { commerce: commerceContext },
})
export const ORDER_STATUSES = [
  'PLACED',
  'ACCEPTED',
  'PREPARING',
  'OUT_FOR_DELIVERY',
  'DELIVERED',
] as const
export const orderStatus = (o: Order) =>
  o.cancelled
    ? 'CANCELLED'
    : ORDER_STATUSES[
        Math.max(0, Math.min(4, Math.floor((Date.now() - Date.parse(o.createdAt)) / 30000)))
      ]
const orderView = (o: Order) => ({
  order_id: String(o.id),
  status: orderStatus(o),
  items: o.items,
  total: o.total,
  ...charges(o.total),
})
export const orderEvent = (o: Order) => ({
  order_id: String(o.id),
  status: orderStatus(o),
  total: o.total,
  updated_at: new Date().toISOString(),
})
const stored = (v: unknown) => (Array.isArray(v) ? (v as Selection[]) : [])
const sum = (items: Line[]) => items.reduce((n, d) => n + d.price * d.quantity, 0)

export async function listOrders(u: AppUser) {
  const db = await database()
  return (
    await db.find({
      collection: 'orders',
      user: u,
      overrideAccess: false,
      depth: 0,
      limit: 25,
      sort: '-createdAt',
    })
  ).docs
}

export async function tool(name: string, a: Record<string, unknown>, u: AppUser) {
  if (name === 'search_restaurants') {
    const { view } = await loadPreferences(u)
    return searchWithFallback(a, u, a.ignore_saved_preferences === true ? null : view)
  }
  if (name === 'get_preferences') {
    const { view } = await loadPreferences(u)
    return { preferences: view, profile: profileView(u), history: await orderHistory(u) }
  }
  if (name === 'get_suggestions') return mealContext(u.city)
  if (name === 'update_preferences') return { preferences: await savePreferences(u, a) }
  if (name === 'forget_preferences') {
    const { doc } = await loadPreferences(u)
    if (doc)
      await (await database()).delete({ collection: 'preferences', ...internal(u), id: doc.id })
    return { preferences: emptyPreferences(), forgotten: Boolean(doc) }
  }
  const db = await database(),
    options = internal(u)
  if (name === 'track_order' || name === 'cancel_order') {
    const order_id = id(a.order_id, /^[\w-]{1,80}$/)
    const o = (
      await db.find({
        collection: 'orders',
        ...options,
        where: { id: { equals: order_id } },
        limit: 1,
      })
    ).docs[0]
    if (!o) return fail('Order not found.')
    if (name === 'track_order') return orderView(o)
    if (!['PLACED', 'ACCEPTED', 'PREPARING'].includes(orderStatus(o)))
      return fail('This order can no longer be cancelled.')
    return orderView(
      await db.update({ collection: 'orders', ...options, id: o.id, data: { cancelled: true } }),
    )
  }
  const rs = await catalogue(u.city)
  if (name === 'get_menu') {
    const r = rs.find((r) => r.code === id(a.restaurant_id, /^R\d{3}$/))
    if (!r) return fail('Restaurant not found in your delivery city.')
    return {
      restaurant_id: r.code,
      name: r.name,
      open: !!r.open,
      dishes: r.menu
        .filter((d) =>
          eligible(
            d,
            u.diet,
            (u.allergens ?? []).map((x) => normalize(x.name)),
          ),
        )
        .map((d) => dish(r, d, u)),
    }
  }
  const c = (await db.find({ collection: 'carts', ...options, limit: 1 })).docs[0]
  const selection = stored(c?.items)
  const validate = (list: Selection[], strict: boolean): Line[] =>
    list.flatMap((s) => {
      const r = rs.find((r) => r.menu.some((d) => d.code === s.dish_id)),
        d = r?.menu.find((d) => d.code === s.dish_id)
      if (
        !r ||
        !d ||
        !r.open ||
        !eligible(d, u.diet, [
          ...(u.allergens ?? []).map((x) => normalize(x.name)),
          ...(s.avoid ?? []),
        ]) ||
        !eligible(d, s.diet, s.avoid ?? []) ||
        (s.max_eta_minutes !== undefined && eta(r, d, u) > s.max_eta_minutes)
      ) {
        if (strict) fail('An item is unavailable or conflicts with your diet or allergens.')
        return r && d ? [{ ...dish(r, d, u), quantity: s.quantity }] : []
      }
      return [{ ...dish(r, d, u), quantity: s.quantity }]
    })
  if (name === 'view_cart') {
    const items = validate(selection, false)
    return { items, total: sum(items), ...charges(sum(items)) }
  }
  if (name === 'add_to_cart' || name === 'edit_cart') {
    const dish_id = id(a.dish_id, /^D\d{4}$/),
      quantity = a.quantity ?? 1
    if (
      typeof quantity !== 'number' ||
      !Number.isInteger(quantity) ||
      quantity === 0 ||
      Math.abs(quantity) > 50
    )
      return fail('Quantity must be a non-zero whole number up to 50.')
    const original = selection.find((x) => x.dish_id === dish_id)?.quantity ?? 0
    const replacement =
      typeof a.replace === 'string' && /^D\d{4}$/.test(a.replace) ? a.replace : dish_id
    const next = selection.filter((x) => x.dish_id !== dish_id && x.dish_id !== replacement)
    const amount = a.absolute === true ? quantity : original + quantity
    if (amount > 50) return fail('Maximum quantity per dish is 50.')
    const prior = selection.find((x) => x.dish_id === replacement)
    if (amount > 0)
      next.push({
        ...prior,
        dish_id,
        quantity: amount,
        avoid: [
          ...(prior?.avoid ?? []),
          ...(Array.isArray(a.avoid)
            ? a.avoid.filter((x) => typeof x === 'string').map(normalize)
            : []),
        ],
        diet: prior?.diet ?? (typeof a.diet === 'string' ? a.diet : undefined),
        max_total:
          typeof a.max_total === 'number'
            ? Math.min(a.max_total, prior?.max_total ?? Infinity)
            : prior?.max_total,
        max_eta_minutes:
          typeof a.max_eta_minutes === 'number' ? a.max_eta_minutes : prior?.max_eta_minutes,
      })
    const items = validate(next, quantity > 0)
    if (next.some((line) => line.max_total !== undefined && sum(items) > line.max_total))
      return fail('This would exceed your requested total.')
    if (c)
      await db.update({
        collection: 'carts',
        ...options,
        id: c.id,
        data: { items: next, confirmation: null, expires: null, signature: null },
      })
    else await db.create({ collection: 'carts', ...options, data: { owner: u.id, items: next } })
    return { items, total: sum(items), ...charges(sum(items)) }
  }
  if (!c || !selection.length) return fail('Add something to your cart first.')
  const items = validate(selection, true),
    total = sum(items)
  if (selection.some((line) => line.max_total !== undefined && total > line.max_total))
    return fail('This would exceed your requested total.')
  const signature = JSON.stringify([
    u.city,
    u.address,
    u.latitude,
    u.longitude,
    u.diet,
    u.allergens,
    items.map((d) => [d.dish_id, d.quantity, d.price, d.eta]),
  ])
  if (name === 'preview_order') {
    const confirmation_id = randomUUID()
    const expires_at = new Date(Date.now() + 5 * 60_000).toISOString()
    await db.update({
      collection: 'carts',
      ...options,
      id: c.id,
      data: { confirmation: confirmation_id, expires: expires_at, signature },
    })
    return {
      items,
      total,
      ...charges(total),
      confirmation_id,
      expires_at,
      needs_extra_confirmation: total > 2000,
    }
  }
  if (name === 'place_order') {
    if (
      typeof a.confirmation_id !== 'string' ||
      c.confirmation !== a.confirmation_id ||
      !c.expires ||
      Date.parse(c.expires) <= Date.now() ||
      c.signature !== signature
    )
      return fail('Preview your current cart for a fresh confirmation.')
    if (total > 2000 && a.extra_confirmed !== true)
      return fail('Confirm the total above ₹2,000 explicitly.')
    const o = await db.create({
      collection: 'orders',
      ...options,
      data: { owner: u.id, confirmation: a.confirmation_id, items, total },
    })
    // The unique confirmation column is the durable replay guard, even across workers.
    await db.update({
      collection: 'carts',
      ...options,
      where: { and: [{ id: { equals: c.id } }, { confirmation: { equals: a.confirmation_id } }] },
      data: { items: [], confirmation: null, expires: null, signature: null },
    })
    return orderView(o)
  }
  return fail('Unknown commerce tool.')
}

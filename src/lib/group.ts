/**
 * Group orders (bonus): a shared cart friends add to from a link.
 *
 * Security model: the token in the link is the capability. The collection
 * denies API reads, so every operation here looks the group up by token with
 * elevated access and returns only what a participant needs. Adding an item is
 * checked against the adding person's own diet and allergens; placing the order
 * copies the lines into the owner's own cart, which means the owner's profile,
 * the ₹2,000 ceiling and the preview/confirmation flow all still apply.
 */
import { randomBytes } from 'node:crypto'
import type { GroupCart, Restaurant, User } from '@/payload-types'
import { commerceContext } from '@/collections/Commerce'
import { charges } from './charges'
import {
  cityOf,
  CommerceError,
  database,
  eligible,
  eta,
  fail,
  normalize,
  tool,
  type AppUser,
} from './commerce'

const TOKEN_PATTERN = /^[A-Za-z0-9_-]{16,64}$/

export type GroupLine = {
  dish_id: string
  name: string
  restaurant_id: string
  restaurant: string
  price: number
  quantity: number
  eta: number
  veg_type: string
  allergens: string[]
  added_by: string
}

export type GroupView = {
  token: string
  title: string
  city: string
  closed: boolean
  is_owner: boolean
  owner_email: string
  participants: string[]
  items: GroupLine[]
  total: number
  subtotal: number
  delivery_fee: number
  taxes: number
  grand_total: number
}

const elevated = { overrideAccess: true as const, depth: 0 as const }

async function findByToken(token: unknown): Promise<GroupCart> {
  if (typeof token !== 'string' || !TOKEN_PATTERN.test(token)) fail('That group link is not valid.')
  const db = await database()
  const { docs } = await db.find({
    collection: 'group-carts',
    ...elevated,
    limit: 1,
    where: { token: { equals: token } },
  })
  return docs[0] ?? fail('That group order no longer exists.')
}

const ownerId = (group: GroupCart) =>
  typeof group.owner === 'object' && group.owner ? group.owner.id : group.owner

/** Resolve stored lines against the live catalogue for display and totals. */
async function describe(group: GroupCart, viewer: AppUser | null): Promise<GroupView> {
  const db = await database()
  const { docs: restaurants } = await db.find({
    collection: 'restaurants',
    ...elevated,
    limit: 50,
    where: { city: { equals: group.city } },
  })
  const owner = await db
    .findByID({ collection: 'users', ...elevated, id: ownerId(group) as string | number })
    .catch(() => null)
  const items: GroupLine[] = (group.items ?? []).flatMap((line) => {
    const restaurant = restaurants.find((r: Restaurant) =>
      r.menu.some((d) => d.code === line.dish_id),
    )
    const dish = restaurant?.menu.find((d) => d.code === line.dish_id)
    if (!restaurant || !dish) return []
    return [
      {
        dish_id: dish.code,
        name: dish.name,
        restaurant_id: restaurant.code,
        restaurant: restaurant.name,
        price: dish.price,
        quantity: line.quantity,
        eta: eta(restaurant, dish, viewer),
        veg_type: dish.vegType,
        allergens: (dish.allergens ?? '').split(',').map(normalize).filter(Boolean),
        added_by: line.addedBy,
      },
    ]
  })
  const total = items.reduce((sum, line) => sum + line.price * line.quantity, 0)
  return {
    token: group.token,
    title: group.title ?? 'Group order',
    city: group.city,
    closed: Boolean(group.closed),
    is_owner: Boolean(viewer && String(ownerId(group)) === String(viewer.id)),
    owner_email: owner?.email ?? 'the organiser',
    participants: [...new Set(items.map((line) => line.added_by))],
    items,
    total,
    ...charges(total),
  }
}

/** Start a group order owned by this user. */
export async function createGroup(user: AppUser, title?: unknown): Promise<GroupView> {
  const db = await database()
  const group = await db.create({
    collection: 'group-carts',
    ...elevated,
    context: { commerce: commerceContext },
    data: {
      owner: user.id,
      token: randomBytes(18).toString('base64url'),
      title: typeof title === 'string' && title.trim() ? title.trim().slice(0, 80) : 'Group order',
      city: user.city,
      closed: false,
      items: [],
    },
  })
  return describe(group, user)
}

export async function viewGroup(token: unknown, viewer: AppUser | null): Promise<GroupView> {
  return describe(await findByToken(token), viewer)
}

/**
 * Add or adjust a line. The dish is validated against the adding person's own
 * profile, so a shared link can never be used to slip an allergen past them.
 */
export async function addToGroup(
  token: unknown,
  user: AppUser,
  dishId: unknown,
  quantity: unknown,
): Promise<GroupView> {
  const group = await findByToken(token)
  if (group.closed) fail('This group order has already been placed.')
  if (typeof dishId !== 'string' || !/^D\d{4}$/.test(dishId))
    throw new CommerceError('Choose a dish from the menu.')
  const raw = quantity ?? 1
  if (typeof raw !== 'number' || !Number.isInteger(raw) || raw === 0 || Math.abs(raw) > 50)
    throw new CommerceError('Quantity must be a non-zero whole number up to 50.')
  const amount: number = raw
  if (group.city !== user.city)
    fail(`This group orders in ${group.city}, but your profile delivers to ${user.city}.`)

  const db = await database()
  const { docs: restaurants } = await db.find({
    collection: 'restaurants',
    ...elevated,
    limit: 50,
    where: { city: { equals: group.city } },
  })
  const restaurant = restaurants.find((r: Restaurant) => r.menu.some((d) => d.code === dishId))
  const dish = restaurant?.menu.find((d) => d.code === dishId)
  if (!restaurant || !dish) throw new CommerceError('That dish is not available in this city.')
  if (!restaurant.open) throw new CommerceError('That restaurant is closed right now.')
  if (
    !eligible(
      dish,
      user.diet,
      (user.allergens ?? []).map((a) => normalize(a.name)),
    )
  )
    fail('That dish conflicts with your own diet or allergens.')

  const lines = [...(group.items ?? [])]
  const existing = lines.findIndex((line) => line.dish_id === dishId && line.addedBy === user.email)
  if (existing >= 0) {
    const next = lines[existing].quantity + amount
    if (next <= 0) lines.splice(existing, 1)
    else if (next > 50) fail('Maximum quantity per dish is 50.')
    else lines[existing] = { ...lines[existing], quantity: next }
  } else {
    if (amount < 0) fail('You have not added that dish yet.')
    if (lines.length >= 40) fail('This group order is full.')
    lines.push({ dish_id: dishId, quantity: amount, addedBy: user.email })
  }
  const updated = await db.update({
    collection: 'group-carts',
    ...elevated,
    context: { commerce: commerceContext },
    id: group.id,
    data: { items: lines },
  })
  return describe(updated, user)
}

/**
 * Move the group's lines into the owner's cart and preview it. The owner then
 * confirms through the ordinary place_order flow, so every existing guardrail
 * applies without a second code path.
 */
export async function previewGroup(token: unknown, user: AppUser) {
  const group = await findByToken(token)
  if (String(ownerId(group)) !== String(user.id)) fail('Only the organiser can place this order.')
  if (group.closed) fail('This group order has already been placed.')
  const lines = group.items ?? []
  if (!lines.length) fail('Nobody has added anything yet.')

  // Rebuild the owner's cart from the group, then use the normal preview.
  const current = (await tool('view_cart', {}, user)) as {
    items: { dish_id: string; quantity: number }[]
  }
  for (const line of current.items)
    await tool('add_to_cart', { dish_id: line.dish_id, quantity: -line.quantity }, user)
  const merged = new Map<string, number>()
  for (const line of lines)
    merged.set(line.dish_id, (merged.get(line.dish_id) ?? 0) + line.quantity)
  for (const [dish_id, quantity] of merged)
    await tool('add_to_cart', { dish_id, quantity, absolute: true }, user)
  return tool('preview_order', {}, user)
}

/** Mark a group closed once its order has been placed. */
export async function closeGroup(token: unknown, user: AppUser) {
  const group = await findByToken(token)
  if (String(ownerId(group)) !== String(user.id)) fail('Only the organiser can close this order.')
  const db = await database()
  await db.update({
    collection: 'group-carts',
    ...elevated,
    context: { commerce: commerceContext },
    id: group.id,
    data: { closed: true },
  })
  return { closed: true }
}

export async function listGroups(
  user: AppUser,
): Promise<{ token: string; title: string; closed: boolean }[]> {
  const db = await database()
  const { docs } = await db.find({
    collection: 'group-carts',
    ...elevated,
    limit: 10,
    sort: '-createdAt',
    where: { owner: { equals: user.id } },
  })
  return docs.map((g: GroupCart) => ({
    token: g.token,
    title: g.title ?? 'Group order',
    closed: Boolean(g.closed),
  }))
}

export const groupUrl = (token: string, origin: string) =>
  `${origin.replace(/\/$/, '')}/group/${token}`
export { cityOf }

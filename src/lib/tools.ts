/**
 * Single source of truth for the MCP tool surface. Both the MCP endpoint and
 * the LLM agent are generated from this registry, so a tool can never exist in
 * one and not the other, and the schemas can never drift apart.
 */
import { z } from 'zod'

const diet = z.enum(['veg', 'nonveg', 'jain', 'eggetarian'])
const restaurantId = z.string().regex(/^R\d{3}$/)
const dishId = z.string().regex(/^D\d{4}$/)
const orderId = z.string().regex(/^[\w-]{1,80}$/)
const price = z.number().nonnegative()
const rating = z.number().min(0).max(5)
const spice = z.number().int().min(0).max(5)
const allergens = z.array(z.string().min(1).max(40)).max(24)
const shortText = z.array(z.string().min(1).max(60)).max(12)

const dish = z.object({
  dish_id: dishId,
  restaurant_id: restaurantId,
  name: z.string(),
  price,
  eta: z.number().int(),
  veg_type: z.enum(['veg', 'egg', 'nonveg']),
  jain: z.boolean(),
  spice,
  allergens: z.array(z.string()),
  rating,
})
const menu = z.object({
  restaurant_id: restaurantId,
  name: z.string(),
  open: z.boolean(),
  dishes: z.array(dish),
})
const cart = z.object({
  items: z.array(dish.extend({ quantity: z.number().int().positive() })),
  total: price,
})
const order = cart.extend({
  order_id: orderId,
  status: z.enum(['PLACED', 'ACCEPTED', 'PREPARING', 'OUT_FOR_DELIVERY', 'DELIVERED', 'CANCELLED']),
})
const preferences = z.object({
  cuisines: z.array(z.string()),
  dislikes: z.array(z.string()),
  favourite_dishes: z.array(z.string()),
  min_spice: spice.nullable().optional(),
  max_spice: spice.nullable().optional(),
  budget_per_dish: price.nullable().optional(),
  notes: z.string().nullable().optional(),
})

export const toolRegistry = {
  search_restaurants: [
    'Find open restaurants and eligible dishes in your delivery city. Prices are in INR and ETA is in minutes. If an exact dish phrase has no match the search automatically broadens to related dishes of the same vegetarian/non-vegetarian class; when that happens `broadened` is true and `note` explains it — relay that to the user rather than presenting a broadened result as an exact one. Saved preferences fill in filters the request leaves unset; pass ignore_saved_preferences to suppress them.',
    z.object({
      query: z.string().max(150).optional(),
      cuisine: z.string().max(100).optional(),
      diet: diet.optional(),
      veg_only: z.boolean().optional(),
      exclude_allergens: allergens.optional(),
      max_price: price.optional(),
      min_rating: rating.optional(),
      max_eta_minutes: z.number().positive().optional(),
      min_spice: spice.optional(),
      max_spice: spice.optional(),
      ignore_saved_preferences: z.boolean().optional(),
    }),
    z.object({
      restaurants: z.array(
        menu.extend({ cuisine: z.string(), rating, eta: z.number(), from: price }),
      ),
      broadened: z.boolean(),
      requested_term: z.string().optional(),
      matched_term: z.string().optional(),
      terms_tried: z.array(z.string()).optional(),
      applied_preferences: z.array(z.string()).optional(),
      note: z.string().optional(),
    }),
  ],
  get_menu: [
    'Get a restaurant menu filtered for the authenticated profile.',
    z.object({ restaurant_id: restaurantId }),
    menu,
  ],
  add_to_cart: [
    'Add a dish, or pass a negative quantity to remove servings. Use max_total for a user-stated cap.',
    z.object({
      dish_id: dishId,
      quantity: z.number().int().min(-50).max(50).optional(),
      max_total: price.optional(),
      avoid: allergens.optional(),
      diet: diet.optional(),
    }),
    cart,
  ],
  view_cart: ['Show the authenticated user\u2019s cart and total.', z.object({}), cart],
  preview_order: [
    'Review the cart and total with the user. A confirmation ID expires in five minutes. Ask explicitly for higher-total approval when required.',
    z.object({}),
    cart.extend({
      confirmation_id: z.uuid(),
      expires_at: z.iso.datetime(),
      needs_extra_confirmation: z.boolean(),
    }),
  ],
  place_order: [
    'Place a simulated order only after the user explicitly approves the current preview. For totals above \u20b92,000, ask again and pass extra_confirmed only after explicit higher-total approval.',
    z.object({ confirmation_id: z.uuid(), extra_confirmed: z.boolean().optional() }),
    order,
  ],
  track_order: [
    'Get the current simulated status of an order you own.',
    z.object({ order_id: orderId }),
    order,
  ],
  cancel_order: [
    'Cancel an owned order before it goes out for delivery.',
    z.object({ order_id: orderId }),
    order,
  ],
  get_preferences: [
    'Read the saved food preferences, profile and recent order history for the authenticated user. Use it to offer "your usual" and to avoid asking again for things already known.',
    z.object({}),
    z.object({
      preferences,
      profile: z.object({
        email: z.string(),
        city: z.string(),
        diet,
        address: z.string().nullable().optional(),
        latitude: z.number().nullable().optional(),
        longitude: z.number().nullable().optional(),
        budget: z.number(),
        allergens: z.array(z.string()),
      }),
      history: z.object({
        orders_placed: z.number(),
        usual: z.array(
          z.object({
            dish_id: z.string(),
            name: z.string(),
            restaurant_id: z.string(),
            times: z.number(),
          }),
        ),
      }),
    }),
  ],
  update_preferences: [
    'Save durable food preferences the user asks to be remembered. Only call this when the user says a preference should persist ("always", "remember", "from now on"); a one-off instruction for the current order must not be stored. Every field is optional and only the fields you pass are changed.',
    z.object({
      cuisines: shortText.optional(),
      dislikes: shortText.optional(),
      favourite_dishes: shortText.optional(),
      min_spice: spice.nullable().optional(),
      max_spice: spice.nullable().optional(),
      budget_per_dish: price.nullable().optional(),
      notes: z.string().max(300).nullable().optional(),
    }),
    z.object({ preferences }),
  ],
  forget_preferences: [
    'Delete every saved preference for the authenticated user. Profile diet and allergens are not affected.',
    z.object({}),
    z.object({ preferences, forgotten: z.boolean() }),
  ],
  get_suggestions: [
    'Get dish suggestions that suit the current time of day and weather in the user\u2019s city. Use it when the user has not said what they want ("I\u2019m hungry", "surprise me") to offer something apt instead of asking a bare question. Weather is best-effort and may be null; the time-of-day suggestions are always present.',
    z.object({}),
    z.object({
      local_time: z.string(),
      part_of_day: z.string(),
      weather: z
        .object({ temperature_c: z.number(), raining: z.boolean(), description: z.string() })
        .nullable(),
      suggests: z.array(z.string()),
      reason: z.string(),
    }),
  ],
} as const

export type ToolName = keyof typeof toolRegistry
export const toolNames = Object.keys(toolRegistry) as ToolName[]

/** Tools that change state and therefore need the user's own go-ahead. */
export const WRITE_TOOLS: ToolName[] = [
  'add_to_cart',
  'place_order',
  'cancel_order',
  'update_preferences',
  'forget_preferences',
]

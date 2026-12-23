/**
 * Pure matching helpers. This module deliberately imports no runtime Payload
 * code so that it can be unit-tested directly and cheaply.
 */
import type { Restaurant, User } from '@/payload-types'

export type Entry = Restaurant['menu'][number]
export type Diet = User['diet'] | string | undefined

/** Canonical allergen vocabulary used by the dataset. */
export const KNOWN_ALLERGENS = [
  'dairy',
  'egg',
  'gluten',
  'peanut',
  'shellfish',
  'soy',
  'tree_nut',
] as const

const ALLERGEN_SYNONYMS = new Map([
  ['milk', 'dairy'],
  ['groundnut', 'peanut'],
  ['nut', 'tree_nut'],
  ['nuts', 'tree_nut'],
  ['wheat', 'gluten'],
  ['shrimp', 'shellfish'],
  ['prawn', 'shellfish'],
  ['treenut', 'tree_nut'],
])

/** Normalise a user-written allergen into the dataset vocabulary. */
export function normalize(s: string): string {
  const v = s.toLowerCase().trim().replace(/[ -]+/g, '_').replace(/s$/, '')
  return ALLERGEN_SYNONYMS.get(v) ?? ALLERGEN_SYNONYMS.get(s.toLowerCase().trim()) ?? v
}

export const entryAllergens = (d: Entry): string[] =>
  (d.allergens ?? '').split(',').map(normalize).filter(Boolean)

/**
 * Server-side eligibility. An unknown allergen name is treated as a hard
 * failure rather than being ignored, so a typo can never widen the result set.
 */
export function eligible(d: Entry, diet: Diet, avoid: string[]): boolean {
  if (
    (diet === 'veg' && d.vegType !== 'veg') ||
    (diet === 'jain' && (d.vegType !== 'veg' || !d.jain)) ||
    (diet === 'eggetarian' && d.vegType === 'nonveg')
  ) {
    return false
  }
  const present = entryAllergens(d)
  return !avoid.some(
    (a) =>
      !(KNOWN_ALLERGENS as readonly string[]).includes(a) ||
      present.includes(a) ||
      (a === 'egg' && d.vegType === 'egg'),
  )
}

export const CITY_CENTRES: Record<User['city'], [number, number]> = {
  Bengaluru: [12.9716, 77.5946],
  Mumbai: [19.076, 72.8777],
  Delhi: [28.6139, 77.209],
  Hyderabad: [17.385, 78.4867],
  Chennai: [13.0827, 80.2707],
  Pune: [18.5204, 73.8567],
}

/** Delivery ETA = dish prep time + a distance-derived travel estimate. */
export function etaFor(
  restaurant: { lat: number; lng: number; city: User['city'] },
  prep: number,
  destination?: { latitude?: number | null; longitude?: number | null } | null,
): number {
  const [lat, lng] =
    destination?.latitude != null && destination.longitude != null
      ? [destination.latitude, destination.longitude]
      : CITY_CENTRES[restaurant.city]
  const rad = Math.PI / 180
  const h =
    Math.sin(((lat - restaurant.lat) * rad) / 2) ** 2 +
    Math.cos(lat * rad) *
      Math.cos(restaurant.lat * rad) *
      Math.sin(((lng - restaurant.lng) * rad) / 2) ** 2
  return prep + Math.max(3, Math.ceil(12742 * Math.asin(Math.sqrt(Math.min(h, 1))) * 2.4))
}

/* ------------------------------------------------------------------ *
 * Dish-phrase broadening
 * ------------------------------------------------------------------ */

/** Words that say which protein class the user asked for. */
const MEAT_WORDS = [
  'chicken',
  'mutton',
  'lamb',
  'goat',
  'beef',
  'pork',
  'prawn',
  'prawns',
  'shrimp',
  'fish',
  'crab',
  'seafood',
  'kebab',
  'keema',
  'rogan',
]
const EGG_WORDS = ['egg', 'eggs', 'omelette', 'omelet', 'anda']
const VEG_WORDS = [
  'veg',
  'vegetarian',
  'paneer',
  'aloo',
  'dal',
  'chole',
  'quinoa',
  'millet',
  'sprouts',
  'gobi',
  'mushroom',
  'tofu',
]

const STOPWORDS = new Set([
  'a',
  'an',
  'the',
  'and',
  'or',
  'for',
  'with',
  'without',
  'some',
  'something',
  'me',
  'my',
  'i',
  'please',
  'want',
  'order',
  'get',
  'need',
  'from',
  'in',
  'at',
  'to',
  'of',
  'under',
  'below',
  'about',
  'around',
  'any',
  'one',
  'two',
  'three',
  'four',
  'five',
  'ten',
  'office',
  'today',
  'tonight',
  'now',
  'quick',
  'quickly',
  'fast',
  'cheap',
  'best',
  'good',
  'nice',
  'spicy',
  'mild',
  'hot',
  'is',
  'it',
  'that',
  'this',
  'whatever',
  'they',
  'recommend',
  'mins',
  'minutes',
  'min',
  'rs',
  'budget',
  'less',
  'than',
  'up',
  'but',
  'no',
  'not',
  'free',
  'allergic',
  'allergy',
])

/**
 * The protein class a phrase asks for, or undefined when it does not say.
 * Used so that broadening never silently swaps meat for vegetarian food.
 */
export function proteinClass(phrase: string): 'veg' | 'egg' | 'nonveg' | undefined {
  const words = phrase
    .toLowerCase()
    .split(/[^a-z]+/)
    .filter(Boolean)
  if (words.some((w) => MEAT_WORDS.includes(w))) return 'nonveg'
  if (words.some((w) => EGG_WORDS.includes(w))) return 'egg'
  if (words.some((w) => VEG_WORDS.includes(w))) return 'veg'
  return undefined
}

/**
 * Ordered search terms for a requested dish phrase: the exact phrase first,
 * then progressively broader single keywords. "chicken biryani" yields
 * ["chicken biryani", "biryani", "chicken"] so that a city with biryani but no
 * chicken biryani still produces a (clearly flagged) suggestion.
 */
export function broadeningTerms(phrase: string): string[] {
  const exact = phrase.toLowerCase().trim().replace(/\s+/g, ' ')
  if (!exact) return []
  const words = exact.split(' ').filter((w) => w.length > 2 && !STOPWORDS.has(w))
  if (words.length < 2) return [exact]
  const isProtein = (w: string) =>
    MEAT_WORDS.includes(w) || EGG_WORDS.includes(w) || VEG_WORDS.includes(w)
  // Dish-class words (biryani, dosa, rice...) broaden better than protein words,
  // so try them first; protein words are kept as a last resort.
  const ordered = [...words.filter((w) => !isProtein(w)), ...words.filter(isProtein)]
  return [...new Set([exact, ...ordered])]
}

/* ------------------------------------------------------------------ *
 * Turning a sentence into a dish query
 * ------------------------------------------------------------------ */

/**
 * Words that express a constraint, or name a meal in general, rather than
 * naming a dish. "dinner" and "food" must not become a search term: no dish is
 * called either, and treating them as one would hide the whole catalogue.
 */
const CONSTRAINT_WORDS = new Set([
  // Request verbs and filler. These are what is left once a sentence is
  // stripped of its constraints, and treating any of them as a dish name
  // returns nothing, because no dish is called "find" or "show".
  'find',
  'show',
  'give',
  'bring',
  'suggest',
  'recommend',
  'search',
  'searching',
  'looking',
  'look',
  'want',
  'wanted',
  'need',
  'needs',
  'like',
  'fetch',
  'pick',
  'choose',
  'usual',
  'favourite',
  'favorite',
  'restaurant',
  'restaurants',
  'place',
  'places',
  'option',
  'options',
  'anything',
  'everything',
  'nearby',
  'near',
  'around',
  'available',
  'arrive',
  'arriving',
  'within',
  'between',
  'minutes',
  'minute',
  'mins',
  'hour',
  'hours',
  'friendly',
  'style',
  'kind',
  'type',
  'sort',
  'food',
  'foods',
  'meal',
  'meals',
  'dinner',
  'lunch',
  'breakfast',
  'brunch',
  'supper',
  'snack',
  'snacks',
  'dish',
  'dishes',
  'eat',
  'eating',
  'hungry',
  'craving',
  'crave',
  'light',
  'heavy',
  'healthy',
  'tasty',
  'delicious',
  'yummy',
  'treat',
  'bite',
  'items',
  'item',
  'stuff',
  'veg',
  'vegetarian',
  'nonveg',
  'non',
  'jain',
  'eggetarian',
  'allergic',
  'allergy',
  'allergies',
  'peanut',
  'peanuts',
  'dairy',
  'milk',
  'gluten',
  'wheat',
  'soy',
  'shellfish',
  'treenut',
  'spicy',
  'mild',
  'hot',
  'cheap',
  'budget',
  'quick',
  'fast',
  'soon',
  'rupees',
  'rs',
])

/**
 * Strip the constraint clauses out of a request and keep what is left as the
 * dish query.
 *
 * The constraints (budget, timing, diet, allergens, quantity) are parsed
 * separately and applied as filters, so whatever remains is the food itself.
 * Deriving it this way means any dish in the catalogue works — there is no list
 * of known dish names to fall behind the dataset.
 */
export function extractDishQuery(text: string): string {
  const cleaned = text
    .toLowerCase()
    .replace(
      /(?:under|below|up to|upto|budget(?: of)?|less than|within)\s*(?:₹|rs\.?\s*)?\s*\d[\d,]*/g,
      ' ',
    )
    .replace(/\d+\s*(?:minutes|minute|mins|min)\b/g, ' ')
    .replace(/\b(?:order|get|bring|send)\s+\d+\b/g, ' ')
    .replace(/\bfor\s+(?:two|three|four|me|us|the office)\b/g, ' ')
    .replace(/\b(?:no|without|avoid|skip)\s+[a-z_]+s?\b/g, ' ')
    .replace(/\ballergic\s+to\s+[a-z_,\s]+/g, ' ')
    .replace(/\bi(?:'| a)?m\s+(?:a\s+)?(?:veg|vegetarian|jain|eggetarian|non[- ]?veg)\b/g, ' ')
    .replace(/\b(?:arrives?|delivered|delivery)\b/g, ' ')
    .replace(/[^a-z\s]/g, ' ')
  const words = cleaned
    .split(/\s+/)
    .filter((word) => word.length > 2 && !STOPWORDS.has(word) && !CONSTRAINT_WORDS.has(word))
  return words.join(' ').trim()
}

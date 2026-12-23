/**
 * Shared visual language for the Twiggy Genie site: Twiggy green on warm cream,
 * deep charcoal text, rounded cards with restrained shadows. Kept as class
 * tokens so every page stays consistent without a component library.
 */
export const ui = {
  page: 'min-h-dvh bg-[#FBF7F0] text-[#1F2421]',
  shell: 'mx-auto w-full max-w-6xl px-4 sm:px-6',
  card: 'rounded-2xl border border-[#E8E1D4] bg-white shadow-[0_1px_2px_rgba(31,36,33,0.04),0_8px_24px_-16px_rgba(31,36,33,0.18)]',
  primary:
    'inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-[#1F8A4C] px-5 font-semibold text-white transition-colors hover:bg-[#166B3B] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#166B3B] disabled:opacity-55',
  secondary:
    'inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-[#D8D0C0] bg-white px-5 font-semibold text-[#1F2421] transition-colors hover:border-[#1F8A4C] hover:text-[#166B3B] disabled:opacity-55',
  ghost:
    'inline-flex min-h-11 items-center gap-2 rounded-lg px-3 font-medium text-[#4C5952] transition-colors hover:bg-[#F1ECE1] hover:text-[#166B3B]',
  field:
    'min-h-11 w-full rounded-xl border border-[#D8D0C0] bg-white px-3 text-[#1F2421] outline-none transition-colors placeholder:text-[#9AA39C] focus:border-[#1F8A4C] focus:ring-2 focus:ring-[#1F8A4C]/20',
  label: 'grid gap-1.5 text-sm font-semibold text-[#3A4540]',
  muted: 'text-[#5E6B63]',
  chip: 'inline-flex items-center gap-1 rounded-full bg-[#EAF4ED] px-2.5 py-1 text-xs font-semibold text-[#166B3B]',
  warn: 'rounded-xl border border-[#F0D9B5] bg-[#FDF6EA] px-3 py-2 text-sm text-[#7A5312]',
  danger: 'rounded-xl border border-[#F2C9C0] bg-[#FDF0ED] px-3 py-2 text-sm text-[#91300C]',
  sectionTitle: 'text-2xl font-black tracking-tight sm:text-3xl',
  eyebrow: 'text-xs font-bold uppercase tracking-[0.14em] text-[#1F8A4C]',
} as const

export const DIETS = [
  { value: 'veg', label: 'Vegetarian' },
  { value: 'nonveg', label: 'Non-vegetarian' },
  { value: 'jain', label: 'Jain' },
  { value: 'eggetarian', label: 'Eggetarian' },
] as const

export const CITIES = ['Bengaluru', 'Mumbai', 'Delhi', 'Hyderabad', 'Chennai', 'Pune'] as const

export const ALLERGENS = [
  'dairy',
  'egg',
  'gluten',
  'peanut',
  'shellfish',
  'soy',
  'tree_nut',
] as const

export const allergenLabel = (value: string) =>
  value.replace('tree_nut', 'tree nut').replace(/^./, (c) => c.toUpperCase())

/** Shared client helper for the JSON action API. */
export async function action<T = Record<string, unknown>>(
  body: Record<string, unknown>,
  signal?: AbortSignal,
): Promise<T> {
  const response = await fetch('/api/genie', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    signal,
  })
  return (await response.json()) as T
}

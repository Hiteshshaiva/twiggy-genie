/**
 * Time-of-day and weather context for suggestions.
 *
 * Time of day is computed locally and always available. Weather is fetched from
 * Open-Meteo, which needs no API key, and is strictly optional: a failure, a
 * timeout or a blocked network degrades to time-of-day only rather than
 * breaking a request. Results are cached per city for 15 minutes so a busy chat
 * does not hammer the service.
 */
import type { User } from '@/payload-types'
import { CITY_CENTRES } from './matching'

export type PartOfDay =
  | 'early morning'
  | 'morning'
  | 'midday'
  | 'afternoon'
  | 'evening'
  | 'late night'

export type Weather = {
  temperature_c: number
  raining: boolean
  description: string
}

export type MealContext = {
  local_time: string
  part_of_day: PartOfDay
  weather: Weather | null
  /** Dish keywords worth suggesting right now, best first. */
  suggests: string[]
  /** One short sentence an agent can say to explain the suggestion. */
  reason: string
}

/** IST is the timezone every supported city is in. */
const IST_OFFSET_MINUTES = 330

function istParts(now: Date) {
  const ist = new Date(now.getTime() + (IST_OFFSET_MINUTES + now.getTimezoneOffset()) * 60_000)
  return { hour: ist.getHours(), label: ist.toTimeString().slice(0, 5) }
}

export function partOfDay(hour: number): PartOfDay {
  if (hour < 5) return 'late night'
  if (hour < 8) return 'early morning'
  if (hour < 11) return 'morning'
  if (hour < 15) return 'midday'
  if (hour < 18) return 'afternoon'
  if (hour < 23) return 'evening'
  return 'late night'
}

/** Dishes that suit the hour, using words that appear in the catalogue. */
export function suggestionsForHour(hour: number): string[] {
  const part = partOfDay(hour)
  if (part === 'early morning' || part === 'morning')
    return ['idli', 'dosa', 'poha', 'upma', 'vada', 'filter coffee']
  if (part === 'midday') return ['thali', 'biryani', 'rice', 'roti', 'curry']
  if (part === 'afternoon') return ['chaat', 'samosa', 'sandwich', 'coffee']
  if (part === 'evening') return ['biryani', 'tikka', 'noodles', 'paneer', 'pizza']
  return ['khichdi', 'soup', 'roll', 'maggi']
}

/** How the weather shifts what sounds good, layered on top of the hour. */
export function suggestionsForWeather(weather: Weather | null): string[] {
  if (!weather) return []
  if (weather.raining) return ['pakora', 'samosa', 'soup', 'chai', 'maggi']
  if (weather.temperature_c >= 32) return ['lassi', 'ice cream', 'juice', 'salad', 'curd rice']
  if (weather.temperature_c <= 18) return ['soup', 'biryani', 'paratha', 'chai']
  return []
}

const cache = new Map<string, { at: number; weather: Weather | null }>()
const CACHE_MS = 15 * 60_000

/** Open-Meteo WMO weather codes, condensed to what matters for food. */
const describe = (code: number): string =>
  code === 0
    ? 'clear'
    : code <= 3
      ? 'cloudy'
      : code <= 48
        ? 'foggy'
        : code <= 67
          ? 'rainy'
          : code <= 77
            ? 'snowy'
            : code <= 82
              ? 'rainy'
              : 'stormy'

export async function fetchWeather(city: User['city']): Promise<Weather | null> {
  if (process.env.WEATHER_DISABLED === 'true') return null
  const cached = cache.get(city)
  if (cached && Date.now() - cached.at < CACHE_MS) return cached.weather
  const [lat, lng] = CITY_CENTRES[city] ?? CITY_CENTRES.Bengaluru
  let weather: Weather | null = null
  try {
    const response = await fetch(
      `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lng}&current=temperature_2m,precipitation,weather_code`,
      { signal: AbortSignal.timeout(Number(process.env.WEATHER_TIMEOUT_MS ?? 3000)) },
    )
    if (response.ok) {
      const body = (await response.json()) as {
        current?: { temperature_2m?: number; precipitation?: number; weather_code?: number }
      }
      const current = body.current
      if (current && typeof current.temperature_2m === 'number') {
        const code = current.weather_code ?? 0
        weather = {
          temperature_c: Math.round(current.temperature_2m),
          raining:
            (current.precipitation ?? 0) > 0 ||
            describe(code) === 'rainy' ||
            describe(code) === 'stormy',
          description: describe(code),
        }
      }
    }
  } catch {
    // Weather is a nicety. Never let it fail a food request.
    weather = null
  }
  cache.set(city, { at: Date.now(), weather })
  return weather
}

export async function mealContext(city: User['city'], now = new Date()): Promise<MealContext> {
  const { hour, label } = istParts(now)
  const weather = await fetchWeather(city)
  const byWeather = suggestionsForWeather(weather)
  const byHour = suggestionsForHour(hour)
  const suggests = [...new Set([...byWeather, ...byHour])].slice(0, 6)
  const part = partOfDay(hour)
  const reason = weather
    ? byWeather.length
      ? `It is ${part} in ${city} and ${weather.raining ? 'raining' : `${weather.temperature_c}°C`}, so ${suggests.slice(0, 3).join(', ')} suit right now.`
      : `It is ${part} in ${city} at ${weather.temperature_c}°C, so ${suggests.slice(0, 3).join(', ')} suit right now.`
    : `It is ${part} in ${city}, so ${suggests.slice(0, 3).join(', ')} suit right now.`
  return { local_time: label, part_of_day: part, weather, suggests, reason }
}

export const resetWeatherCache = () => cache.clear()

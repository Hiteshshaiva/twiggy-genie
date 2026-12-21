import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { getPayload } from 'payload'
import config from '../src/payload.config'
import type { Restaurant } from '../src/payload-types'

type RestaurantRow = {
  id: string
  name: string
  city: Restaurant['city']
  cuisine: string
  description: string
  lat: number
  lng: number
  rating: number
  open_hours: string
  is_open: boolean
  price_band: number
}
type DishRow = {
  id: string
  restaurant_id: string
  name: string
  veg_type: 'veg' | 'egg' | 'nonveg'
  jain_friendly: boolean
  spice_level: number
  allergens: string[]
  price: number
  prep_minutes: number
  rating: number
}

const root = resolve(process.cwd(), 'twiggy_genie_v1')
const restaurants = JSON.parse(
  await readFile(resolve(root, 'restaurants.json'), 'utf8'),
) as RestaurantRow[]
const dishes = JSON.parse(await readFile(resolve(root, 'dishes.json'), 'utf8')) as DishRow[]
if (restaurants.length !== 120 || dishes.length !== 3000) {
  throw new Error(
    `Dataset mismatch: expected 120 restaurants and 3,000 dishes; got ${restaurants.length} and ${dishes.length}.`,
  )
}

const payload = await getPayload({ config })
let created = 0
let updated = 0
try {
  for (const row of restaurants) {
    const menu = dishes
      .filter((d) => d.restaurant_id === row.id)
      .map((d) => ({
        code: d.id,
        name: d.name,
        vegType: d.veg_type,
        jain: d.jain_friendly,
        spice: d.spice_level,
        allergens: d.allergens.join(','),
        price: d.price,
        prep: d.prep_minutes,
        rating: d.rating,
      }))
    if (menu.length !== 25) throw new Error(`${row.id} has ${menu.length} dishes; expected 25.`)
    const data = {
      code: row.id,
      name: row.name,
      city: row.city,
      cuisine: row.cuisine,
      description: row.description,
      openHours: row.open_hours,
      priceBand: row.price_band,
      lat: row.lat,
      lng: row.lng,
      rating: row.rating,
      open: row.is_open,
      menu,
    }
    const existing = await payload.find({
      collection: 'restaurants',
      overrideAccess: true,
      depth: 0,
      limit: 1,
      where: { code: { equals: row.id } },
    })
    if (existing.docs[0]) {
      await payload.update({
        collection: 'restaurants',
        id: existing.docs[0].id,
        data,
        overrideAccess: true,
      })
      updated++
    } else {
      await payload.create({ collection: 'restaurants', data, overrideAccess: true })
      created++
    }
  }
  console.log(
    `Twiggy dataset ready: ${created} created, ${updated} updated, ${restaurants.length} restaurants, ${dishes.length} dishes.`,
  )
} finally {
  await payload.destroy()
}

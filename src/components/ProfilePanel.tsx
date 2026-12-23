'use client'

import Link from 'next/link'
import { useEffect, useState, type FormEvent } from 'react'
import { Brain, Loader2, Receipt, Trash2, UserRound } from 'lucide-react'
import { action, ALLERGENS, allergenLabel, CITIES, DIETS, ui } from '@/lib/ui'

type Profile = {
  email: string
  city: string
  diet: string
  address?: string | null
  latitude?: number | null
  longitude?: number | null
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
type History = { orders_placed: number; usual: { name: string; times: number }[] }

export function ProfilePanel() {
  const [profile, setProfile] = useState<Profile | null>(null)
  const [preferences, setPreferences] = useState<Preferences | null>(null)
  const [history, setHistory] = useState<History | null>(null)
  const [signedIn, setSignedIn] = useState<boolean | null>(null)
  const [notice, setNotice] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState('')

  useEffect(() => {
    void action<{ user?: Profile | null }>({ action: 'session' })
      .then((result) => {
        setSignedIn(Boolean(result.user))
        setProfile(result.user ?? null)
      })
      .catch(() => setSignedIn(false))
    void action<{ preferences?: Preferences; history?: History }>({ action: 'get_preferences' })
      .then((result) => {
        if (result.preferences) setPreferences(result.preferences)
        if (result.history) setHistory(result.history)
      })
      .catch(() => {})
  }, [])

  async function saveProfile(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setBusy('profile')
    setNotice('')
    setError('')
    const form = new FormData(event.currentTarget)
    const result = await action<{ user?: Profile; error?: string }>({
      action: 'profile',
      city: form.get('city'),
      diet: form.get('diet'),
      address: String(form.get('address') ?? ''),
      budget: Number(form.get('budget') || 500),
      latitude: form.get('latitude'),
      longitude: form.get('longitude'),
      allergens: form.getAll('allergens').map(String),
    })
    setBusy('')
    if (result.error) return setError(result.error)
    if (result.user) setProfile(result.user)
    setNotice('Profile saved.')
  }

  async function savePreferences(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setBusy('prefs')
    setNotice('')
    setError('')
    const form = new FormData(event.currentTarget)
    const list = (key: string) =>
      String(form.get(key) ?? '')
        .split(',')
        .map((value) => value.trim())
        .filter(Boolean)
    const number = (key: string) => (form.get(key) === '' ? null : Number(form.get(key)))
    const result = await action<{ preferences?: Preferences; error?: string }>({
      action: 'update_preferences',
      cuisines: list('cuisines'),
      dislikes: list('dislikes'),
      favourite_dishes: list('favourite_dishes'),
      min_spice: number('min_spice'),
      max_spice: number('max_spice'),
      budget_per_dish: number('budget_per_dish'),
      notes: String(form.get('notes') ?? '').slice(0, 300) || null,
    })
    setBusy('')
    if (result.error) return setError(result.error)
    if (result.preferences) setPreferences(result.preferences)
    setNotice('Preferences saved. Genie will apply them unless you say otherwise.')
  }

  async function forget() {
    setBusy('forget')
    const result = await action<{ preferences?: Preferences }>({ action: 'forget_preferences' })
    setBusy('')
    if (result.preferences) setPreferences(result.preferences)
    setNotice('Everything Genie remembered has been deleted.')
  }

  if (signedIn === false) {
    return (
      <div className={`${ui.card} grid gap-3 p-8 text-center`}>
        <p className="font-bold">Sign in to manage your profile</p>
        <Link href="/signin" className={`${ui.primary} mx-auto`}>
          Sign in
        </Link>
      </div>
    )
  }
  if (!profile) {
    return (
      <p className={`${ui.muted} flex items-center gap-2 text-sm`}>
        <Loader2 size={16} className="animate-spin" aria-hidden /> Loading your profile…
      </p>
    )
  }

  return (
    <div className="grid gap-6 lg:grid-cols-2">
      {notice && (
        <p className={`${ui.chip} lg:col-span-2 !px-3 !py-2`} role="status">
          {notice}
        </p>
      )}
      {error && (
        <p className={`${ui.danger} lg:col-span-2`} role="alert">
          {error}
        </p>
      )}

      <form onSubmit={saveProfile} className={`${ui.card} grid content-start gap-4 p-6`}>
        <h2 className="flex items-center gap-2 text-lg font-black tracking-tight">
          <UserRound size={19} className="text-[#1F8A4C]" aria-hidden /> Account and diet
        </h2>
        <p className={`${ui.muted} text-sm`}>
          These are hard rules. Genie can never add a dish that breaks them, in the app or over MCP.
        </p>
        <p className={`${ui.muted} text-sm`}>
          Signed in as <span className="font-semibold text-[#1F2421]">{profile.email}</span>
        </p>
        <div className="grid gap-4 sm:grid-cols-2">
          <label className={ui.label}>
            City
            <select name="city" defaultValue={profile.city} className={ui.field}>
              {CITIES.map((city) => (
                <option key={city}>{city}</option>
              ))}
            </select>
          </label>
          <label className={ui.label}>
            Dietary preference
            <select name="diet" defaultValue={profile.diet} className={ui.field}>
              {DIETS.map((diet) => (
                <option key={diet.value} value={diet.value}>
                  {diet.label}
                </option>
              ))}
            </select>
          </label>
        </div>
        <label className={ui.label}>
          Delivery address
          <input name="address" defaultValue={profile.address ?? ''} className={ui.field} />
        </label>
        <div className="grid gap-4 sm:grid-cols-3">
          <label className={ui.label}>
            Default budget (₹)
            <input
              name="budget"
              type="number"
              min={1}
              max={50000}
              defaultValue={profile.budget}
              className={ui.field}
            />
          </label>
          <label className={ui.label}>
            Latitude
            <input
              name="latitude"
              defaultValue={profile.latitude ?? ''}
              className={ui.field}
              placeholder="optional"
            />
          </label>
          <label className={ui.label}>
            Longitude
            <input
              name="longitude"
              defaultValue={profile.longitude ?? ''}
              className={ui.field}
              placeholder="optional"
            />
          </label>
        </div>
        <fieldset className="grid gap-2">
          <legend className="text-sm font-semibold text-[#3A4540]">Allergens to avoid</legend>
          <div className="flex flex-wrap gap-2">
            {ALLERGENS.map((value) => (
              <label
                key={value}
                className="flex cursor-pointer items-center gap-2 rounded-xl border border-[#D8D0C0] bg-white px-3 py-2 text-sm font-medium has-checked:border-[#1F8A4C] has-checked:bg-[#EAF4ED] has-checked:text-[#166B3B]"
              >
                <input
                  type="checkbox"
                  name="allergens"
                  value={value}
                  defaultChecked={profile.allergens.includes(value)}
                  className="accent-[#1F8A4C]"
                />
                {allergenLabel(value)}
              </label>
            ))}
          </div>
        </fieldset>
        <button disabled={busy === 'profile'} className={ui.primary}>
          {busy === 'profile' && <Loader2 size={17} className="animate-spin" aria-hidden />} Save
          profile
        </button>
      </form>

      <div className="grid content-start gap-6">
        <form
          key={preferences ? JSON.stringify(preferences) : 'empty'}
          onSubmit={savePreferences}
          className={`${ui.card} grid content-start gap-4 p-6`}
        >
          <h2 className="flex items-center gap-2 text-lg font-black tracking-tight">
            <Brain size={19} className="text-[#1F8A4C]" aria-hidden /> What Genie remembers
          </h2>
          <p className={`${ui.muted} text-sm`}>
            Soft defaults, applied only when you do not say otherwise. Your newest instruction
            always wins.
          </p>
          <label className={ui.label}>
            Favourite cuisines
            <input
              name="cuisines"
              defaultValue={preferences?.cuisines.join(', ')}
              className={ui.field}
              placeholder="biryani, south indian"
            />
          </label>
          <label className={ui.label}>
            Dishes to avoid
            <input
              name="dislikes"
              defaultValue={preferences?.dislikes.join(', ')}
              className={ui.field}
              placeholder="okra, bitter gourd"
            />
          </label>
          <label className={ui.label}>
            Usual orders
            <input
              name="favourite_dishes"
              defaultValue={preferences?.favourite_dishes.join(', ')}
              className={ui.field}
            />
          </label>
          <div className="grid gap-4 sm:grid-cols-3">
            <label className={ui.label}>
              Min spice
              <select
                name="min_spice"
                defaultValue={preferences?.min_spice ?? ''}
                className={ui.field}
              >
                <option value="">Any</option>
                {[0, 1, 2, 3, 4, 5].map((value) => (
                  <option key={value}>{value}</option>
                ))}
              </select>
            </label>
            <label className={ui.label}>
              Max spice
              <select
                name="max_spice"
                defaultValue={preferences?.max_spice ?? ''}
                className={ui.field}
              >
                <option value="">Any</option>
                {[0, 1, 2, 3, 4, 5].map((value) => (
                  <option key={value}>{value}</option>
                ))}
              </select>
            </label>
            <label className={ui.label}>
              Budget per dish
              <input
                name="budget_per_dish"
                type="number"
                min={1}
                defaultValue={preferences?.budget_per_dish ?? ''}
                className={ui.field}
              />
            </label>
          </div>
          <label className={ui.label}>
            Notes
            <textarea
              name="notes"
              maxLength={300}
              defaultValue={preferences?.notes ?? ''}
              className={`${ui.field} min-h-20 py-2`}
            />
          </label>
          <div className="flex flex-wrap gap-3">
            <button disabled={busy === 'prefs'} className={ui.primary}>
              {busy === 'prefs' && <Loader2 size={17} className="animate-spin" aria-hidden />} Save
              preferences
            </button>
            <button
              type="button"
              onClick={forget}
              disabled={busy === 'forget'}
              className={ui.secondary}
            >
              <Trash2 size={16} aria-hidden /> Delete everything
            </button>
          </div>
        </form>

        <div className={`${ui.card} grid content-start gap-3 p-6`}>
          <h2 className="flex items-center gap-2 text-lg font-black tracking-tight">
            <Receipt size={19} className="text-[#1F8A4C]" aria-hidden /> Order history
          </h2>
          <p className={`${ui.muted} text-sm`}>{history?.orders_placed ?? 0} orders placed.</p>
          {history?.usual.length ? (
            <ul className="grid gap-1.5 text-sm">
              {history.usual.map((item) => (
                <li
                  key={item.name}
                  className="flex justify-between gap-3 border-t border-[#EFE9DD] pt-1.5"
                >
                  <span>{item.name}</span>
                  <span className={ui.muted}>{item.times}×</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className={`${ui.muted} text-sm`}>
              Order a few times and Genie can offer &ldquo;your usual&rdquo;.
            </p>
          )}
          <Link href="/orders" className={`${ui.secondary} mt-1 w-fit !min-h-10 text-sm`}>
            Track orders
          </Link>
        </div>
      </div>
    </div>
  )
}

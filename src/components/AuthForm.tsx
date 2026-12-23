'use client'

import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useState, type FormEvent } from 'react'
import { Loader2 } from 'lucide-react'
import { action, ALLERGENS, allergenLabel, CITIES, DIETS, ui } from '@/lib/ui'

/** Sign-in and sign-up share one form; sign-up also captures the dietary profile. */
export function AuthForm({ mode }: { mode: 'login' | 'signup' }) {
  const router = useRouter()
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError('')
    setBusy(true)
    const form = new FormData(event.currentTarget)
    const payload: Record<string, unknown> = {
      action: mode,
      email: String(form.get('email') ?? '').trim(),
      password: String(form.get('password') ?? ''),
    }
    if (mode === 'signup') {
      Object.assign(payload, {
        city: form.get('city'),
        diet: form.get('diet'),
        address: String(form.get('address') ?? ''),
        budget: Number(form.get('budget') || 500),
        allergens: form.getAll('allergens').map(String),
      })
    }
    const result = await action<{ error?: string }>(payload).catch(() => ({
      error: 'Network error. Please try again.',
    }))
    setBusy(false)
    if (result.error) return setError(result.error)
    router.push('/chat')
    router.refresh()
  }

  return (
    <form onSubmit={submit} className={`${ui.card} grid gap-4 p-6 sm:p-8`}>
      <div className="grid gap-1">
        <h1 className="text-2xl font-black tracking-tight">
          {mode === 'login' ? 'Welcome back' : 'Create your account'}
        </h1>
        <p className={`${ui.muted} text-sm`}>
          {mode === 'login'
            ? 'Sign in to pick up your cart and order history.'
            : 'Your diet and allergens are enforced on every order, so set them once here.'}
        </p>
      </div>

      {error && (
        <p role="alert" className={ui.danger}>
          {error}
        </p>
      )}

      <label className={ui.label}>
        Email
        <input name="email" type="email" required autoComplete="email" className={ui.field} />
      </label>
      <label className={ui.label}>
        Password
        <input
          name="password"
          type="password"
          required
          minLength={8}
          autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
          className={ui.field}
        />
        {mode === 'signup' && (
          <span className="font-normal text-[#5E6B63]">At least 8 characters.</span>
        )}
      </label>

      {mode === 'signup' && (
        <>
          <div className="grid gap-4 sm:grid-cols-2">
            <label className={ui.label}>
              City
              <select name="city" defaultValue="Bengaluru" className={ui.field}>
                {CITIES.map((city) => (
                  <option key={city}>{city}</option>
                ))}
              </select>
            </label>
            <label className={ui.label}>
              Dietary preference
              <select name="diet" defaultValue="nonveg" className={ui.field}>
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
            <input name="address" className={ui.field} placeholder="Flat, street, landmark" />
          </label>
          <label className={ui.label}>
            Default budget (₹)
            <input
              name="budget"
              type="number"
              min={1}
              max={50000}
              defaultValue={500}
              className={ui.field}
            />
          </label>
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
                    className="accent-[#1F8A4C]"
                  />
                  {allergenLabel(value)}
                </label>
              ))}
            </div>
          </fieldset>
        </>
      )}

      <button disabled={busy} className={ui.primary}>
        {busy && <Loader2 size={17} className="animate-spin" aria-hidden />}
        {mode === 'login' ? 'Sign in' : 'Create account'}
      </button>

      <p className={`${ui.muted} text-center text-sm`}>
        {mode === 'login' ? (
          <>
            New here?{' '}
            <Link href="/signup" className="font-semibold text-[#166B3B] underline">
              Create an account
            </Link>
          </>
        ) : (
          <>
            Already have an account?{' '}
            <Link href="/signin" className="font-semibold text-[#166B3B] underline">
              Sign in
            </Link>
          </>
        )}
      </p>
    </form>
  )
}

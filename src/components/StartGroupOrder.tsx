'use client'

import { useState } from 'react'
import { Copy, Loader2, Users } from 'lucide-react'
import { action, ui } from '@/lib/ui'

/** Creates a shared cart and hands back the link to send to friends. */
export function StartGroupOrder() {
  const [link, setLink] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [copied, setCopied] = useState(false)

  async function create() {
    setBusy(true)
    setError('')
    const result = await action<{ group?: { token: string }; error?: string }>({
      action: 'group_create',
    })
    setBusy(false)
    if (result.error) return setError(result.error)
    if (result.group) setLink(`${window.location.origin}/group/${result.group.token}`)
  }

  return (
    <div className="grid gap-2">
      {!link ? (
        <button onClick={create} disabled={busy} className={`${ui.secondary} !min-h-10 text-sm`}>
          {busy ? (
            <Loader2 size={15} className="animate-spin" aria-hidden />
          ) : (
            <Users size={15} aria-hidden />
          )}
          Start a group order
        </button>
      ) : (
        <>
          <p className={`${ui.muted} text-xs`}>Share this link so friends can add their items:</p>
          <div className="flex items-center gap-2">
            <input
              readOnly
              value={link}
              aria-label="Group order link"
              className={`${ui.field} !min-h-9 text-xs`}
            />
            <button
              onClick={() => {
                void navigator.clipboard?.writeText(link).then(() => {
                  setCopied(true)
                  setTimeout(() => setCopied(false), 2000)
                })
              }}
              aria-label="Copy group link"
              className={`${ui.ghost} !min-h-9 shrink-0 !px-2`}
            >
              <Copy size={15} aria-hidden />
            </button>
          </div>
          {copied && <p className="text-xs font-bold text-[#166B3B]">Copied</p>}
          <a href={link} className={`${ui.ghost} !px-0 text-xs`}>
            Open the group order
          </a>
        </>
      )}
      {error && <p className="text-xs text-[#91300C]">{error}</p>}
    </div>
  )
}

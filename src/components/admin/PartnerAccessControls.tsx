'use client'

import { useState, type FormEvent } from 'react'
import type { SupabaseClient } from '@supabase/supabase-js'
import { adminFetch } from './admin-types'

export function PartnerAccessControls({ supabase, id, active, linked, onSaved }: {
  supabase: SupabaseClient; id: string; active: boolean; linked: boolean; onSaved: () => Promise<void>
}) {
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  async function update(body: object) {
    setBusy(true)
    setMessage('')
    try {
      await adminFetch(supabase, '/api/admin/delivery-partners', {
        method: 'POST', body: JSON.stringify({ deliveryPartnerId: id, ...body }),
      })
      await onSaved()
      setMessage('Partner access updated.')
    } catch (e) { setMessage(e instanceof Error ? e.message : 'Update failed.') }
    finally { setBusy(false) }
  }
  function link(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const fields = new FormData(event.currentTarget)
    void update({ action: 'link_identity', email: fields.get('email'), confirmed: fields.has('confirm') })
  }
  return <section className="grid gap-3">
    <button type="button" className="btn secondary" disabled={busy}
      onClick={() => void update({ action: active ? 'suspend' : 'reactivate' })}>
      {active ? 'Suspend' : 'Reactivate'} delivery account
    </button>
    {!linked && active && <form className="grid gap-2" onSubmit={link}>
      <label>Verified Auth email <input name="email" type="email" required /></label>
      <label><input name="confirm" type="checkbox" required /> I confirm this account belongs to this partner</label>
      <button className="btn secondary" disabled={busy}>Link existing account</button>
    </form>}
    {message && <p role="status">{message}</p>}
  </section>
}

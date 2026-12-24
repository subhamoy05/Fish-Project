'use client'

import { useEffect, useState, type FormEvent } from 'react'
import type { SupabaseClient } from '@supabase/supabase-js'
import { adminFetch, type StaffMember } from './admin-types'

export function StaffDeliverySetup({ supabase, member, onSaved, onClose }: {
  supabase: SupabaseClient; member: StaffMember; onSaved: () => Promise<void>; onClose: () => void
}) {
  const [partners, setPartners] = useState<{ id: string; name: string; user_id: string | null; is_active: boolean }[]>([])
  const [partnerId, setPartnerId] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    let active = true
    void adminFetch<{ partners: typeof partners }>(supabase, '/api/admin/delivery-partners')
      .then(result => { if (active) setPartners(result.partners) })
      .catch(e => { if (active) setError(e instanceof Error ? e.message : 'Could not load partners.') })
    return () => { active = false }
  }, [supabase])
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const fields = new FormData(event.currentTarget)
    setBusy(true); setError('')
    try {
      await adminFetch(supabase, '/api/super-admin/staff/delivery', {
        method: 'POST', body: JSON.stringify({
          userId: member.id, partnerId: partnerId === '__new__' ? undefined : partnerId, name: fields.get('name'),
          phone: fields.get('phone'), confirmed: fields.has('confirm'),
        }),
      })
      await onSaved()
      onClose()
    } catch (e) { setError(e instanceof Error ? e.message : 'Delivery setup failed.') }
    finally { setBusy(false) }
  }
  return <form className="form-card grid gap-3" onSubmit={submit}>
    <h3>Complete delivery setup · {member.email}</h3>
    <label>Existing unlinked partner
      <select required value={partnerId} onChange={e => setPartnerId(e.target.value)}>
        <option value="">Choose a partner</option>
        {partners.filter(p => !p.user_id && p.is_active).map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
        <option value="__new__">Create a new partner</option>
      </select>
    </label>
    {partnerId === '__new__' && <>
      <label>Partner name <input name="name" required defaultValue={member.fullName} /></label>
      <label>Partner phone <input name="phone" type="tel" required defaultValue={member.mobileE164} /></label>
    </>}
    <label><input type="checkbox" name="confirm" required /> I confirm this verified account belongs to this delivery partner.</label>
    {error && <p role="alert">{error}</p>}
    <div className="form-actions">
      <button type="button" className="btn secondary" onClick={onClose}>Cancel</button>
      <button className="btn primary" disabled={busy}>Confirm delivery setup</button>
    </div>
  </form>
}

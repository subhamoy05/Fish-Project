'use client'

import { useEffect, useState, type FormEvent } from 'react'
import type { SupabaseClient } from '@supabase/supabase-js'
import { adminFetch } from './admin-types'
import type { DeliveryAccountState } from '@/lib/delivery-account'
import type { ServiceAreaRecord } from '@/lib/platform-types'
import { BusyLabel } from '@/components/loading'

const labels: Record<DeliveryAccountState, string> = {
  new: 'New account', existing: 'Existing account found', unverified: 'Email not verified',
  active: 'Already an active delivery partner', suspended: 'Suspended account',
  pending: 'Invitation pending', conflict: 'Account link needs review',
  access_missing: 'Delivery access needs restoring',
  link_required: 'Existing partner needs an account link',
}

export function DeliveryPartnerAccountForm({ supabase, zones, onSaved }: {
  supabase: SupabaseClient
  zones: ServiceAreaRecord[]
  onSaved: () => Promise<void>
}) {
  const [email, setEmail] = useState('')
  const [lookup, setLookup] = useState<{ state: DeliveryAccountState; partnerId: string | null } | null>(null)
  const [searching, setSearching] = useState(false)
  const [busy, setBusy] = useState(false)
  const [confirmed, setConfirmed] = useState(false)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const [revision, setRevision] = useState(0)

  useEffect(() => {
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) return
    const controller = new AbortController()
    const timer = setTimeout(() => {
      void adminFetch<NonNullable<typeof lookup>>(supabase,
        '/api/admin/delivery-partners/lookup?email=' + encodeURIComponent(email.trim()),
        { signal: controller.signal }).then(result => {
          if (!controller.signal.aborted) setLookup(result)
        }).catch(err => {
          if (!controller.signal.aborted) setError(err instanceof Error ? err.message : 'Lookup failed.')
        }).finally(() => {
          if (!controller.signal.aborted) setSearching(false)
        })
    }, 400)
    return () => { clearTimeout(timer); controller.abort() }
  }, [email, revision, supabase])

  function changeEmail(value: string) {
    setEmail(value); setLookup(null); setConfirmed(false); setError(''); setMessage('')
    setSearching(/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim()))
  }
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!lookup || busy) return
    const fields = new FormData(event.currentTarget)
    const action = lookup.state === 'link_required' ? 'link_identity' : ['suspended', 'access_missing'].includes(lookup.state) ? 'reactivate' : lookup.state === 'pending' ? 'resend' : 'create_partner'
    if (['existing', 'link_required'].includes(lookup.state) && !confirmed) return
    setBusy(true); setError(''); setMessage('')
    try {
      const result = await adminFetch<{ message?: string }>(supabase, '/api/admin/delivery-partners', {
        method: 'POST', body: JSON.stringify({
          action, email: email.trim(), confirmed, deliveryPartnerId: lookup.partnerId,
          name: fields.get('name'), phone: fields.get('phone'),
          capacity: Number(fields.get('capacity')) || null, assignedZoneIds: fields.getAll('zone'),
        }),
      })
      setMessage(result.message ?? 'Invitation sent.')
      setLookup(null); setConfirmed(false); setSearching(true); setRevision(n => n + 1)
      await onSaved()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Account update failed.')
      setLookup(null); setSearching(true); setRevision(n => n + 1)
    } finally { setBusy(false) }
  }
  const canCreate = lookup && ['new', 'existing', 'unverified'].includes(lookup.state)
  const canAct = canCreate || lookup?.state === 'suspended' || lookup?.state === 'pending' || lookup?.state === 'access_missing' || lookup?.state === 'link_required'
  return <form className="admin-form-grid" onSubmit={submit}>
    <label>Email <input type="email" required value={email} disabled={busy} onChange={e => changeEmail(e.target.value)} autoComplete="off" /></label>
    <div aria-live="polite">
      {searching && <BusyLabel busy>Checking account…</BusyLabel>}
      {lookup && <span className={'rounded-full border px-3 py-1 text-sm font-semibold ' +
        (['active', 'existing'].includes(lookup.state) ? 'border-emerald-300 bg-emerald-50 text-emerald-800' :
          ['conflict', 'suspended', 'access_missing'].includes(lookup.state) ? 'border-amber-300 bg-amber-50 text-amber-900' :
            'border-sky-300 bg-sky-50 text-sky-800')}>{labels[lookup.state]}</span>}
    </div>
    {canCreate && <>
      <label>Name <input name="name" required /></label>
      <label>Mobile <input name="phone" type="tel" required /></label>
      <label>Daily capacity (optional)<input name="capacity" min="1" type="number" /></label>
      <fieldset><legend>Delivery zones (leave empty for all)</legend>
        {zones.filter(z => z.active && !z.archived).map(z => <label key={z.id}><input type="checkbox" name="zone" value={z.id} />{z.name}</label>)}
      </fieldset>
    </>}
    {(lookup?.state === 'existing' || lookup?.state === 'link_required') && <label><input type="checkbox" checked={confirmed} onChange={e => setConfirmed(e.target.checked)} /> Confirm linking this existing account</label>}
    {canAct && <button className="btn primary" disabled={busy || (['existing', 'link_required'].includes(lookup?.state ?? '') && !confirmed)}>
      <BusyLabel busy={busy}>{lookup?.state === 'suspended' || lookup?.state === 'access_missing' ? 'Reactivate Account' : lookup?.state === 'pending' ? 'Resend Invitation' : lookup?.state === 'existing' || lookup?.state === 'link_required' ? 'Link existing account' : 'Send invitation'}</BusyLabel>
    </button>}
    {lookup?.state === 'conflict' && <p>Contact support to review the existing account link.</p>}
    {message && <p role="status">{message}</p>}
    {error && <p role="alert">{error}</p>}
  </form>
}

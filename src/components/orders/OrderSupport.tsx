'use client'

import { useState } from 'react'
import { Overlay } from '@/components/ui/Overlay'
import { CANCELLATION_REASONS } from '@/lib/cancellation'
import { supabaseBrowser } from '@/lib/supabase-browser'
import { timedFetch } from '@/lib/timed-fetch'

export function OrderSupport({ reference, cutoffClosed = true }: { reference: string; cutoffClosed?: boolean }) {
  const [open, setOpen] = useState(false)
  const [reason, setReason] = useState('')
  const [note, setNote] = useState('')
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)
  async function submit(event: React.FormEvent) {
    event.preventDefault()
    setBusy(true)
    try {
      const token = (await supabaseBrowser()?.auth.getSession())?.data.session?.access_token
      if (!token) throw new Error('Please sign in again.')
      const res = await timedFetch('/api/orders/' + encodeURIComponent(reference) + '/cancel', {
        method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
        body: JSON.stringify({ action: 'request', reason, note }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || 'Unable to submit request.')
      setMessage(data.message)
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Unable to submit request.')
    } finally { setBusy(false) }
  }
  return <>
    <button type="button" className="btn secondary" aria-haspopup="dialog"
      onClick={() => { setMessage(''); setReason(''); setNote(''); setOpen(true) }}>Contact Customer Care</button>
    {open && <Overlay title="Contact Customer Care" onClose={() => setOpen(false)}>
      <form className="space-y-4 p-5" onSubmit={submit}>
        <p>Order #{reference}</p>
        <p>{cutoffClosed ? 'The online cancellation window has closed. Please contact our customer support team to request cancellation.'
          : 'Contact Customer Care to request a cancellation for review.'}</p>
        <label className="field">Cancellation reason
          <select required value={reason} onChange={e => setReason(e.target.value)}>
            <option value="">Select a reason</option>
            {CANCELLATION_REASONS.map(r => <option key={r}>{r}</option>)}
          </select>
        </label>
        <label className="field">Additional details
          <textarea required={reason === 'Other'} maxLength={500} value={note} onChange={e => setNote(e.target.value)} />
        </label>
        {message && <p role="status">{message}</p>}
        <button className="btn primary" disabled={busy}>Submit for review</button>
      </form>
    </Overlay>}
  </>
}

'use client'
import { Text as LocalizedText } from '@/lib/i18n'

import { useEffect, useState } from 'react'
import { supabaseBrowser } from '@/lib/supabase-browser'
import { timedFetch } from '@/lib/timed-fetch'

type Refund = { id: string; refund_amount_paise: number; refund_status: string; method: string;
  destination_mask: string | null; destinationRequired: boolean; provider_refund_id: string | null; completed_at: string | null }
const labels: Record<string, string> = { none: 'Not Required', pending: 'Refund Requested', under_review: 'Under Review',
  approved: 'Approved', processing: 'Processing', completed: 'Refunded', rejected: 'Rejected', failed: 'Failed' }
async function headers() {
  const token = (await supabaseBrowser()?.auth.getSession())?.data.session?.access_token
  if (!token) throw new Error('Please sign in again.')
  return { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' }
}
export function RefundSummary({ reference }: { reference: string }) {
  const [refunds, setRefunds] = useState<Refund[]>([])
  const [error, setError] = useState('')
  const [editing, setEditing] = useState<string | null>(null)
  const [fields, setFields] = useState<Record<string,string>>({})
  const [busy, setBusy] = useState(false)
  const [revision, setRevision] = useState(0)
  const url = '/api/orders/' + encodeURIComponent(reference) + '/refund'
  useEffect(() => {
    let live = true
    void (async () => {
      try {
        const res = await timedFetch(url, { headers: await headers(), cache: 'no-store' })
        const data = await res.json()
        if (!res.ok) throw new Error('Unable to load refund details.')
        if (live) { setRefunds(data.refunds); setError('') }
      } catch { if (live) setError('Unable to load refund details.') }
    })()
    return () => { live = false }
  }, [url, revision])
  async function submit(event: React.FormEvent, refund: Refund) {
    event.preventDefault()
    setBusy(true)
    try {
      const res = await timedFetch(url, { method: 'POST', headers: await headers(),
        body: JSON.stringify({ id: refund.id, method: refund.method, fields }) })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || 'Unable to save destination.')
      setFields({}); setEditing(null); setRevision(n => n + 1)
    } catch (e) { setError(e instanceof Error ? e.message : 'Unable to save destination.') }
    finally { setBusy(false) }
  }
  return <div className="space-y-2">
    {error && <p role="status">{error}</p>}
    {refunds.map(r => <section key={r.id} className="rounded-xl border border-[#dce8f2] p-3 text-sm">
      <strong>Refund · ₹{(r.refund_amount_paise / 100).toFixed(2)}</strong>
      <p>Status · {labels[r.refund_status] ?? r.refund_status}</p>
      <p>Method · {r.method}</p>
      {r.destination_mask && <p>Destination · {r.destination_mask}</p>}
      {r.provider_refund_id && <p>Reference · {r.provider_refund_id}</p>}
      {r.completed_at && <p>Completed · {new Intl.DateTimeFormat('en-IN', { timeZone: 'Asia/Kolkata', dateStyle: 'medium' }).format(new Date(r.completed_at))}</p>}
      <a className="underline" href={'mailto:hello@rojfresh.in?subject=' + encodeURIComponent('Refund help · ' + reference)}>Contact Customer Care</a>
      {r.destinationRequired && (editing === r.id ? <form onSubmit={e => void submit(e, r)} className="space-y-2">
        {(r.method === 'upi' ? ['upi','confirm','holder'] : ['holder','account','confirm','ifsc']).map(name =>
          <label key={name} className="field">{({ upi: 'UPI ID', confirm: 'Confirm', holder: 'Account holder name', account: 'Account number', ifsc: 'IFSC' } as Record<string,string>)[name]}
            <input required={name !== 'holder' || r.method === 'bank'} autoComplete="off" value={fields[name] ?? ''}
              onChange={e => setFields({ ...fields, [name]: e.target.value })} />
          </label>)}
        <p>Never share a PIN, OTP, CVV or banking password.</p>
        <button disabled={busy}>Save securely</button>
        <button type="button" onClick={() => { setEditing(null); setFields({}) }}>{<LocalizedText>{"Close"}</LocalizedText>}</button>
      </form> : <button onClick={() => setEditing(r.id)}>Provide refund destination</button>)}
    </section>)}
  </div>
}

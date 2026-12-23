'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import type { SupabaseClient } from '@supabase/supabase-js'
import { adminFetch, formatInr } from './admin-types'

type Tx = { id: string; refund_amount_paise: number; refund_status: string; method: string;
  destination_mask: string | null; provider_refund_id: string | null; completed_at: string | null }
type Data = { refunds: Tx[]; tickets: { id: string; description: string; status: string }[];
  payments: { provider: string; status: string; amount_paise: number }[];
  audit: { action: string; created_at: string }[] }

export function RefundPanel({ supabase, order, reference, onSaved }: {
  supabase: SupabaseClient; order: string; reference: string; onSaved: () => Promise<void>
}) {
  const [data, setData] = useState<Data | null>(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [amount, setAmount] = useState('')
  const [reason, setReason] = useState('')
  const [referenceId, setReferenceId] = useState('')
  const [confirmed, setConfirmed] = useState(false)
  const [method, setMethod] = useState('original')
  const [revealed, setRevealed] = useState('')
  const requestKey = useRef('')
  const url = '/api/admin/orders/' + encodeURIComponent(order) + '/refund'
  const load = useCallback(async () => {
    setData(await adminFetch<Data>(supabase, url))
  }, [supabase, url])
  useEffect(() => {
    let active = true
    void adminFetch<Data>(supabase, url).then(result => { if (active) setData(result) })
      .catch(() => { if (active) setError('Unable to load refund review.') })
    return () => { active = false }
  }, [supabase, url])
  async function action(payload: Record<string, unknown>) {
    setBusy(true); setError(''); setRevealed('')
    try {
      const response = await adminFetch<{ destination?: Record<string,string> }>(supabase, url, {
        method: 'PATCH', body: JSON.stringify(payload),
      })
      if (response.destination) setRevealed(Object.values(response.destination).join(' · '))
      else { await load(); await onSaved(); setConfirmed(false); setReferenceId(''); setReason('') }
      if (payload.action === 'request') { requestKey.current = ''; setAmount('') }
    } catch (e) { setError(e instanceof Error ? e.message : 'Action failed.') }
    finally { setBusy(false) }
  }
  async function approveCancellation() {
    if (!window.confirm('Approve this late cancellation and apply eligible stock and refund rules?')) return
    setBusy(true); setError('')
    try {
      await adminFetch(supabase, '/api/orders/' + encodeURIComponent(reference) + '/cancel', {
        method: 'POST', body: JSON.stringify({ reason: 'Customer requested cancellation', overrideConfirmed: true }),
      })
      await load(); await onSaved()
    } catch (e) { setError(e instanceof Error ? e.message : 'Cancellation failed.') }
    finally { setBusy(false) }
  }
  return <section className="space-y-3 border-t pt-4">
    <h3 className="font-bold">Cancellation and refund review</h3>
    {error && <p role="alert">{error}</p>}
    {data?.payments.map((p, i) => <p key={i}>Payment · {p.provider} · {p.status} · {formatInr(p.amount_paise)}</p>)}
    {data?.tickets.filter(t => t.status === 'open').map(t => <div key={t.id}>
      <p>Cancellation request · {t.description}</p>
      <button className="btn secondary" disabled={busy} onClick={() => void approveCancellation()}>Approve cancellation</button>
      <button className="btn secondary" disabled={busy} onClick={() => {
        const why = window.prompt('Reason for rejecting this request')
        if (why?.trim()) void action({ action: 'reject_request', key: t.id, reason: why })
      }}>Reject request</button>
    </div>)}
    {data?.refunds.map(t => <div key={t.id} className="space-y-2 rounded-lg border p-3">
      <strong>{formatInr(t.refund_amount_paise)} · {t.refund_status.replaceAll('_',' ')}</strong>
      <p>Method · {t.method} {t.destination_mask}</p>
      {t.provider_refund_id && <p>Reference · {t.provider_refund_id}</p>}
      {t.completed_at && <p>Completed · {new Date(t.completed_at).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })}</p>}
      {t.refund_status === 'pending' && <button className="btn secondary" disabled={busy} onClick={() => void action({ action: 'review', key: t.id })}>Review</button>}
      {t.refund_status === 'under_review' && <>
        <label>Permitted method <select value={method} onChange={e => setMethod(e.target.value)}>
          <option value="original">Original payment</option><option value="upi">Manual UPI</option><option value="bank">Manual bank</option>
        </select></label>
        <button className="btn secondary" disabled={busy} onClick={() => void action({ action: 'approve', key: t.id, method })}>Approve</button>
      </>}
      {t.destination_mask && <button className="btn secondary" disabled={busy} onClick={() => void action({ action: 'reveal', key: t.id })}>Review destination</button>}
      {t.refund_status === 'approved' && <button className="btn secondary" disabled={busy} onClick={() => void action({ action: 'process', key: t.id })}>Start processing</button>}
      {t.refund_status === 'processing' && <>
        <label>Actual transfer reference <input value={referenceId} onChange={e => setReferenceId(e.target.value)} /></label>
        <label><input type="checkbox" checked={confirmed} onChange={e => setConfirmed(e.target.checked)} /> I verified the manual transfer was completed</label>
        <button className="btn secondary" disabled={busy || !confirmed || !referenceId.trim()}
          onClick={() => void action({ action: 'complete', key: t.id, reference: referenceId, confirmation: 'manual_transfer' })}>Record completion</button>
      </>}
      {['pending','under_review','approved','processing'].includes(t.refund_status) &&
        <button className="btn secondary" disabled={busy} onClick={() => {
          const why = window.prompt('Reason for rejection or failure')
          if (why?.trim()) void action({ action: t.refund_status === 'processing' ? 'fail' : 'reject', key: t.id, reason: why })
        }}>{t.refund_status === 'processing' ? 'Record failure' : 'Reject refund'}</button>}
    </div>)}
    {revealed && <p role="status">{revealed} <button onClick={() => setRevealed('')}>Hide</button></p>}
    {data?.payments.some(p => p.status === 'paid') && <form className="space-y-2" onSubmit={e => {
      e.preventDefault()
      if (!requestKey.current) requestKey.current = crypto.randomUUID()
      void action({ action: 'request', amount: Math.round(Number(amount) * 100), key: requestKey.current, reason })
    }}>
      <label>Refund amount (₹) <input required type="number" min=".01" step=".01" value={amount} onChange={e => setAmount(e.target.value)} /></label>
      <label>Eligibility reason <input required maxLength={500} value={reason} onChange={e => setReason(e.target.value)} /></label>
      <button className="btn secondary" disabled={busy}>Request refund review</button>
    </form>}
    {!!data?.audit.length && <details><summary>Refund audit history</summary>
      <ul>{data.audit.map((a,i) => <li key={i}>{a.action} · {new Date(a.created_at).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })}</li>)}</ul>
    </details>}
  </section>
}

'use client'

import * as Dialog from '@radix-ui/react-dialog'
import Link from 'next/link'
import { AlertTriangle, Download, Trash2 } from 'lucide-react'
import { useRef, useState, type FormEvent } from 'react'
import type { SupabaseClient } from '@supabase/supabase-js'
import { adminFetch, formatInr } from './admin-types'
import { BusyLabel } from '@/components/loading'
import { addBusinessMonths, businessDay, validOrderFilters, type OrderDeletionFilters } from '@/lib/order-deletion-filters'
import type { ServiceAreaRecord } from '@/lib/platform-types'
import { useCallback, useEffect } from 'react'
import './order-deletion.css'

type Impact = { value: number; active: number; delivered: number; cancelled: number; history: number;
  deliveries: number; financial: number; reviews: number; support: number; oldest?: string; latest?: string }
type Preview = { id: string; total: number; impact: Impact; mode: 'ids' | 'filter' | 'all';
  detail?: { reference: string; customer: string; status: string; payment: string; date: string } }
type Progress = { status: string; processed: number; total: number; cleanupPending?: number | null }
type Target = { mode: 'ids' | 'filter' | 'all'; ids?: string[]; filters?: OrderDeletionFilters }
const endpoint = '/api/admin/orders/deletion'

export function useOrderDeletion(supabase: SupabaseClient, onSaved: () => Promise<void>, notify: (s: string) => void) {
  const [open, setOpen] = useState(false)
  const [preview, setPreview] = useState<Preview | null>(null)
  const [progress, setProgress] = useState<Progress | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [confirmation, setConfirmation] = useState('')
  const [reauth, setReauth] = useState(false)
  const [reason, setReason] = useState('')
  const lock = useRef(false)
  const safe = useRef<HTMLButtonElement>(null)

  async function prepare(target: Target, show = true): Promise<Preview | null> {
    if (lock.current) return null
    lock.current = true; setBusy(true); setError(''); setProgress(null); setPreview(null)
    setConfirmation(''); setReauth(false); setReason('')
    if (show) setOpen(true)
    try {
      const result = await adminFetch<Preview>(supabase, endpoint, {
        method: 'POST', body: JSON.stringify({ action: 'preview', ...target }),
      })
      setPreview(result)
      return result
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Preview unavailable.'
      setError(message); if (!show) notify(message)
      return null
    } finally { lock.current = false; setBusy(false) }
  }
  async function runJob(id: string) {
    for (;;) {
      const result = await adminFetch<Progress>(supabase, endpoint, {
        method: 'POST', body: JSON.stringify({ action: 'run', job: id }),
      })
      setProgress(result)
      if (result.status !== 'running') {
        await onSaved()
        if (result.status === 'completed') {
          notify((result.total === 1 ? 'Order deleted permanently.' : result.total + ' orders deleted successfully.') +
            (result.cleanupPending ? ' File cleanup is pending.' : result.cleanupPending === null ? ' File cleanup status is unavailable.' : ''))
          setOpen(false)
        } else setError('Deletion stopped. Some orders may already have been removed. Review a new preview.')
        return
      }
    }
  }
  async function confirm() {
    if (!preview || lock.current || (preview.mode === 'all' && confirmation !== 'DELETE ALL ORDERS')) return
    lock.current = true; setBusy(true); setError('')
    let started = false
    try {
      await adminFetch(supabase, endpoint, { method: 'POST', body: JSON.stringify({
        action: 'start', job: preview.id, confirmation: preview.mode === 'all' ? confirmation : 'DELETE',
      }) })
      started = true
      setProgress({ status: 'running', processed: 0, total: preview.total })
      await runJob(preview.id)
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Connection lost. Check the job before retrying.'
      setError(message)
      if (message.includes('Recent sign-in')) setReauth(true)
      if (started) await onSaved()
    } finally { lock.current = false; setBusy(false) }
  }
  async function resume(id: string) {
    if (lock.current) return
    lock.current = true; setBusy(true); setError(''); setOpen(true); setReauth(false); setProgress(null)
    try {
      const job = await adminFetch<Preview & Progress>(supabase, endpoint + '?job=' + id, { signal: new AbortController().signal })
      setPreview(job); setProgress(job)
      if (job.status === 'running') await runJob(id)
      else setError('This request is ' + job.status + '.')
    } catch { setError('Unable to resume. Check the request status before retrying.') }
    finally { lock.current = false; setBusy(false) }
  }
  async function signInAgain(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const password = String(new FormData(event.currentTarget).get('password'))
    const { data } = await supabase.auth.getUser()
    if (!data.user?.email) return setError('Sign in again to continue.')
    const result = await supabase.auth.signInWithPassword({ email: data.user.email, password })
    if (result.error || result.data.user?.id !== data.user.id) return setError('Could not verify your password.')
    setReauth(false); setError('Identity verified. Confirm the deletion to continue.')
  }
  const modal = <Dialog.Root open={open} onOpenChange={value => { if (!lock.current) setOpen(value) }}>
    <Dialog.Portal>
      <Dialog.Overlay className="delete-overlay" />
      <Dialog.Content className="delete-dialog" onPointerDownOutside={e => e.preventDefault()}
        onEscapeKeyDown={e => { if (lock.current) e.preventDefault() }}
        onOpenAutoFocus={e => { e.preventDefault(); safe.current?.focus() }}>
        <div className="delete-warning"><AlertTriangle size={23} /></div>
        <Dialog.Title>{preview?.mode === 'all' ? 'Delete all orders permanently?' :
          preview?.total === 1 ? 'Permanently delete this order?' : 'Delete orders permanently?'}</Dialog.Title>
        <Dialog.Description>This order history and its eligible associated records will be permanently removed. This action cannot be undone.</Dialog.Description>
        {preview?.detail && <div className="delete-impact">
          <span>Order ID <strong>{preview.detail.reference}</strong></span>
          <span>Customer <strong>{preview.detail.customer || 'Customer'}</strong></span>
          <span>Status <strong>{preview.detail.status}</strong></span>
          <span>Payment <strong>{preview.detail.payment}</strong></span>
          <span>Date <strong>{new Date(preview.detail.date).toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata' })}</strong></span>
        </div>}
        {preview && <div className="delete-impact">
          <span>Orders <strong>{preview.total}</strong></span>
          <span>Total value <strong>{formatInr(preview.impact.value)}</strong></span>
          <span>Delivered <strong>{preview.impact.delivered}</strong></span>
          <span>Cancelled <strong>{preview.impact.cancelled}</strong></span>
          <span>Active orders <strong>{preview.impact.active}</strong></span>
          <span>History records <strong>{preview.impact.history}</strong></span>
          <span>Active deliveries <strong>{preview.impact.deliveries}</strong></span>
          <span>Financial records retained <strong>{preview.impact.financial}</strong></span>
          <span>Reviews / support retained <strong>{preview.impact.reviews} / {preview.impact.support}</strong></span>
        </div>}
        {preview && <p className="delete-note">Payments, refunds, cash obligations and financial balances are retained for reconciliation. Prepared stock is not replenished.</p>}
        {preview?.mode === 'all' && !progress && <label>Type DELETE ALL ORDERS
          <input value={confirmation} onChange={e => setConfirmation(e.target.value)} autoComplete="off" /></label>}
        {reauth && <form onSubmit={signInAgain} className="delete-reauth">
          <label>Confirm your account password<input name="password" type="password" autoComplete="current-password" required /></label>
          <button className="btn secondary">Verify identity</button>
          <p>For Google sign-in, sign out and sign in again before creating a new preview.</p>
        </form>}
        {progress && <p role="status">Deleted {progress.processed} of {progress.total} orders.</p>}
        {busy && !preview && <p role="status">Preparing preview…</p>}
        {error && <p role="alert">{error}</p>}
        <div className="delete-actions">
          {preview && !progress && <a className="btn secondary" href={endpoint + '?job=' + preview.id + '&export=1'}
            onClick={e => { e.preventDefault(); void exportPreview(supabase, preview.id).catch(() => setError('Export failed.')) }}>
            <Download size={16} /> Export</a>}
          <Dialog.Close ref={safe} className="btn secondary" disabled={busy}>Cancel</Dialog.Close>
          {preview && progress?.status === 'running' && !busy &&
            <button className="btn" onClick={() => void resume(preview.id)}>Resume deletion</button>}
          {preview && !progress && <button className="delete-danger" disabled={busy || reauth ||
            (preview.mode === 'all' && confirmation !== 'DELETE ALL ORDERS')} onClick={() => void confirm()}>
            <BusyLabel busy={busy}><Trash2 size={16} /> {preview.total === 1 ? 'Delete permanently' : 'Delete ' + preview.total + ' orders permanently'}</BusyLabel>
          </button>}
        </div>
      </Dialog.Content>
    </Dialog.Portal>
  </Dialog.Root>
  return { prepare, resume, modal, busy, showPreview: () => { if (preview) setOpen(true) } }
}

async function exportPreview(supabase: SupabaseClient, id: string) {
  const session = (await supabase.auth.getSession()).data.session
  if (!session) throw Error()
  const response = await fetch(endpoint + '?job=' + id + '&export=1', {
    headers: { Authorization: 'Bearer ' + session.access_token }, cache: 'no-store',
  })
  if (!response.ok) throw Error()
  const url = URL.createObjectURL(await response.blob())
  const link = document.createElement('a')
  link.href = url; link.download = 'order-deletion-preview.csv'; link.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

const statuses = ['pending_payment','confirmed','procurement_pending','procured','preparing','packed',
  'assigned','out_for_delivery','delivered','delivery_failed','cancelled']
const payments = ['pending','authorized','paid','failed','expired','partially_refunded','refunded']

export function OrderFilterFields({ zones, onApply }: {
  zones: ServiceAreaRecord[]; onApply: (f: OrderDeletionFilters) => void
}) {
  const [preset, setPreset] = useState('')
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const [before, setBefore] = useState('')
  const [error, setError] = useState('')
  function choose(value: string) {
    setPreset(value); setFrom(''); setTo(''); setBefore(''); setError('')
    const today = businessDay()
    if (value === 'today') { setFrom(today); setTo(today) }
    if (value === 'yesterday') { setFrom(businessDay(-1)); setTo(businessDay(-1)) }
    if (value === '7' || value === '30') { setFrom(businessDay(1 - Number(value))); setTo(today) }
    if (value === '3m' || value === '6m') { setFrom(addBusinessMonths(today, value === '3m' ? -3 : -6)); setTo(today) }
    if (value === 'year') {
      const year = Number(today.slice(0, 4)) - 1
      setFrom(year + '-01-01'); setTo(year + '-12-31')
    }
  }
  function apply(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const fields = new FormData(e.currentTarget)
    const f: OrderDeletionFilters = {}
    for (const key of ['status','paymentStatus','method','customer','partner','zone','order'] as const) {
      const value = String(fields.get(key) ?? '').trim()
      if (value) f[key] = value
    }
    if (from) f.from = from
    if (to) f.to = to
    if (before) f.before = before
    if (!Object.keys(f).length || !validOrderFilters(f) || (preset === 'before' && !before) ||
      (preset === 'custom' && (!from || !to))) return setError('Enter a valid, non-empty filter.')
    setError(''); onApply(f)
  }
  return <form className="admin-form-grid" onSubmit={apply}>
    <label>Date range <select value={preset} onChange={e => choose(e.target.value)}>
      <option value="">Any date</option><option value="today">Today</option><option value="yesterday">Yesterday</option>
      <option value="7">Last 7 days</option><option value="30">Last 30 days</option>
      <option value="3m">Last 3 months</option><option value="6m">Last 6 months</option>
      <option value="year">Last year</option><option value="before">Older than</option><option value="custom">Custom range</option>
    </select></label>
    {preset === 'custom' && <><label>From <input type="date" value={from} onChange={e => setFrom(e.target.value)} required /></label>
      <label>To <input type="date" value={to} onChange={e => setTo(e.target.value)} required /></label></>}
    {preset === 'before' && <label>Older than <input type="date" value={before} onChange={e => setBefore(e.target.value)} required /></label>}
    <label>Order status <select name="status"><option value="">Any</option>{statuses.map(s => <option key={s} value={s}>{s.replaceAll('_',' ')}</option>)}</select></label>
    <label>Payment status <select name="paymentStatus"><option value="">Any</option>{payments.map(s => <option key={s} value={s}>{s.replaceAll('_',' ')}</option>)}</select></label>
    <label>Payment method <select name="method"><option value="">Any</option>{['cod','online','card','upi','wallet'].map(s => <option key={s}>{s}</option>)}</select></label>
    <label>Customer ID <input name="customer" placeholder="Customer UUID" /></label>
    <label>Delivery partner ID <input name="partner" placeholder="Partner UUID" /></label>
    <label>Delivery zone <select name="zone"><option value="">Any</option>{zones.map(z => <option key={z.id} value={z.id}>{z.name}</option>)}</select></label>
    <label>Order ID <input name="order" placeholder="Reference or UUID" /></label>
    <button className="btn secondary" type="submit">Apply filters</button>
    {error && <p role="alert">{error}</p>}
  </form>
}

export function OrderDataManagement({ supabase, zones, notify }: {
  supabase: SupabaseClient; zones: ServiceAreaRecord[]; notify: (s: string) => void
}) {
  const [stats, setStats] = useState<{ total: number; active: number; delivered: number; cancelled: number;
    history: number; oldest: string | null; latest: string | null } | null>(null)
  const [running, setRunning] = useState<Array<{ id: string; status: string; processed: number; total: number; error?: string }>>([])
  const [error, setError] = useState('')
  const refresh = useCallback(async () => {
    try {
      const result = await adminFetch<{ stats: NonNullable<typeof stats>; running: typeof running }>(supabase, endpoint,
        { signal: new AbortController().signal })
      setStats(result.stats); setRunning(result.running); setError('')
    } catch { setError('Unable to load order statistics.') }
  }, [supabase])
  useEffect(() => {
    const timer = setTimeout(() => void refresh(), 0)
    return () => clearTimeout(timer)
  }, [refresh])
  const deletion = useOrderDeletion(supabase, refresh, notify)
  return <section className="delete-zone">
    <h2>Data Management</h2><h3>Order Data Management</h3>
    <p>Super Admin Danger Zone. Preview the exact targets before confirming permanent deletion.</p>
    {stats && <div className="delete-impact">
      {Object.entries({ 'Total orders': stats.total, Active: stats.active, Delivered: stats.delivered,
        Cancelled: stats.cancelled, 'History records': stats.history,
        Oldest: stats.oldest?.slice(0, 10) ?? '—', Latest: stats.latest?.slice(0, 10) ?? '—' }).map(([k,v]) =>
        <span key={k}>{k} <strong>{v}</strong></span>)}
    </div>}
    {error && <p role="alert">{error}</p>}
    <div className="delete-actions">
      <Link className="btn secondary" href="/admin/orders">Select orders in Orders Management</Link>
      <button className="delete-danger" disabled={deletion.busy} onClick={() => void deletion.prepare({ mode: 'filter', filters: { status: 'delivered' } })}>Delete completed orders</button>
      <button className="delete-danger" disabled={deletion.busy} onClick={() => void deletion.prepare({ mode: 'filter', filters: { status: 'cancelled' } })}>Delete cancelled orders</button>
      <button className="delete-danger" disabled={deletion.busy} onClick={() => void deletion.prepare({ mode: 'all' })}>Delete all order history</button>
    </div>
    <details><summary>Delete orders by date range or filters</summary>
      <OrderFilterFields zones={zones} onApply={filters => void deletion.prepare({ mode: 'filter', filters })} />
    </details>
    {running.map(job => <p key={job.id}>Deletion {job.status} {job.processed} / {job.total} {job.error}{' '}
      {job.status === 'running' && <button className="btn secondary" onClick={() => void deletion.resume(job.id)}>View progress</button>}</p>)}
    {deletion.modal}
  </section>
}

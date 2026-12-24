'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { Activity, AlertTriangle, Banknote, CalendarDays, ClipboardList, Package, Plus, ShoppingCart, Truck } from 'lucide-react'
import type { SupabaseClient } from '@supabase/supabase-js'
import { adminFetch, formatInr } from '@/components/admin/admin-types'
import { dashboardRange, datePresets, kolkataDate, statusTone, validDashboardRange, type DashboardSummary, type DatePreset } from '@/lib/admin-dashboard'
export function StatusBadge({ status }: { status: string }) {
  return <span className={'admin-badge ' + statusTone(status)}>{status.replaceAll('_',' ')}</span>
}

export function DashboardOverview({ supabase, navigate, refreshKey, onUpdated }: {
  supabase: SupabaseClient; navigate: (section: string) => void; refreshKey: number; onUpdated: (date: Date) => void
}) {
  const [preset, setPreset] = useState<DatePreset>('Last 7 days')
  const [from, setFrom] = useState(kolkataDate)
  const [to, setTo] = useState(kolkataDate)
  const [range, setRange] = useState(() => dashboardRange('Last 7 days', '', ''))
  const [summary, setSummary] = useState<DashboardSummary | null>(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [retry, setRetry] = useState(0)
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>
    const refresh = () => {
      clearTimeout(timer)
      timer = setTimeout(() => setRetry(n => n + 1), 300)
    }
    const channel = supabase.channel('admin-overview')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'orders' }, refresh)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'product_variants' }, refresh)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'products' }, refresh)
      .subscribe()
    return () => { clearTimeout(timer); void supabase.removeChannel(channel) }
  }, [supabase])
  useEffect(() => {
    const controller = new AbortController()
    let active = true
    const load = async () => {
      setBusy(true)
      setError('')
      try {
        const result = await adminFetch<DashboardSummary>(supabase,
          '/api/admin/dashboard?' + new URLSearchParams(range), { signal: controller.signal })
        if (active) { setSummary(result); onUpdated(new Date()) }
      } catch (err) {
        if (active) setError(err instanceof Error ? err.message : 'Unable to load overview.')
      } finally { if (active) setBusy(false) }
    }
    void load()
    return () => { active = false; controller.abort() }
  }, [supabase, range, refreshKey, retry, onUpdated])
  function applyPreset(value: DatePreset) {
    setPreset(value)
    if (value !== 'Custom range') setRange(dashboardRange(value, from, to))
  }
  const max = Math.max(1, ...(summary?.daily.map(d => d.revenue) ?? []))
  return <div className="admin-overview" aria-busy={busy}>
    <div className="admin-overview-toolbar">
      <div><h2>Operations overview</h2><p>Sales, fulfillment and inventory at a glance.</p></div>
      <label className="admin-date-select"><CalendarDays size={16} />
        <select value={preset} onChange={e => applyPreset(e.target.value as DatePreset)} aria-label="Dashboard date range">
          {datePresets.map(p => <option key={p}>{p}</option>)}
        </select>
      </label>
    </div>
    {preset === 'Custom range' && <form className="admin-range-form" onSubmit={e => {
      e.preventDefault()
      if (validDashboardRange(from, to)) setRange(dashboardRange('Custom range', from, to))
      else setError('Choose a valid range of up to one year.')
    }}>
      <label>From <input type="date" required value={from} onChange={e => setFrom(e.target.value)} /></label>
      <label>To <input type="date" required value={to} onChange={e => setTo(e.target.value)} /></label>
      <button className="btn primary">Apply range</button>
    </form>}
    {error && <div className="notice" role="alert">{error} <button onClick={() => setRetry(n => n + 1)}>Retry</button></div>}
    {!summary && !error && <div className="admin-metrics">{[0,1,2,3].map(n => <div className="admin-skeleton" key={n} />)}</div>}
    {summary && <>
      <div className="admin-metrics">
        {[
          { label: 'Revenue', value: formatInr(summary.paidPaise + summary.authorizedPaise), icon: Banknote,
            detail: 'Paid ' + formatInr(summary.paidPaise) + ' · Authorized ' + formatInr(summary.authorizedPaise) },
          { label: 'Total orders', value: summary.orders.toLocaleString('en-IN'), icon: ShoppingCart, detail: 'In selected period' },
          { label: 'Pending orders', value: summary.pending.toLocaleString('en-IN'), icon: ClipboardList, detail: 'Awaiting fulfillment' },
          { label: "Tomorrow’s deliveries", value: summary.tomorrow.toLocaleString('en-IN'), icon: Truck, detail: 'Scheduled for tomorrow' },
        ].map(({label,value,icon: Icon,detail}) => <article key={label}>
          <div className="admin-metric-label">{label}<Icon size={18} /></div><strong>{value}</strong><small>{detail}</small>
        </article>)}
      </div>
      <div className="admin-overview-grid">
        <section className="admin-surface">
          <h2>Sales overview</h2><p className="admin-muted">Paid and authorized order value by day</p>
          {summary.daily.length ? <div className="admin-chart" role="img" aria-label="Daily sales in Indian rupees">
            {summary.daily.map(d => <div className="admin-chart-column" key={d.day} title={d.day + ' · ' + formatInr(d.revenue)}>
              <span style={{ height: Math.max(2, d.revenue / max * 100) + '%' }} />
              <small>{d.day.slice(5)}</small>
            </div>)}
          </div> : <p className="admin-empty">No sales in this period.</p>}
        </section>
        <section className="admin-surface"><h2>Order status</h2>
          {summary.status.length ? <div className="admin-status-list">{summary.status.map(s =>
            <div key={s.status}><StatusBadge status={s.status} /><strong>{s.count.toLocaleString('en-IN')}</strong></div>)}</div>
            : <p className="admin-empty">No orders in this period.</p>}
        </section>
        <section className="admin-surface">
          <div className="admin-section-heading"><h2>Recent orders</h2><button onClick={() => navigate('orders')}>View all</button></div>
          <div className="table-scroller"><table><thead><tr><th>Reference</th><th>Delivery</th><th>Order</th><th>Payment</th><th>Total</th></tr></thead>
            <tbody>{summary.recent.map(o => <tr key={o.id}><td><Link href={'/admin/orders?reference=' + encodeURIComponent(o.reference)}>{o.reference}</Link></td>
              <td>{o.delivery_date}</td><td><StatusBadge status={o.status} /></td><td><StatusBadge status={o.payment_status} /></td><td>{formatInr(o.total_paise)}</td></tr>)}</tbody>
          </table></div>
          {!summary.recent.length && <p className="admin-empty">No orders in this period.</p>}
        </section>
        <section className="admin-surface">
          <div className="admin-section-heading"><h2><AlertTriangle size={17} /> Inventory alerts</h2><button onClick={() => navigate('inventory')}>Manage</button></div>
          {summary.stockAlerts.length ? <div className="admin-status-list">{summary.stockAlerts.map(p =>
            <div key={p.id}><span>{p.name?.en ?? p.id}</span><StatusBadge status="pending" /><strong>{(p.grams / 1000).toLocaleString('en-IN')} kg</strong></div>)}</div>
            : <p className="admin-empty">No low stock alerts.</p>}
        </section>
      </div>
      <div className="admin-facts">
        {[['Active products',summary.products],['Registered customers',summary.customers],['Low stock',summary.lowStock],
          ['Service areas',summary.serviceAreas],['Pending refunds',summary.pendingRefunds]].map(([label,value]) =>
          <div key={label}><small>{label}</small><strong>{value.toLocaleString('en-IN')}</strong></div>)}
      </div>
      <section className="admin-surface"><h2>Quick actions</h2><div className="admin-quick-actions">
        <Link href="/admin/products?create=1"><Plus size={16} /> Add Product</Link>
        <button onClick={() => navigate('inventory')}><Package size={16} /> Update Stock</button>
        <button onClick={() => navigate('orders')}><ClipboardList size={16} /> Manage Orders</button>
        <button onClick={() => navigate('delivery')}><Truck size={16} /> Manage Delivery</button>
        <Link href="/admin/offers?create=coupon"><Activity size={16} /> Create Offer</Link>
      </div></section>
    </>}
  </div>
}

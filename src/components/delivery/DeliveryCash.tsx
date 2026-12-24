'use client'
import { useState } from 'react'
import { Banknote } from 'lucide-react'
import { dayKey, money, type DeliveryRow } from './delivery-model'
import type { DeliveryAction } from './DeliveryOrderDetails'

export default function DeliveryCash({ rows, t, act, busy, language, now }: {
  rows: DeliveryRow[]; t: (s: string) => string; act: DeliveryAction; busy: boolean; language: string; now?: Date
}) {
  const [period, setPeriod] = useState('Last 7 days')
  const [custom, setCustom] = useState('')
  const key = (offset: number) => dayKey(new Date((now?.getTime() ?? 0) + offset * 86400000))
  const cash = rows.filter(r => r.cash)
  const sum = (states: string[]) => cash.reduce((n, r) => n + (r.cash && states.includes(r.cash.state) ? r.cash.amount : 0), 0)
  const today = cash.reduce((n, r) => n + (r.cash?.received && dayKey(new Date(r.cash.received)) === key(0) ? r.cash.amount : 0), 0)
  const visible = cash.filter(r => {
    if (period === 'All') return true
    if (!r.cash?.received) return false
    const d = dayKey(new Date(r.cash.received))
    if (period === 'Today') return d === key(0)
    if (period === 'Yesterday') return d === key(-1)
    if (period === 'Custom date') return !!custom && d === custom
    return d >= key(-6) && d <= key(0)
  }).sort((a, b) => (b.cash?.received ?? '').localeCompare(a.cash?.received ?? ''))
  const outstanding = sum(['collected', 'submitted', 'disputed'])
  const metrics = [
    ['Cash collected today', today], ['Cash submitted', sum(['submitted'])],
    ['Pending settlement', sum(['collected', 'submitted', 'disputed'])], ['Cash confirmed', sum(['confirmed'])],
  ] as const
  return <>
    <section className="dw-cash-hero"><span><Banknote size={21}/> {t('COD outstanding')}</span><strong>{money(outstanding)}</strong></section>
    <div className="dw-cash-grid">{metrics.map(([label, value]) =>
      <div className="dw-panel" key={label}><small>{t(label)}</small><strong>{money(value)}</strong></div>)}</div>
    <section className="dw-panel dw-list-panel"><h2>{t('Cash activity')}</h2>
      <div className="dw-filters">{['Today', 'Yesterday', 'Last 7 days', 'Custom date', 'All'].map(p =>
        <button key={p} className={period === p ? 'is-active' : ''} onClick={() => setPeriod(p)}>{t(p)}</button>)}</div>
      {period === 'Custom date' && <input type="date" value={custom} onChange={e => setCustom(e.target.value)} aria-label={t('Custom date')}/>}
      <div className="dw-list">{visible.length ? visible.map(r => <div className="dw-cash-row" key={r.id}>
        <div><strong>{r.reference}</strong><small>COD · {money(r.cash?.amount ?? 0)} · {t(r.cash?.state ?? '')}</small>
          <small>{r.cash?.received ? new Date(r.cash.received).toLocaleDateString(language === 'bn' ? 'bn-IN' : 'en-IN', { timeZone: 'Asia/Kolkata' }) : '—'}</small></div>
        {r.cash?.state === 'collected' && <button className="dw-secondary" disabled={busy} onClick={() => void act('submit', r).catch(() => {})}>{t('Submit receipt')}</button>}
      </div>) : <p className="dw-empty">{t('No cash records')}</p>}</div>
    </section>
  </>
}

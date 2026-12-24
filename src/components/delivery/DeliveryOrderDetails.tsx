'use client'
import { useState } from 'react'
import { Phone, Navigation, Package, MapPin } from 'lucide-react'
import { startNavigation } from '@/lib/map-config'
import { PartnerMap } from '@/components/map/DeliveryTracking'
import Camera from './Camera'
import DeliveryDialog from './DeliveryDialog'
import { activeOrder, money, eventLabel, type DeliveryData, type DeliveryRow } from './delivery-model'

export type DeliveryAction = (op: string, row?: DeliveryRow, extra?: object, file?: Blob) => Promise<Record<string, unknown>>
export default function DeliveryOrderDetails({ row: r, t, act, busy, close, events }: {
  row: DeliveryRow; t: (s: string) => string; act: DeliveryAction; busy: boolean; close: () => void; events: DeliveryData['events']
}) {
  const [form, setForm] = useState<'verify' | 'cash' | 'issue' | null>(null)
  const [value, setValue] = useState('')
  const [localError, setError] = useState('')
  const open = (f: 'verify' | 'cash' | 'issue') => { setValue(''); setError(''); setForm(f) }
  async function run(op: string, extra: object = {}) {
    try { await act(op, r, extra); setForm(null) } catch (e) { setError(e instanceof Error ? e.message : t('Retry')) }
  }
  async function submit(e: React.FormEvent) {
    e.preventDefault()
    if (form === 'cash') {
      const amount = Math.round(Number(value) * 100)
      if (!value.trim() || !Number.isSafeInteger(amount) || amount !== r.due) { setError(t('Actual cash received (₹)') + ' · ' + money(r.due)); return }
      await run('cash', { amount })
    } else if (form && value.trim()) await run(form, form === 'verify' ? { code: value.trim() } : { note: value.trim() })
  }
  const next = r.stage === 'assigned' ? ['accept', 'Accept order'] :
    r.stage === 'accepted' ? ['pickup', 'Confirm pickup'] :
    r.stage === 'picked' ? ['start', 'Start delivery'] :
    r.stage === 'moving' ? ['arrive', 'Confirm arrival'] : null
  const cashValid = !r.cash || (r.cash.amount === r.due && ['collected', 'submitted', 'confirmed'].includes(r.cash.state))
  return <DeliveryDialog variant="details" title={t('Order details')} closeLabel={t('Close')} onClose={close}>
    <div className="dw-detail">
      <div className="dw-detail-title"><strong>{r.reference}</strong><span className="dw-badge">{t(r.stage)}</span></div>
      <p>{r.date} {r.slot && ' · ' + r.slot}</p>
      {activeOrder(r) && r.address && <section>
        <h3><MapPin size={18}/> {t('Delivery address')}</h3>
        {r.customerName && <strong>{r.customerName}</strong>}<p>{r.address}</p>
        {r.instructions && <p>{r.instructions}</p>}
        <div className="dw-actions">
          {r.phone && <a className="dw-secondary" href={'tel:' + r.phone}><Phone size={16}/> {t('Call')}</a>}
          <button className="dw-secondary" onClick={() => startNavigation(r.latitude, r.longitude, r.address || '')}><Navigation size={16}/> {t('Open navigation')}</button>
        </div>
        {typeof r.latitude === 'number' && typeof r.longitude === 'number' &&
          <PartnerMap key={r.id + r.stage} order={r.id} latitude={r.latitude} longitude={r.longitude} moving={r.stage === 'moving'}/>}
      </section>}
      <section><h3><Package size={18}/> {t('Order items')}</h3>
        {r.items.map((i, n) => <p key={n}>{i.qty} × {i.name} · {i.grams}g · {i.cut}</p>)}
      </section>
      <section><h3>{t('Payment')}</h3><p>{r.cash ? money(r.cash.amount) + ' · ' + r.cash.state : r.due === 0 ? t('Paid online') : r.due > 0 ? 'COD · ' + money(r.due) : t('Not available')}</p></section>
      {!!events?.some(e => e.reference === r.reference) && <section><h3>{t('Recent activity')}</h3>
        {events.filter(e => e.reference === r.reference).map(e => <p key={e.id}>{t(eventLabel(e.kind))} · {new Date(e.at).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })}</p>)}</section>}
      {r.stage === 'arrived' && <Camera key={r.attempt} proof={r.proof} translate={t}
        reserve={async op => { const result = await act(op, r); return String(result.revision) }}
        upload={async (revision, file, kind, condition, note) => { await act('save', r, { revision, kind, condition, note }, file) }}/>}
      {localError && !form && <p role="alert">{localError}</p>}
      <div className="dw-actions">
        {next && <button className="dw-primary" disabled={busy} onClick={() => void run(next[0])}>{t(next[1])}</button>}
        {r.stage === 'arrived' && r.proof && r.due >= 0 && cashValid &&
          (!r.verified ? <button className="dw-primary" disabled={busy} onClick={() => open('verify')}>{t('Verify delivery code')}</button> :
            r.due > 0 && !r.cash ? <button className="dw-primary" disabled={busy} onClick={() => open('cash')}>{t('Record cash received')}</button> :
              <button className="dw-primary" disabled={busy} onClick={() => void run('finish')}>{t('Confirm handed over')}</button>)}
        {activeOrder(r) && <button className="dw-secondary" disabled={busy} onClick={() => open('issue')}>{t('Report issue')}</button>}
      </div>
    </div>
    {form && <DeliveryDialog title={t(form === 'verify' ? 'Delivery code' : form === 'cash' ? 'Record cash received' : 'Report issue')} closeLabel={t('Close')} onClose={() => setForm(null)}>
      <form className="dw-form" onSubmit={submit}>
        <label>{t(form === 'verify' ? 'Delivery code' : form === 'cash' ? 'Actual cash received (₹)' : 'Describe the issue')}
          <input autoFocus required value={value} onChange={e => setValue(e.target.value)}
            type={form === 'cash' ? 'number' : 'text'} step={form === 'cash' ? '0.01' : undefined}
            maxLength={form === 'issue' ? 500 : 100} autoComplete="off"/></label>
        {localError && <p role="alert">{localError}</p>}
        <button className="dw-primary" disabled={busy}>{t('Confirm')}</button>
      </form>
    </DeliveryDialog>}
  </DeliveryDialog>
}

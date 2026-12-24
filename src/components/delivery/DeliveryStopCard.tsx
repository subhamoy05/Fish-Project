'use client'
import { MapPin, Clock, Package, Banknote, ArrowRight } from 'lucide-react'
import { money, type DeliveryRow } from './delivery-model'

export default function DeliveryStopCard({ row: r, t, open }: {
  row: DeliveryRow; t: (key: string) => string; open: () => void
}) {
  const state = r.stage === 'assigned' ? 'New assignment' : r.stage === 'accepted' ? 'Ready for pickup' :
    r.stage === 'moving' ? 'Out for delivery' : 'In progress'
  return <div className="dw-stop-card">
    <div className="dw-detail-title"><strong>{r.reference}</strong><span className="dw-badge">{t(state)}</span></div>
    {r.customerName && <strong>{r.customerName}</strong>}
    <p><MapPin size={17}/> <span>{r.address || r.area || '—'}</span></p>
    <p><Clock size={17}/> <span>{r.date} {r.slot}</span></p>
    <p><Package size={17}/> <span>{r.items.reduce((n, i) => n + i.qty, 0)} {t('Packs')}</span></p>
    <p><Banknote size={17}/> <span>{r.due === 0 ? t('Paid online') : r.due > 0 ? 'COD · ' + money(r.due) : t('Not available')}</span></p>
    {r.instructions && <p>{r.instructions}</p>}
    <button className="dw-primary" onClick={open}>{t('Open details')} <ArrowRight size={16}/></button>
  </div>
}

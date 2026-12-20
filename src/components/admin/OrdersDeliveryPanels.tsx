'use client'

import Operations from '@/components/delivery/Operations'
import dynamic from 'next/dynamic'
import { useState, useEffect } from 'react'
import type { FormEvent } from 'react'
import type { SupabaseClient } from '@supabase/supabase-js'
import { Download, Printer } from 'lucide-react'
import type {
  DeliveryCapacityOverrideRecord,
  DeliveryClosureRecord,
  DeliveryLocalityRecord,
  OperatingSettingsConfig,
  ServiceAreaRecord,
} from '../../lib/platform-types'
import { adminFetch, formatInr, type AdminOrder } from './admin-types'

const OrderMap = dynamic(() => import('../map/MapPreview'), {ssr:false})
const BoundaryMap = dynamic(() => import('./AdminBoundaryMap'), {ssr:false})

const ORDER_STATUSES = [
  'pending_payment',
  'confirmed',
  'procurement_pending',
  'procured',
  'preparing',
  'packed',
  'assigned',
  'out_for_delivery',
  'delivered',
  'delivery_failed',
  'cancelled',
]

const PAYMENT_STATUSES = [
  'pending',
  'authorized',
  'paid',
  'failed',
  'expired',
  'partially_refunded',
  'refunded',
]

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']

export function OrderPanel({
  supabase,
  orders, zones, partnersOnly=false,
  onSaved,
  notify,
}: {
  supabase: SupabaseClient
  zones: ServiceAreaRecord[]
  partnersOnly?:boolean
  orders: AdminOrder[]
  onSaved: () => Promise<void>
  notify: (msg: string) => void
}) {
  const [query, setQuery] = useState('')
  const [statusFilter, setStatusFilter] = useState('')
  const [dateFilter, setDateFilter] = useState('')
  const [selected, setSelected] = useState<AdminOrder | null>(null)
  const [busyId, setBusyId] = useState('')
  const [error, setError] = useState('')

  const [partners,setPartners] = useState<Array<{id:string;name:string;phone:string;assigned_zone_ids:string[];is_active:boolean;capacity?:number}>>([])
  useEffect(() => {
    adminFetch<{partners:typeof partners}>(supabase,'/api/admin/delivery-partners').then(result=>setPartners(result.partners)).catch(err=>setError(err.message))
  },[supabase])
  const [editingPartner,setEditingPartner] = useState('')
  const partner = partners.find(p=>p.id===editingPartner)
  const [savingPartner,setSavingPartner]=useState(false)
  const [partnerMessage,setPartnerMessage]=useState('')
  const [existingId,setExistingId]=useState('')
  async function savePartner(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if(savingPartner)return
    setSavingPartner(true)
    setPartnerMessage('')
    const fields=new FormData(event.currentTarget)
    setError('')
    try {
      const saved=await adminFetch<{message?:string}>(supabase,'/api/admin/delivery-partners',{method:'POST',body:JSON.stringify({
        action:partner ? 'edit_partner':'create_partner',deliveryPartnerId:partner?.id,
        capacity:Number(fields.get('capacity'))||null,name:fields.get('name'),phone:fields.get('phone'),active:fields.has('active'),
        email:fields.get('email'),userId:existingId.trim(),assignedZoneIds:fields.getAll('zone'),
      })})
      setPartnerMessage(saved.message??'Partner updated.')
      setExistingId('')
      const result=await adminFetch<{partners:typeof partners}>(supabase,'/api/admin/delivery-partners')
      setPartners(result.partners);setEditingPartner('');notify('Delivery partner saved')
      event.target instanceof HTMLFormElement && event.target.reset()
    } catch(err){setError(err instanceof TypeError?'Connection lost. Check Partners before retrying.':err instanceof Error ? err.message:'Unable to save partner')} finally{setSavingPartner(false)}
  }
  const visible = orders.filter(o => {
    const q = query.trim().toLowerCase()
    const matchQ =
      !q ||
      [o.reference, o.customer?.full_name ?? '', o.customer?.mobile_e164 ?? '', o.serviceArea?.pin ?? '', o.serviceArea?.name ?? '']
        .join(' ')
        .toLowerCase()
        .includes(q)
    const matchStatus = !statusFilter || o.status === statusFilter
    const matchDate = !dateFilter || o.deliveryDate === dateFilter
    return matchQ && matchStatus && matchDate
  })

  async function updateOrder(orderId: string, payload: { status?: string; paymentStatus?: string; note?: string }) {
    setBusyId(orderId)
    setError('')
    try {
      await adminFetch(supabase, `/api/admin/orders/${orderId}`, {
        method: 'PATCH',
        body: JSON.stringify(payload),
      })
      notify('Order updated')
      await onSaved()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Order update failed.')
    } finally {
      setBusyId('')
    }
  }

  function exportCsv() {
    const headers = ['Reference', 'Delivery Date', 'Customer', 'Mobile', 'Area', 'PIN', 'Items', 'Total INR', 'Status', 'Payment']
    const rows = visible.map(o => [
      o.reference,
      o.deliveryDate,
      o.customer?.full_name ?? '',
      o.customer?.mobile_e164 ?? '',
      o.serviceArea?.name ?? o.address?.locality ?? '',
      o.serviceArea?.pin ?? o.address?.pin ?? '',
      (o.items ?? []).map(i => `${i.product?.name?.en ?? 'Fish'} ${i.grossGrams}g x${i.quantity}`).join('; '),
      (o.totalPaise / 100).toFixed(2),
      o.status,
      o.paymentStatus,
    ])
    const csv = '\ufeff' + [headers, ...rows].map(r => r.map(v => `"${String(v).replaceAll('"', '""')}"`).join(',')).join('\r\n')
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }))
    const a = document.createElement('a')
    a.href = url
    a.download = 'rojfresh-orders.csv'
    a.click()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
  }

  const partnerForm = (
      <details open={partnersOnly}>
        <summary>Delivery partners</summary>
        <label>Partner <select disabled={savingPartner} value={editingPartner} onChange={e=>{setEditingPartner(e.target.value);setExistingId("");setError("");setPartnerMessage("")}}>
          <option value="">Create delivery account</option>
          {partners.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}
        </select></label>
        {partner && <p>{orders.filter(o=>o.deliveryPartnerId===partner.id && o.status==='delivered').length} completed · {orders.filter(o=>o.deliveryPartnerId===partner.id && o.status==='delivery_failed').length} failed among loaded orders</p>}
        <form key={editingPartner} onSubmit={savePartner} className="admin-form-grid">
          <label>Name<input name="name" required defaultValue={partner?.name}/></label>
          <label>Mobile<input name="phone" type="tel" required defaultValue={partner?.phone}/></label>
          {!partner && <><label>Email<input name="email" type="email" required/></label>
            <label>Existing verified user ID (leave empty to invite)<input name="userId" value={existingId} onChange={e=>setExistingId(e.target.value)}/></label></>}
          <label>Daily capacity (optional)<input name="capacity" min="1" type="number" defaultValue={partner?.capacity??""}/></label>
          <fieldset><legend>Delivery zones (leave empty for all)</legend>
            {zones.filter(z=>z.active && !z.archived).map(z=><label key={z.id}><input type="checkbox" name="zone" value={z.id}
              defaultChecked={partner?.assigned_zone_ids.includes(z.id)}/>{z.name}</label>)}</fieldset>
          {partner && <label><input name="active" type="checkbox" defaultChecked={partner.is_active}/>Active</label>}
          <button disabled={savingPartner} className="btn primary" type="submit">{partner?savingPartner?'Saving…':'Save partner':existingId.trim()?savingPartner?'Linking…':'Link existing account':savingPartner?'Sending invitation…':'Send invitation'}</button>
        </form>
        {partnerMessage&&<p role="status" style={{color:'#006e61'}}>{partnerMessage}</p>}
        {error&&<p role="alert" style={{color:'#9b291c'}}>{error}</p>}
      </details>
  )
  if(partnersOnly)return partnerForm
  return (
    <div className="form-card delivery-print">
      {partnerForm}

      <div className="admin-filters delivery-print-hide">
        <label className="field">
          Search orders
          <input
            type="search"
            placeholder="Reference, customer, phone, PIN"
            value={query}
            onChange={e => setQuery(e.target.value)}
          />
        </label>
        <label className="field">
          Status
          <select value={statusFilter} onChange={e => setStatusFilter(e.target.value)}>
            <option value="">All statuses</option>
            {ORDER_STATUSES.map(s => (
              <option key={s} value={s}>
                {s.replaceAll('_', ' ')}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          Delivery date
          <input type="date" value={dateFilter} onChange={e => setDateFilter(e.target.value)} />
        </label>
        <button type="button" className="btn secondary" onClick={() => window.print()}>
          <Printer size={16} /> Print
        </button>
        <button type="button" className="btn secondary" onClick={exportCsv}>
          <Download size={16} /> CSV
        </button>
      </div>
      {error && (
        <p className="notice" role="alert">
          {error}
        </p>
      )}
      {selected && (
        <div className="form-card" style={{ marginBottom: 14 }}>
          <div className="panel-head">
            <h3>Order {selected.reference}</h3><Operations review={selected.id} admin/>
            {typeof selected.latitude==='number' && typeof selected.longitude==='number' &&
              <OrderMap latitude={selected.latitude} longitude={selected.longitude} />}
            {selected.status==='packed' && <label>Assign delivery partner
              <select defaultValue="" onChange={async event=>{
                const deliveryPartnerId=event.target.value
                if(!deliveryPartnerId) return
                try {
                  await adminFetch(supabase,'/api/admin/delivery-partners',{method:'POST',body:JSON.stringify({action:'assign_order',orderId:selected.id,deliveryPartnerId})})
                  notify('Delivery assigned'); setSelected(null); await onSaved()
                } catch(err){setError(err instanceof Error ? err.message : 'Assignment failed')}
              }}>
                <option value="">Choose a partner</option>
                {partners.filter(p=>p.is_active).map(p=><option key={p.id} value={p.id}>{p.name}</option>)}
              </select>
            </label>}

            <button type="button" className="btn secondary" onClick={() => setSelected(null)}>
              Close
            </button>
          </div>
          <p>
            <strong>{selected.customer?.full_name || 'Customer'}</strong> · {selected.customer?.mobile_e164} · Delivery{' '}
            {selected.deliveryDate}
          </p>
          <p>
            {selected.address?.address_line} ({selected.address?.locality} · {selected.address?.pin})
          </p>
          <ul>
            {(selected.items ?? []).map(item => (
              <li key={item.id}>
                {item.product?.name?.en ?? 'Fish'} · {item.grossGrams}g × {item.quantity} ({item.preparation?.label ?? item.preparation?.code}) —{' '}
                {formatInr(item.unitPricePaise * item.quantity)}
              </li>
            ))}
          </ul>
          <p>
            Subtotal {formatInr(selected.subtotalPaise)} · Discount -{formatInr(selected.discountPaise)} · Delivery{' '}
            {formatInr(selected.deliveryFeePaise)} · <strong>Total {formatInr(selected.totalPaise)}</strong>
          </p>
        </div>
      )}
      <div className="table-scroller">
        <table>
          <thead>
            <tr>
              <th>Reference</th>
              <th>Customer</th>
              <th>Delivery</th>
              <th>Total</th>
              <th>Order Status</th>
              <th>Payment</th>
              <th>Details</th>
            </tr>
          </thead>
          <tbody>
            {visible.map(o => (
              <tr key={o.id}>
                <td>
                  <strong>{o.reference}</strong>
                  <small>{o.createdAt.slice(0, 10)}</small>
                </td>
                <td>
                  {o.customer?.full_name || 'Customer'}
                  <small>{o.customer?.mobile_e164}</small>
                </td>
                <td>
                  {o.deliveryDate}
                  <small>
                    {o.serviceArea?.name} ({o.serviceArea?.pin})
                  </small>
                </td>
                <td>{formatInr(o.totalPaise)}</td>
                <td>
                  <select
                    aria-label={`Order status for ${o.reference}`}
                    disabled={busyId === o.id}
                    value={o.status}
                    onChange={e => {
                      const next = e.target.value
                      if (next === 'cancelled') {
                        const reason = window.prompt('Enter cancellation reason:')
                        if (!reason?.trim()) return
                        void updateOrder(o.id, { status: next, note: reason.trim() })
                      } else {
                        void updateOrder(o.id, { status: next })
                      }
                    }}
                  >
                    {ORDER_STATUSES.map(s => (
                      <option key={s} value={s}>
                        {s.replaceAll('_', ' ')}
                      </option>
                    ))}
                  </select>
                </td>
                <td>
                  <select
                    aria-label={`Payment status for ${o.reference}`}
                    disabled={busyId === o.id}
                    value={o.paymentStatus}
                    onChange={e => void updateOrder(o.id, { paymentStatus: e.target.value })}
                  >
                    {PAYMENT_STATUSES.map(s => (
                      <option key={s} value={s}>
                        {s.replaceAll('_', ' ')}
                      </option>
                    ))}
                  </select>
                </td>
                <td>
                  <button type="button" className="btn secondary" onClick={() => setSelected(o)}>
                    Inspect
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {!visible.length && <p className="table-empty">No matching orders found.</p>}
      </div>
    </div>
  )
}

export function DeliveryPanel({
  supabase,
  zones,
  localities,
  closures,
  capacityOverrides,
  operating,
  onSaved,
  notify,
}: {
  supabase: SupabaseClient
  zones: ServiceAreaRecord[]
  localities: DeliveryLocalityRecord[]
  closures: DeliveryClosureRecord[]
  capacityOverrides: DeliveryCapacityOverrideRecord[]
  operating: OperatingSettingsConfig
  onSaved: () => Promise<void>
  notify: (msg: string) => void
}) {
  const [tab, setTab] = useState<'zones' | 'localities' | 'schedule' | 'closures' | 'capacity'>('zones')
  const [zoneDraft, setZoneDraft] = useState<Partial<ServiceAreaRecord> | null>(null)
  const [localityDraft, setLocalityDraft] = useState<Partial<DeliveryLocalityRecord> | null>(null)
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)

  async function saveZone(e: FormEvent) {
    e.preventDefault()
    if (!zoneDraft) return
    setSaving(true)
    setError('')
    try {
      await adminFetch(supabase, '/api/admin/delivery', {
        method: 'POST',
        body: JSON.stringify({ kind: 'zone', zone: zoneDraft }),
      })
      notify('Delivery zone saved to Supabase')
      setZoneDraft(null)
      await onSaved()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save zone.')
    } finally {
      setSaving(false)
    }
  }

  async function saveLocality(e: FormEvent) {
    e.preventDefault()
    if (!localityDraft) return
    setSaving(true)
    setError('')
    try {
      await adminFetch(supabase, '/api/admin/delivery', {
        method: 'POST',
        body: JSON.stringify({ kind: 'locality', locality: localityDraft }),
      })
      notify('Locality saved')
      setLocalityDraft(null)
      await onSaved()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save locality.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="delivery-admin">
      <nav className="pills delivery-admin-tabs" aria-label="Delivery tabs">
        {[
          ['zones', 'Delivery Zones & Fees'],
          ['localities', 'Localities'],
          ['schedule', 'Schedule & Cutoffs'],
          ['closures', 'Closures'],
          ['capacity', 'Date Capacity Overrides'],
        ].map(([id, label]) => (
          <button
            type="button"
            key={id}
            className={tab === id ? 'selected' : ''}
            onClick={() => setTab(id as typeof tab)}
          >
            {label}
          </button>
        ))}
      </nav>
      {error && (
        <p className="notice" role="alert">
          {error}
        </p>
      )}

      {tab === 'zones' && (
        <section className="form-card">
          <div className="panel-head">
            <h2>Service Areas &amp; Delivery Charges</h2>
            <button
              type="button"
              className="btn primary"
              onClick={() =>
                setZoneDraft({
                  name: '',
                  pin: '',
                  city: 'Kolkata',
                  state: 'West Bengal',
                  country: 'India',
                  coverage: 'full',
                  active: true,
                  deliveryFeePaise: 2500,
                  minimumOrderPaise: 19900,
                  freeDeliveryAbovePaise: 49900,
                  dailyCapacity: 30,
                })
              }
            >
              Add Delivery Zone
            </button>
          </div>
          {zoneDraft && (
            <form className="form-card" style={{ marginBottom: 14 }} onSubmit={saveZone}>
              <BoundaryMap key={zoneDraft.id ?? 'new'} zoneName={zoneDraft.name || 'Delivery zone'} initialPolygon={zoneDraft.boundaryGeometry}
                onSavePolygon={boundaryGeometry=>setZoneDraft(previous=>({...previous,boundaryGeometry}))} />

              <div className="ops-form-grid">
                <label className="field">
                  Zone Name *
                  <input
                    required
                    value={zoneDraft.name ?? ''}
                    onChange={e => setZoneDraft({ ...zoneDraft, name: e.target.value })}
                  />
                </label>
                <label className="field">
                  6-Digit PIN Code *
                  <input
                    required
                    maxLength={6}
                    value={zoneDraft.pin ?? ''}
                    onChange={e => setZoneDraft({ ...zoneDraft, pin: e.target.value })}
                  />
                </label>
                <label className="field">
                  Delivery Fee (₹)
                  <input
                    type="number"
                    min="0"
                    value={(zoneDraft.deliveryFeePaise ?? 0) / 100}
                    onChange={e =>
                      setZoneDraft({ ...zoneDraft, deliveryFeePaise: Math.round((Number(e.target.value) || 0) * 100) })
                    }
                  />
                </label>
                <label className="field">
                  Minimum Order (₹)
                  <input
                    type="number"
                    min="0"
                    value={(zoneDraft.minimumOrderPaise ?? 0) / 100}
                    onChange={e =>
                      setZoneDraft({ ...zoneDraft, minimumOrderPaise: Math.round((Number(e.target.value) || 0) * 100) })
                    }
                  />
                </label>
                <label className="field">
                  Free Delivery Threshold (₹, blank = none)
                  <input
                    type="number"
                    min="0"
                    value={zoneDraft.freeDeliveryAbovePaise != null ? zoneDraft.freeDeliveryAbovePaise / 100 : ''}
                    onChange={e =>
                      setZoneDraft({
                        ...zoneDraft,
                        freeDeliveryAbovePaise: e.target.value === '' ? null : Math.round(Number(e.target.value) * 100),
                      })
                    }
                  />
                </label>
                <label className="field">
                  Daily Capacity
                  <input
                    type="number"
                    min="1"
                    value={zoneDraft.dailyCapacity ?? 30}
                    onChange={e => setZoneDraft({ ...zoneDraft, dailyCapacity: Number(e.target.value) || 30 })}
                  />
                </label>
                <label className="field">
                  Coverage Mode
                  <select
                    value={zoneDraft.coverage ?? 'localities'}
                    onChange={e => setZoneDraft({ ...zoneDraft, coverage: e.target.value as 'localities' | 'full' })}
                  >
                    <option value="full">Entire PIN Code</option>
                    <option value="localities">Approved Localities Only</option>
                  </select>
                </label>
                <label className="field">
                  Cutoff Override (HH:MM)
                  <input
                    type="time"
                    value={zoneDraft.cutoffTime ?? ''}
                    onChange={e => setZoneDraft({ ...zoneDraft, cutoffTime: e.target.value })}
                  />
                </label>
              </div>
              <label className="toggle">
                <input
                  type="checkbox"
                  checked={zoneDraft.active !== false}
                  onChange={e => setZoneDraft({ ...zoneDraft, active: e.target.checked })}
                />
                Active
              </label>
              <div className="form-actions">
                <button type="button" className="btn secondary" onClick={() => setZoneDraft(null)}>
                  Cancel
                </button>
                <button type="submit" className="btn primary" disabled={saving}>
                  {saving ? 'Saving…' : 'Save Zone'}
                </button>
              </div>
            </form>
          )}
          <div className="table-scroller">
            <table>
              <thead>
                <tr>
                  <th>Zone</th>
                  <th>PIN</th>
                  <th>Coverage</th>
                  <th>Fee / Min / Free</th>
                  <th>Capacity</th>
                  <th>Status</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {zones.map(z => (
                  <tr key={z.id}>
                    <td>{z.name}</td>
                    <td>{z.pin}</td>
                    <td>{z.coverage === 'full' ? 'Entire PIN' : 'Localities'}</td>
                    <td>
                      {formatInr(z.deliveryFeePaise)} / {formatInr(z.minimumOrderPaise)} /{' '}
                      {z.freeDeliveryAbovePaise != null ? formatInr(z.freeDeliveryAbovePaise) : '—'}
                    </td>
                    <td>{z.dailyCapacity}</td>
                    <td>{z.active ? 'Active' : 'Inactive'}</td>
                    <td>
                      <button type="button" className="btn secondary" onClick={() => setZoneDraft(z)}>
                        Edit
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {!zones.length && <p className="table-empty">No service areas configured yet.</p>}
          </div>
        </section>
      )}

      {tab === 'localities' && (
        <section className="form-card">
          <div className="panel-head">
            <h2>Approved Localities</h2>
            <button
              type="button"
              className="btn primary"
              onClick={() =>
                setLocalityDraft({
                  zoneId: zones[0]?.id ?? '',
                  name: '',
                  aliases: [],
                  active: true,
                  verified: true,
                })
              }
            >
              Add Locality
            </button>
          </div>
          {localityDraft && (
            <form className="form-card" style={{ marginBottom: 14 }} onSubmit={saveLocality}>
              <div className="ops-form-grid">
                <label className="field">
                  Zone *
                  <select
                    required
                    value={localityDraft.zoneId ?? ''}
                    onChange={e => setLocalityDraft({ ...localityDraft, zoneId: e.target.value })}
                  >
                    <option value="">Select zone</option>
                    {zones.map(z => (
                      <option key={z.id} value={z.id}>
                        {z.name} ({z.pin})
                      </option>
                    ))}
                  </select>
                </label>
                <label className="field">
                  Locality Name *
                  <input
                    required
                    value={localityDraft.name ?? ''}
                    onChange={e => setLocalityDraft({ ...localityDraft, name: e.target.value })}
                  />
                </label>
              </div>
              <label className="field">
                Aliases (comma-separated)
                <input
                  value={(localityDraft.aliases ?? []).join(', ')}
                  onChange={e =>
                    setLocalityDraft({
                      ...localityDraft,
                      aliases: e.target.value.split(',').map(s => s.trim()),
                    })
                  }
                />
              </label>
              <label className="toggle">
                <input
                  type="checkbox"
                  checked={localityDraft.active !== false}
                  onChange={e => setLocalityDraft({ ...localityDraft, active: e.target.checked })}
                />
                Active
              </label>
              <div className="form-actions">
                <button type="button" className="btn secondary" onClick={() => setLocalityDraft(null)}>
                  Cancel
                </button>
                <button type="submit" className="btn primary" disabled={saving}>
                  Save Locality
                </button>
              </div>
            </form>
          )}
          <div className="table-scroller">
            <table>
              <thead>
                <tr>
                  <th>Locality</th>
                  <th>Zone</th>
                  <th>Aliases</th>
                  <th>Status</th>
                  <th>Action</th>
                </tr>
              </thead>
              <tbody>
                {localities.map(l => (
                  <tr key={l.id}>
                    <td>{l.name}</td>
                    <td>{zones.find(z => z.id === l.zoneId)?.name ?? '—'}</td>
                    <td>{l.aliases.join(', ') || '—'}</td>
                    <td>{l.active ? 'Active' : 'Inactive'}</td>
                    <td>
                      <button type="button" className="btn secondary" onClick={() => setLocalityDraft(l)}>
                        Edit
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {!localities.length && <p className="table-empty">No localities added yet.</p>}
          </div>
        </section>
      )}

      {tab === 'schedule' && (
        <section className="form-card">
          <h2>Delivery Schedule &amp; Cutoffs</h2>
          <form
            onSubmit={async e => {
              e.preventDefault()
              const fd = new FormData(e.currentTarget)
              await adminFetch(supabase, '/api/admin/delivery', {
                method: 'POST',
                body: JSON.stringify({
                  kind: 'schedule',
                  schedule: {
                    cutoff: String(fd.get('cutoff')),
                    deliveryStart: String(fd.get('deliveryStart')),
                    deliveryEnd: String(fd.get('deliveryEnd')),
                    dailyCapacity: Number(fd.get('dailyCapacity')) || 0,
                    weekdays: fd.getAll('weekdays').map(Number),
                    suspended: fd.has('suspended'),
                  },
                }),
              })
              notify('Delivery schedule saved')
              await onSaved()
            }}
          >
            <div className="ops-form-grid">
              <label className="field">
                Default Cutoff (IST)
                <input type="time" name="cutoff" defaultValue={operating.cutoff} required />
              </label>
              <label className="field">
                Delivery Start
                <input type="time" name="deliveryStart" defaultValue={operating.deliveryStart} required />
              </label>
              <label className="field">
                Delivery End
                <input type="time" name="deliveryEnd" defaultValue={operating.deliveryEnd} required />
              </label>
              <label className="field">
                Store-wide Daily Limit (0 = unlimited)
                <input type="number" name="dailyCapacity" min="0" defaultValue={operating.dailyCapacity} />
              </label>
            </div>
            <fieldset>
              <legend>Delivery Weekdays</legend>
              <div className="delivery-weekdays">
                {WEEKDAYS.map((day, idx) => (
                  <label className="toggle" key={day}>
                    <input
                      type="checkbox"
                      name="weekdays"
                      value={idx}
                      defaultChecked={operating.weekdays.includes(idx)}
                    />
                    {day}
                  </label>
                ))}
              </div>
            </fieldset>
            <label className="toggle">
              <input type="checkbox" name="suspended" defaultChecked={operating.suspended} />
              Temporarily suspend all deliveries
            </label>
            <div className="form-actions">
              <button type="submit" className="btn primary">
                Save Schedule
              </button>
            </div>
          </form>
        </section>
      )}

      {tab === 'closures' && (
        <section className="form-card">
          <h2>Delivery Closures</h2>
          <form
            className="ops-form-grid"
            onSubmit={async e => {
              e.preventDefault()
              const fd = new FormData(e.currentTarget)
              await adminFetch(supabase, '/api/admin/delivery', {
                method: 'POST',
                body: JSON.stringify({
                  kind: 'closure',
                  closure: {
                    zoneId: String(fd.get('zoneId') || '') || undefined,
                    start: String(fd.get('start')),
                    end: String(fd.get('end') || fd.get('start')),
                    reason: String(fd.get('reason')),
                  },
                }),
              })
              e.currentTarget.reset()
              notify('Closure saved')
              await onSaved()
            }}
          >
            <label className="field">
              Zone (blank = all zones)
              <select name="zoneId">
                <option value="">All Zones</option>
                {zones.map(z => (
                  <option key={z.id} value={z.id}>
                    {z.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="field">
              Reason
              <input name="reason" required placeholder="Market holiday or weather closure" />
            </label>
            <label className="field">
              Start Date
              <input type="date" name="start" required />
            </label>
            <label className="field">
              End Date
              <input type="date" name="end" />
            </label>
            <div>
              <button type="submit" className="btn primary">
                Add Closure
              </button>
            </div>
          </form>
          <ul className="purchase" style={{ marginTop: 14 }}>
            {closures.map(c => (
              <li key={c.id}>
                <span>
                  {zones.find(z => z.id === c.zoneId)?.name ?? 'All Zones'} · {c.start} to {c.end}
                  <small>{c.reason}</small>
                </span>
                {c.active && (
                  <button
                    type="button"
                    className="btn secondary"
                    onClick={async () => {
                      await adminFetch(supabase, '/api/admin/delivery', {
                        method: 'POST',
                        body: JSON.stringify({ kind: 'closure', closure: { id: c.id, active: false } }),
                      })
                      notify('Closure reopened')
                      await onSaved()
                    }}
                  >
                    Reopen
                  </button>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}

      {tab === 'capacity' && (
        <section className="form-card">
          <h2>Date-Specific Capacity Overrides</h2>
          <form
            className="admin-filters"
            onSubmit={async e => {
              e.preventDefault()
              const fd = new FormData(e.currentTarget)
              await adminFetch(supabase, '/api/admin/delivery', {
                method: 'POST',
                body: JSON.stringify({
                  kind: 'capacity',
                  capacity: {
                    zoneId: String(fd.get('zoneId')),
                    date: String(fd.get('date')),
                    limit: Number(fd.get('limit')),
                  },
                }),
              })
              notify('Capacity override saved')
              await onSaved()
            }}
          >
            <label className="field">
              Zone
              <select name="zoneId" required>
                {zones.map(z => (
                  <option key={z.id} value={z.id}>
                    {z.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="field">
              Date
              <input type="date" name="date" required />
            </label>
            <label className="field">
              Limit
              <input type="number" name="limit" min="0" required />
            </label>
            <button type="submit" className="btn primary">
              Save Override
            </button>
          </form>
          <ul className="purchase" style={{ marginTop: 12 }}>
            {capacityOverrides.map(o => (
              <li key={`${o.zoneId}-${o.date}`}>
                <span>
                  {zones.find(z => z.id === o.zoneId)?.name ?? o.zoneId} · {o.date} — Limit: {o.limit}
                </span>
                <button
                  type="button"
                  className="btn secondary"
                  onClick={async () => {
                    await adminFetch(supabase, '/api/admin/delivery', {
                      method: 'POST',
                      body: JSON.stringify({ kind: 'capacity', capacity: { zoneId: o.zoneId, date: o.date, limit: -1 } }),
                    })
                    notify('Override removed')
                    await onSaved()
                  }}
                >
                  Remove
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  )
}

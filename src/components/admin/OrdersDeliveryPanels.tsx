'use client'
import { Text as LocalizedText } from '@/lib/i18n'

import { BusyLabel } from '@/components/loading'
import { DeliveryPartnerAccountForm } from './DeliveryPartnerAccountForm'
import { PartnerAccessControls } from './PartnerAccessControls'
import { OrderFilterFields, useOrderDeletion } from './OrderDeletion'
import { combinedOrderFilters, orderSearchTerm, type OrderDeletionFilters } from '@/lib/order-deletion-filters'
import * as Dialog from '@radix-ui/react-dialog'
import Operations from '@/components/delivery/Operations'
import dynamic from 'next/dynamic'
import { useState, useEffect } from 'react'
import type { FormEvent } from 'react'
import type { SupabaseClient } from '@supabase/supabase-js'
import { ArrowDown, ArrowUp, ChevronDown, Download, PackageOpen, Printer, Search, SlidersHorizontal, Trash2, Truck } from 'lucide-react'
import './order-workspace.css'
import type {
  DeliveryCapacityOverrideRecord,
  DeliveryClosureRecord,
  DeliveryLocalityRecord,
  OperatingSettingsConfig,
  ServiceAreaRecord,
} from '../../lib/platform-types'
import { adminFetch, formatInr, type AdminOrder } from './admin-types'
import { RefundPanel } from './RefundPanel'
import { statusTone } from '@/lib/admin-dashboard'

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



const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']

export function OrderPanel({
  supabase,
  orders: suppliedOrders, zones, superAdmin=false, partnersOnly=false, remote=false, refreshKey=0,
  onSaved,
  notify,
}: {
  supabase: SupabaseClient
  zones: ServiceAreaRecord[]
  superAdmin?:boolean
  partnersOnly?:boolean
  orders: AdminOrder[]
  remote?: boolean
  refreshKey?: number
  onSaved: () => Promise<void>
  notify: (msg: string) => void
}) {
  const [query, setQuery] = useState(() => typeof window === 'undefined' ? '' : new URLSearchParams(window.location.search).get('reference') ?? '')
  const [statusFilter, setStatusFilter] = useState('')
  const [dateFilter, setDateFilter] = useState('')
  const [selected, setSelected] = useState<string | null>(null)
  const [busyId, setBusyId] = useState('')
  const [error, setError] = useState('')

  const [partners,setPartners] = useState<Array<{id:string;user_id:string|null;name:string;phone:string;assigned_zone_ids:string[];is_active:boolean;capacity?:number}>>([])
  useEffect(() => {
    adminFetch<{partners:typeof partners}>(supabase,'/api/admin/delivery-partners').then(result=>setPartners(result.partners)).catch(err=>setError(err.message))
  },[supabase])
  const [editingPartner,setEditingPartner] = useState('')
  const partner = partners.find(p=>p.id===editingPartner)
  const [savingPartner,setSavingPartner]=useState(false)
  const [partnerMessage,setPartnerMessage]=useState('')
  async function refreshPartners() {
    const result = await adminFetch<{partners: typeof partners}>(supabase, '/api/admin/delivery-partners')
    setPartners(result.partners)
  }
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
        assignedZoneIds:fields.getAll('zone'),
      })})
      setPartnerMessage(saved.message??'Partner updated.')
      const result=await adminFetch<{partners:typeof partners}>(supabase,'/api/admin/delivery-partners')
      setPartners(result.partners);setEditingPartner('');notify('Delivery partner saved')
      event.target instanceof HTMLFormElement && event.target.reset()
    } catch(err){setError(err instanceof TypeError?'Connection lost. Check Partners before retrying.':err instanceof Error ? err.message:'Unable to save partner')} finally{setSavingPartner(false)}
  }
  const [remoteOrders, setRemoteOrders] = useState<AdminOrder[]>([])
  const [remoteTotal, setRemoteTotal] = useState(0)
  const [revision, setRevision] = useState(0)
  const [remoteLoading, setRemoteLoading] = useState(false)
  const [exporting, setExporting] = useState(false)
  const [sort, setSort] = useState('created')
  const [ascending, setAscending] = useState(false)
  async function refreshList() {
    if (remote) setRevision(n => n + 1)
    else await onSaved()
  }
  useEffect(() => {
    if (!remote) return
    let timer: ReturnType<typeof setTimeout>
    const channel = supabase.channel('admin-order-list')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'orders' }, () => {
        clearTimeout(timer)
        timer = setTimeout(() => setRevision(n => n + 1), 300)
      }).subscribe()
    return () => { clearTimeout(timer); void supabase.removeChannel(channel) }
  }, [remote, supabase])
  const [page, setPage] = useState(0)
  const bin = false
  const [advanced, setAdvanced] = useState<OrderDeletionFilters>({})
  const [chosen, setChosen] = useState<Map<string, AdminOrder>>(new Map())
  const [matching, setMatching] = useState<{ id: string; total: number; impact: { value: number } } | null>(null)
  const [membership, setMembership] = useState<{ job: string; ids: Set<string> } | null>(null)
  const [selecting, setSelecting] = useState(false)
  function clearSelection() { setChosen(new Map()); setMatching(null); setSelecting(false) }
  const deletion = useOrderDeletion(supabase, async () => {
    clearSelection(); setSelected(null); await refreshList()
  }, notify)
  function toggleOrder(o: AdminOrder, checked: boolean) {
    if (matching) {
      setMatching(null)
      setChosen(new Map(rows.filter(row => row.id === o.id ? checked :
        membership?.job === matching.id && membership.ids.has(row.id)).map(row => [row.id, row])))
    } else setChosen(previous => { const next = new Map(previous); if (checked) next.set(o.id, o); else next.delete(o.id); return next })
  }
  async function selectMatching() {
    if (query.trim() && !orderSearchTerm(query).trim()) { notify('Enter a valid search term.'); return }
    const filters = combinedOrderFilters(advanced, query, statusFilter, dateFilter)
    const result = await deletion.prepare(Object.keys(filters).length ? { mode: 'filter', filters } : { mode: 'all' }, false)
    if (result) { setChosen(new Map()); setMatching(result) }
  }
  function resetFilters() { setPage(0); setSelected(null); clearSelection() }
  function deleteOne(o: AdminOrder) { clearSelection(); void deletion.prepare({ mode: 'ids', ids: [o.id] }) }
  function deleteButton(o: AdminOrder, label = false) {
    return superAdmin ? <button type="button" className={label ? 'delete-danger' : 'delete-outline'}
      title="Delete permanently" aria-label={'Delete ' + o.reference + ' permanently'} disabled={deletion.busy}
      onClick={() => deleteOne(o)}><Trash2 size={18} />{label && 'Delete permanently'}</button> : null
  }
  useEffect(() => {
    if (!remote) return
    const controller = new AbortController()
    let active = true
    const timer = setTimeout(async () => {
      setRemoteLoading(true)
      try {
        const params = new URLSearchParams({ page: String(page), bin: bin ? '1' : '0', allHistory: superAdmin ? '1' : '0',
          advanced: JSON.stringify(advanced),
          search: query, status: statusFilter, date: dateFilter, sort, direction: ascending ? 'asc' : 'desc' })
        const result = await adminFetch<{ orders: AdminOrder[]; total: number }>(supabase, '/api/admin/orders?' + params, { signal: controller.signal })
        if (active) { setRemoteOrders(result.orders); setRemoteTotal(result.total); setError('') }
      } catch (err) {
        if (active) setError(err instanceof Error ? err.message : 'Unable to load orders.')
      } finally { if (active) setRemoteLoading(false) }
    }, 300)
    return () => { active = false; clearTimeout(timer); controller.abort() }
  }, [remote, supabase, page, bin, query, statusFilter, dateFilter, sort, ascending, revision, refreshKey, advanced, superAdmin])
  const orders = remote ? remoteOrders : suppliedOrders
  const matchingId = matching?.id
  useEffect(() => {
    if (!matchingId) return
    const controller = new AbortController()
    const ids = (remote ? remoteOrders : suppliedOrders).map(o => o.id).slice(0, 100)
    void adminFetch<{ ids: string[] }>(supabase, '/api/admin/orders/deletion', {
      method: 'POST', signal: controller.signal, body: JSON.stringify({ action: 'membership', job: matchingId, ids }),
    }).then(result => {
      if (!controller.signal.aborted) setMembership({ job: matchingId, ids: new Set(result.ids) })
    }).catch(() => { if (!controller.signal.aborted) setMembership(null) })
    return () => controller.abort()
  }, [matchingId, remote, remoteOrders, suppliedOrders, supabase])
  function isChosen(id: string) {
    return matching ? membership?.job === matching.id && membership.ids.has(id) : chosen.has(id)
  }
  const visible = orders.filter((o) => {
    if (remote) return true
    if (!superAdmin && Boolean(o.deletedAt) !== bin) return false
    const q = query.trim().toLowerCase()
    const matchQ =
      !q ||
      [
        o.id,
        o.reference,
        o.customer?.full_name ?? '',
        o.customer?.mobile_e164 ?? '',
        o.serviceArea?.pin ?? '',
        o.serviceArea?.name ?? '',
      ]
        .join(' ')
        .toLowerCase()
        .includes(q)
    const matchStatus = !statusFilter || o.status === statusFilter
    const matchDate = !dateFilter || o.deliveryDate === dateFilter
    return matchQ && matchStatus && matchDate
  })

  if (bin) visible.sort((a, b) => Date.parse(b.deletedAt!) - Date.parse(a.deletedAt!))
  const total = remote ? remoteTotal : visible.length
  const current = Math.min(page, Math.max(0, Math.ceil(total / 25) - 1))
  const rows = remote ? visible : visible.slice(current * 25, current * 25 + 25)
  const eligible = superAdmin ? rows : []
  const selection = [...chosen.values()]
  const details = rows.find((o) => o.id === selected)
  function changePage(next: number) {
    setPage(next)
  }
  async function updateOrder(orderId: string, payload: { status?: string; paymentStatus?: string; note?: string }) {
    setBusyId(orderId)
    setError('')
    try {
      if(payload.status==='cancelled'){
        if(!window.confirm('Confirm cancellation and release eligible stock?')) return
        await adminFetch(supabase, '/api/orders/'+encodeURIComponent(orderId)+'/cancel',{method:'POST',body:JSON.stringify({reason:payload.note,overrideConfirmed:true})})
      } else await adminFetch(supabase, `/api/admin/orders/${orderId}`, {
        method: 'PATCH',
        body: JSON.stringify(payload),
      })
      notify('Order updated')
      await refreshList()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Order update failed.')
    } finally {
      setBusyId('')
    }
  }

  async function exportCsv() {
    if (exporting) return
    setExporting(true)
    setError('')
    const all: AdminOrder[] = remote ? [] : visible
    try {
      if (remote) {
        for (let index = 0; ; index++) {
          const params = new URLSearchParams({ page: String(index), export: '1', bin: bin ? '1' : '0',
            allHistory: superAdmin ? '1' : '0', advanced: JSON.stringify(advanced),
            search: query, status: statusFilter, date: dateFilter, sort, direction: ascending ? 'asc' : 'desc' })
          const result = await adminFetch<{ orders: AdminOrder[]; total: number }>(supabase, '/api/admin/orders?' + params)
          all.push(...result.orders)
          if (!result.orders.length || all.length >= result.total) break
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Export failed.')
      return
    } finally { setExporting(false) }
    const headers = ['Reference', 'Delivery Date', 'Customer', 'Mobile', 'Area', 'PIN', 'Items', 'Total INR', 'Status', 'Payment']
    const rows = all.map(o => [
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
      <details className={partnersOnly ? undefined : 'ow-disclosure ow-partners'} open={partnersOnly}>
        {partnersOnly ? <summary><LocalizedText>Delivery partners</LocalizedText></summary> : <summary><span className="ow-summary-icon"><Truck size={19} /></span><span className="ow-summary-copy">
          <strong>{<LocalizedText>{"Delivery partners"}</LocalizedText>}</strong>
          {!partnersOnly && <small>Manage partner accounts and delivery zones</small>}
        </span><ChevronDown className="ow-chevron" size={18} /></summary>}
        <label>Partner <select disabled={savingPartner} value={editingPartner} onChange={e=>{setEditingPartner(e.target.value);setError("");setPartnerMessage("")}}>
          <option value="">Create delivery account</option>
          {partners.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}
        </select></label>
        {partner && <p>{orders.filter(o=>o.deliveryPartnerId===partner.id && o.status==='delivered').length} completed · {orders.filter(o=>o.deliveryPartnerId===partner.id && o.status==='delivery_failed').length} failed among loaded orders</p>}
        {!partner && <DeliveryPartnerAccountForm supabase={supabase} zones={zones} onSaved={refreshPartners} />}
        {partner && <form key={editingPartner} onSubmit={savePartner} className="admin-form-grid">
          <label>{<LocalizedText>{"Name"}</LocalizedText>}<input name="name" required defaultValue={partner?.name}/></label>
          <label>{<LocalizedText>{"Mobile"}</LocalizedText>}<input name="phone" type="tel" required defaultValue={partner?.phone}/></label>
          <label>Daily capacity (optional)<input name="capacity" min="1" type="number" defaultValue={partner?.capacity??""}/></label>
          <fieldset><legend>Delivery zones (leave empty for all)</legend>
            {zones.filter(z=>z.active && !z.archived).map(z=><label key={z.id}><input type="checkbox" name="zone" value={z.id}
              defaultChecked={partner?.assigned_zone_ids.includes(z.id)}/>{z.name}</label>)}</fieldset>
          <button disabled={savingPartner} className="btn primary" type="submit"><BusyLabel busy={savingPartner}>Save partner</BusyLabel></button>
        </form>}
        {partner && <PartnerAccessControls key={partner.id} supabase={supabase} id={partner.id}
          active={partner.is_active} linked={!!partner.user_id} onSaved={refreshPartners} />}
        {partnerMessage&&<p role="status" style={{color:'#006e61'}}>{partnerMessage}</p>}
        {error&&<p role="alert" style={{color:'#9b291c'}}>{error}</p>}
      </details>
  )
  if (partnersOnly) return partnerForm
  return (
    <div className={'order-workspace delivery-print' + (selecting ? ' delete-selecting' : '')}>
      {deletion.modal}
      <section className="ow-orders-card">
      <header className="ow-card-header"><div><span className="ow-eyebrow">ORDER MANAGEMENT</span>
        <h2>Order list <span className="ow-count">{total.toLocaleString('en-IN')}</span></h2>
        <p>Search, review and manage customer orders.</p></div>
        <div className="ow-header-actions delivery-print-hide">
          <button type="button" className="ow-icon-button" title="Print orders" aria-label="Print orders" onClick={() => window.print()}><Printer size={17} /></button>
          <button type="button" className="ow-button" onClick={() => void exportCsv()} disabled={exporting}><Download size={16} /> {exporting ? 'Exporting…' : 'Export CSV'}</button>
        </div>
      </header>
      <div className="ow-filter-area delivery-print-hide">
        <div className="admin-filters ow-filters">
          <label className="field ow-search">Search orders<span className="ow-input-icon"><Search size={17} aria-hidden="true" />
            <input type="search" placeholder="Reference, customer, phone or PIN" value={query}
              onChange={e => { resetFilters(); setQuery(e.target.value) }} /></span></label>
          <label className="field">Status<select value={statusFilter} onChange={e => {
            resetFilters(); setAdvanced(previous => { const next = { ...previous }; delete next.status; return next }); setStatusFilter(e.target.value)
          }}><option value="">All statuses</option>{ORDER_STATUSES.map(s => <option key={s} value={s}>{s.replaceAll('_', ' ')}</option>)}</select></label>
          <label className="field">Delivery date<input type="date" value={dateFilter} onChange={e => { resetFilters(); setDateFilter(e.target.value) }} /></label>
          {remote && <label className="field">Sort by<select value={sort} onChange={e => { resetFilters(); setSort(e.target.value) }}>
            <option value="created">Created date</option><option value="delivery">Delivery date</option><option value="total">Total</option>
          </select></label>}
          {remote && <button type="button" className="ow-icon-button ow-sort-direction" title={ascending ? 'Sort descending' : 'Sort ascending'}
            aria-label={ascending ? 'Sort descending' : 'Sort ascending'} onClick={() => { resetFilters(); setAscending(!ascending) }}>{ascending ? <ArrowUp size={17} /> : <ArrowDown size={17} />}</button>}
        </div>
        {superAdmin && <details className="ow-advanced"><summary><SlidersHorizontal size={16} /> Advanced filters
          {!!Object.keys(advanced).length && <span className="ow-filter-active">Active</span>}<ChevronDown className="ow-chevron" size={16} /></summary>
          <OrderFilterFields zones={zones} onApply={filters => {
            resetFilters(); setAdvanced(filters); setQuery(''); setStatusFilter(''); setDateFilter('')
          }} />
          {!!Object.keys(advanced).length && <button className="ow-button" onClick={() => { resetFilters(); setAdvanced({}) }}>Clear advanced filters</button>}
        </details>}
      </div>
      {error && (
        <p className="notice" role="alert">
          {error}
        </p>
      )}
      {details && (
        <Dialog.Root
          open
          onOpenChange={(open) => {
            if (!open) setSelected(null)
          }}
        >
          <Dialog.Portal>
            <Dialog.Overlay className="order-shade" />
            <Dialog.Content
              aria-describedby={undefined}
              className="order-confirm order-view"
              style={{ width: 'min(840px,94vw)' }}
            >
              <div className="order-info">
                <div className="order-view-head">
                  <Dialog.Title>{<LocalizedText>{"Order"}</LocalizedText>} {details.reference}</Dialog.Title>
                  {deleteButton(details, true)}
                  <button type="button" className="btn secondary" onClick={() => setSelected(null)}>
                    {<LocalizedText>{"Close"}</LocalizedText>}
                  </button>
                </div>
                {details.status === 'packed' && (
                  <label>
                    {<LocalizedText>{"Assign delivery partner"}</LocalizedText>}
                    <select
                      defaultValue=""
                      onChange={async (event) => {
                        const deliveryPartnerId = event.target.value
                        if (!deliveryPartnerId) return
                        try {
                          await adminFetch(supabase, '/api/admin/delivery-partners', {
                            method: 'POST',
                            body: JSON.stringify({
                              action: 'assign_order',
                              orderId: details.id,
                              deliveryPartnerId,
                            }),
                          })
                          notify('Delivery assigned')
                          setSelected(null)
                          await refreshList()
                        } catch (err) {
                          setError(err instanceof Error ? err.message : 'Assignment failed')
                        }
                      }}
                    >
                      <option value="">{<LocalizedText>{"Choose a partner"}</LocalizedText>}</option>
                      {partners
                        .filter((p) => p.is_active)
                        .map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.name}
                          </option>
                        ))}
                    </select>
                  </label>
                )}

                <p>
                  <strong>{details.customer?.full_name || 'Customer'}</strong> ·{' '}
                  {details.customer?.mobile_e164} · Delivery {details.deliveryDate}
                </p>
                <p>
                  {details.address?.address_line} ({details.address?.locality} ·{' '}
                  {details.address?.pin})
                </p>
                <ul>
                  {(details.items ?? []).map((item) => (
                    <li key={item.id}>
                      {item.product?.name?.en ?? 'Fish'} · {item.grossGrams}g × {item.quantity} (
                      {item.preparation?.label ?? item.preparation?.code}) —{' '}
                      {formatInr(item.unitPricePaise * item.quantity)}
                    </li>
                  ))}
                </ul>
                <p>
                  {<LocalizedText>{"Subtotal"}</LocalizedText>} {formatInr(details.subtotalPaise)} · Discount -
                  {formatInr(details.discountPaise)} · Delivery{' '}
                  {formatInr(details.deliveryFeePaise)} ·{' '}
                  <strong>{<LocalizedText>{"Total"}</LocalizedText>} {formatInr(details.totalPaise)}</strong>
                </p>
                <RefundPanel supabase={supabase} order={details.id} reference={details.reference} onSaved={refreshList} />
                <div className="order-media">
                  <Operations review={details.id} admin />
                </div>
              </div>
            </Dialog.Content>
          </Dialog.Portal>
        </Dialog.Root>
      )}
      {superAdmin && total > 0 && <div className="order-tools ow-selection-tools delivery-print-hide">
        <button className="btn secondary delete-mobile-select" onClick={() => { if (selecting) clearSelection(); else setSelecting(true) }}>
          {selecting ? 'Exit selection' : 'Select orders'}
        </button>
        <button className="btn secondary" disabled={deletion.busy} onClick={() => void selectMatching()}>
          {Object.keys(combinedOrderFilters(advanced, query, statusFilter, dateFilter)).length ? 'Select all matching orders' : 'Select all orders'}
        </button>
      </div>}
      {superAdmin && (!!selection.length || matching) && <div className="delete-toolbar delivery-print-hide">
        <strong>{matching?.total ?? selection.length} orders selected</strong>
        <span>{formatInr(matching?.impact.value ?? selection.reduce((sum, o) => sum + o.totalPaise, 0))}</span>
        <button className="btn secondary" onClick={clearSelection}>Clear selection</button>
        <button className="delete-danger" disabled={deletion.busy} onClick={() => {
          if (matching) deletion.showPreview()
          else void deletion.prepare({ mode: 'ids', ids: selection.map(o => o.id) })
        }}><Trash2 size={16} /> Delete selected</button>
      </div>}
      {remoteLoading && <p className="ow-loading" role="status">Refreshing orders…</p>}
      <div className="table-scroller order-list ow-table">
        {!!rows.length && <table>
          <thead>
            <tr>
              {!!eligible.length && <th className="delete-select-cell" aria-label="Selection">
                <input type="checkbox" aria-label="Select visible orders"
                  checked={eligible.every(o => isChosen(o.id))}
                  ref={el => { if (el) el.indeterminate = eligible.some(o => isChosen(o.id)) && !eligible.every(o => isChosen(o.id)) }}
                  onChange={e => {
                    const checked = e.target.checked
                    if (matching) {
                      setMatching(null)
                      setChosen(new Map(checked ? eligible.map(o => [o.id, o]) : []))
                      return
                    }
                    setChosen(previous => {
                      const next = new Map(previous)
                      for (const o of eligible) { if (checked) next.set(o.id, o); else next.delete(o.id) }
                      return next
                    })
                  }} />
              </th>}
              <th>Reference</th>
              <th>{<LocalizedText>{"Customer"}</LocalizedText>}</th>
              <th>{<LocalizedText>{"Delivery"}</LocalizedText>}</th>
              <th>{<LocalizedText>{"Total"}</LocalizedText>}</th>
              {bin && <th>Deleted</th>}
              <th>{<LocalizedText>{"Order Status"}</LocalizedText>}</th>
              <th>{<LocalizedText>{"Payment"}</LocalizedText>}</th>
              <th>{<LocalizedText>{"Details"}</LocalizedText>}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((o) => (
              <tr key={o.id}>
                {!!eligible.length && (
                  <td className="delete-select-cell">
                    {eligible.includes(o) && (
                      <input
                        type="checkbox"
                        aria-label={'Select ' + o.reference}
                        checked={isChosen(o.id)}
                        onChange={e => toggleOrder(o, e.target.checked)}
                      />
                    )}
                  </td>
                )}
                <td>
                  <strong>{o.reference}</strong>
                  <small>{o.createdAt.slice(0, 10)}</small>
                </td>
                <td>
                  {o.customer?.full_name || 'Customer'}
                  <small>{o.customer?.mobile_e164}</small>
                </td>
                <td data-label="Delivery">
                  {o.deliveryDate}
                  <small>
                    {o.serviceArea?.name} ({o.serviceArea?.pin})
                  </small>
                </td>
                <td data-label="Amount">{formatInr(o.totalPaise)}</td>
                {bin && (
                  <td data-label="Deleted">
                    {new Date(o.deletedAt!).toLocaleString('en-IN')}
                    <small>Deleted by {o.deletedBy || 'Unknown'}</small>
                  </td>
                )}
                <td data-label="Order status">
                  {bin ? (
                    o.status
                  ) : (
                    <select
                      aria-label={`Order status for ${o.reference}`}
                      disabled={busyId === o.id}
                      value={o.status}
                      onChange={(e) => {
                        const next = e.target.value
                        if (next === 'cancelled') {
                          const reason = window.prompt('Enter cancellation reason:')
                          if (!reason?.trim()) return
                          void updateOrder(o.reference, { status: next, note: reason.trim() })
                        } else {
                          void updateOrder(o.id, { status: next })
                        }
                      }}
                    >
                      {ORDER_STATUSES.map((s) => (
                        <option key={s} value={s}>
                          {s.replaceAll('_', ' ')}
                        </option>
                      ))}
                    </select>
                  )}
                </td>
                <td data-label="Payment"><span className={'admin-badge ' + statusTone(o.paymentStatus)}>{o.paymentStatus.replaceAll('_',' ')}</span></td>
                <td>
                  <div className="order-tools">
                    <button
                      type="button"
                      className="btn secondary"
                      onClick={() => setSelected(o.id)}
                    >
                      {<LocalizedText>{"View Order"}</LocalizedText>}
                    </button>
                    {superAdmin && <>
                      <span className="delete-desktop-action">{deleteButton(o)}</span>
                      <details className="delete-mobile-actions"><summary>Actions</summary>{deleteButton(o, true)}</details>
                    </>}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>}
        {!rows.length && !remoteLoading && !error && <div className="ow-empty" role="status">
          <span className="ow-empty-icon"><PackageOpen size={27} strokeWidth={1.6} /></span>
          <h3>{query || statusFilter || dateFilter || Object.keys(advanced).length ? 'No matching orders' : 'No orders yet'}</h3>
          <p>{query || statusFilter || dateFilter || Object.keys(advanced).length
            ? 'Try adjusting your search or filters to find an order.' : 'Customer orders will appear here when they are placed.'}</p>
          {(query || statusFilter || dateFilter || Object.keys(advanced).length > 0) && <button className="ow-button" onClick={() => {
            resetFilters(); setQuery(''); setStatusFilter(''); setDateFilter(''); setAdvanced({})
          }}>Clear filters</button>}
        </div>}
      </div>
      {total > 25 && (
        <div className="order-tools delivery-print-hide">
          <button
            className="btn secondary"
            disabled={!current}
            onClick={() => changePage(current - 1)}
          >
            {<LocalizedText>{"Previous"}</LocalizedText>}
          </button>
          Page {current + 1} of {Math.ceil(total / 25)}
          <button
            className="btn secondary"
            disabled={(current + 1) * 25 >= total}
            onClick={() => changePage(current + 1)}
          >
            {<LocalizedText>{"Next"}</LocalizedText>}
          </button>
        </div>
      )}
      </section>
      {partnerForm}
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
  const [boundaryDirty, setBoundaryDirty] = useState(false)
  const [localityDraft, setLocalityDraft] = useState<Partial<DeliveryLocalityRecord> | null>(null)
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  const [usage, setUsage] = useState<{ day: string; estimatedCredits: number; daily: number; reserved: number } | null>(null)
  const [usageError, setUsageError] = useState('')
  async function loadUsage() {
    setUsageError('')
    try {
      setUsage(await adminFetch(supabase, '/api/admin/delivery'))
    } catch {
      setUsageError('Map usage is unavailable. Check the Geoapify migration.')
    }
  }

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

      <section className="form-card">
        <h2>Map API usage</h2>
        <button type="button" className="btn secondary" onClick={() => void loadUsage()}>Refresh usage</button>
        {usage && <p>{usage.day} UTC · {usage.estimatedCredits} / {usage.daily} estimated credits · {usage.reserved} reserved for staff</p>}
        {usageError && <p role="status">{usageError}</p>}
      </section>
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
            <form className="form-card delivery-zone-editor" onSubmit={saveZone}>
              <div className="zone-section-heading">
                <h3>1. Zone details</h3>
                <p>Enter the area name and the main postal code.</p>
              </div>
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
                    inputMode="numeric"
                    pattern="[0-9]{6}"
                    value={zoneDraft.pin ?? ''}
                    onChange={e => setZoneDraft({ ...zoneDraft, pin: e.target.value })}
                  />
                </label>
                <label className="field">
                  Additional verified PIN codes
                  <input defaultValue={(zoneDraft.supportedPins ?? []).filter(p => p !== zoneDraft.pin).join(', ')}
                    placeholder="e.g. 700110, 700111"
                    onChange={e => setZoneDraft(previous => previous && ({ ...previous,
                      supportedPins: e.target.value.split(',').map(p => p.trim()) }))} />
                </label>
                <label className="field">
                  Locality aliases
                  <input defaultValue={(zoneDraft.aliases ?? []).join(', ')}
                    placeholder="English or Bengali names, separated by commas"
                    onChange={e => setZoneDraft(previous => previous && ({ ...previous,
                      aliases: e.target.value.split(',').map(a => a.trim()) }))} />
                </label>
                <div className="zone-section-heading">
                  <h3>2. Fees and capacity</h3>
                  <p>Set delivery costs and the daily order limit.</p>
                </div>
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
                <div className="zone-section-heading">
                  <h3>3. Coverage settings</h3>
                  <p>Choose which addresses can order from this zone.</p>
                </div>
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
                  Custom cutoff time (optional)
                  <input
                    type="time"
                    value={zoneDraft.cutoffTime ?? ''}
                    onChange={e => setZoneDraft({ ...zoneDraft, cutoffTime: e.target.value })}
                  />
                </label>
              </div>
              <BoundaryMap key={zoneDraft.id ?? 'new'} zoneName={zoneDraft.name || 'Delivery zone'} zoneId={zoneDraft.id} zoneActive={zoneDraft.active !== false && !zoneDraft.archived} zones={zones} initialPolygon={zoneDraft.boundaryGeometry}
                onUnsavedChange={setBoundaryDirty}
                onSavePolygon={boundaryGeometry=>setZoneDraft(previous=>({...previous,boundaryGeometry}))} />
              <label className="toggle">
                <input
                  type="checkbox"
                  checked={zoneDraft.active !== false}
                  onChange={e => setZoneDraft({ ...zoneDraft, active: e.target.checked })}
                />
                {<LocalizedText>{"Active"}</LocalizedText>}
              </label>
              <div className="form-actions">
                <button type="button" className="btn secondary" onClick={() => setZoneDraft(null)}>
                  {<LocalizedText>{"Cancel"}</LocalizedText>}
                </button>
                <button type="submit" className="btn primary" disabled={saving || boundaryDirty}>
                  <BusyLabel busy={saving}>Save Zone</BusyLabel>
                </button>
              </div>
              {boundaryDirty && <p role="status">Save your map changes before saving the zone.</p>}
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
                  <th>{<LocalizedText>{"Status"}</LocalizedText>}</th>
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
                        {<LocalizedText>{"Edit"}</LocalizedText>}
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
                {<LocalizedText>{"Active"}</LocalizedText>}
              </label>
              <div className="form-actions">
                <button type="button" className="btn secondary" onClick={() => setLocalityDraft(null)}>
                  {<LocalizedText>{"Cancel"}</LocalizedText>}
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
                  <th>{<LocalizedText>{"Status"}</LocalizedText>}</th>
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
                        {<LocalizedText>{"Edit"}</LocalizedText>}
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
                  {<LocalizedText>{"Remove"}</LocalizedText>}
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  )
}

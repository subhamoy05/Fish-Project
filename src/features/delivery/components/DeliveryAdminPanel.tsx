import { Text as LocalizedText } from '@/lib/i18n'
import { useState } from 'react'
import type { FormEvent, SetStateAction } from 'react'
import { Link } from '@/components/shared/Link'
import { Download, MapPin, Printer } from 'lucide-react'
import { Overlay } from '@/components/ui/Overlay'
import { activeZone, capacityFor, clockPattern, consumesCapacity, countsForDate, isPin, localitiesFor, shiftDate, validDate, zoneSettings } from '@/delivery'
import type { Closure, DeliveryConfig, Locality, Zone } from '@/delivery'
import { updateDemoOrder } from '@/features/delivery/services/deliveryDemo'
import { dateLabel, delivery, money, statuses, weight, windowLabel } from '@/store'
import type { Order, Settings } from '@/store'

type Props = { config: DeliveryConfig; save: (value: SetStateAction<DeliveryConfig>) => void; orders: Order[]; settings: Settings; saveSettings: (settings: Settings) => void; time: Date; notify: (message: string) => void }
const tabs = ['Overview','Delivery Zones','Localities','Delivery Charges','Delivery Schedule','Delivery Capacity','Delivery Closures','Delivery Orders','Settings']
const weekdays = ['Sun','Mon','Tue','Wed','Thu','Fri','Sat']
const blankZone: Zone = {id:'',name:'',pin:'',city:'Kolkata',state:'West Bengal',country:'India',coverage:'localities',active:true,fee:0,minimum:199,freeAt:null,limit:0}
const string = (data: FormData,key: string) => String(data.get(key) ?? '').trim()
const num = (data: FormData,key: string) => Number(data.get(key))
const cleaned = (value: string) => value.trim().toLocaleLowerCase()
const textCell = (value: unknown) => {
  const plain = String(value ?? '')
  const safe = /^[\s]*[=+@-]|^[\t\r\n]/.test(plain) ? "'" + plain : plain
  return '"' + safe.replaceAll('"','""') + '"'
}
function matchingClosure(closure: Closure,order: Order) {
  return closure.active && order.date >= closure.start && order.date <= closure.end &&
    (!closure.zoneId || closure.zoneId === order.destination?.zoneId) &&
    (!closure.localityId || !order.destination?.localityId || closure.localityId === order.destination.localityId)
}
export function DeliveryAdmin({config,save,orders,settings,saveSettings,time,notify}:Props) {
  const [tab,setTab] = useState(tabs[0])
  const [query,setQuery] = useState('')
  const [filter,setFilter] = useState('')
  const [zoneFilter,setZoneFilter] = useState('')
  const [localityFilter,setLocalityFilter] = useState('')
  const [pinFilter,setPinFilter] = useState('')
  const [paymentFilter,setPaymentFilter] = useState('')
  const [dateFilter,setDateFilter] = useState('')
  const [affected,setAffected] = useState(false)
  const [sort,setSort] = useState('name')
  const [zoneEdit,setZoneEdit] = useState<Zone>()
  const [localityEdit,setLocalityEdit] = useState<Locality>()
  const [confirm,setConfirm] = useState<{title:string;action:()=>void}>()
  const [cancel,setCancel] = useState<Order>()
  const [error,setError] = useState('')
  const [scope,setScope] = useState('')
  const [checked,setChecked] = useState<string[]>([])
  const [closureMode,setClosureMode] = useState('range')
  const today = delivery(time,settings.cutoff).today
  const tomorrow = shiftDate(today,1)
  const zones = config.zones.filter(zone => !zone.archived)
  const active = zones.filter(activeZone)
  const activeLocalityCount = active.reduce((sum,zone) => sum+localitiesFor(config,zone.id).length,0)
  const actualOrders = orders.filter(order => !order.sample)
  const tomorrowOrders = actualOrders.filter(order => order.date === tomorrow && consumesCapacity(order))
  const globalRemaining = settings.capacity ? Math.max(0,settings.capacity-tomorrowOrders.length) : Infinity
  const zoneRemaining = active.reduce((sum,zone) => {
    if (config.closures.some(item => item.active && !item.localityId && (!item.zoneId || item.zoneId === zone.id) && item.start <= tomorrow && item.end >= tomorrow)) return sum
    return sum+Math.max(0,capacityFor(config,zone,tomorrow)-countsForDate(orders,tomorrow,zone.id).zone)
  },0)
  const remaining = !settings.open || config.suspended || settings.holidays?.includes(tomorrow) || !config.weekdays.includes(new Date(tomorrow+'T00:00:00Z').getUTCDay()) ? 0 : Math.min(globalRemaining,zoneRemaining)
  const matchingZones = config.zones.filter(zone => (zone.name+' '+zone.pin).toLowerCase().includes(cleaned(query)) &&
    (!filter ? !zone.archived : filter === 'archived' ? zone.archived : !zone.archived && zone.active === (filter === 'active')))
    .sort((a,b) => sort === 'pin' ? a.pin.localeCompare(b.pin) : sort === 'fee' ? a.fee-b.fee : a.name.localeCompare(b.name))
  const matchingLocalities = config.localities.filter(item => !item.archived && (!zoneFilter || zoneFilter === item.zoneId) &&
    [item.name,...item.aliases].join(' ').toLowerCase().includes(cleaned(query)))
  const matchedOrders = orders.filter(order => !order.sample &&
    (!dateFilter || order.date === dateFilter) && (!zoneFilter || order.destination?.zoneId === zoneFilter) &&
    (!localityFilter || order.destination?.localityId === localityFilter) && (!pinFilter || order.pin === pinFilter.trim()) &&
    (!filter || order.status === filter) && (!paymentFilter || (order.paymentStatus ?? 'Legacy record') === paymentFilter) &&
    (!affected || (!['Delivered','Cancelled'].includes(order.status) && config.closures.some(closure => matchingClosure(closure,order)))))
    .sort((a,b) => (a.destination?.zone ?? a.area ?? '').localeCompare(b.destination?.zone ?? b.area ?? '') || a.date.localeCompare(b.date))
  const go = (view: string) => {setTab(view);setQuery('');setFilter('');setZoneFilter('');setLocalityFilter('');setError('');setChecked([])}
  function patchZone(id:string,changes:Partial<Zone>) { save(previous => ({...previous,zones:previous.zones.map(zone => zone.id === id ? {...zone,...changes} : zone)})) }
  function saveZone(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const data = new FormData(e.currentTarget)
    const draft: Zone = {...zoneEdit!,id:zoneEdit?.id || crypto.randomUUID(),name:string(data,'name'),pin:string(data,'pin'),city:string(data,'city'),state:string(data,'state'),country:string(data,'country'),
      coverage:string(data,'coverage') === 'full' ? 'full' : 'localities',fee:num(data,'fee'),minimum:num(data,'minimum'),freeAt:string(data,'freeAt') ? num(data,'freeAt') : null,
      limit:num(data,'limit'),cutoff:string(data,'cutoff') || undefined,start:string(data,'start') || undefined,end:string(data,'end') || undefined,notes:string(data,'notes'),active:data.has('active')}
    const effective = zoneSettings(settings,draft)
    if (!draft.name || !isPin(draft.pin) || !draft.city || !draft.state || !draft.country || [draft.fee,draft.minimum,draft.freeAt ?? 0,draft.limit].some(value => !Number.isFinite(value) || value < 0) ||
        !Number.isInteger(draft.limit) || !clockPattern.test(effective.cutoff) || (effective.start ?? '06:00') >= (effective.end ?? '10:00') || (effective.end ?? '10:00') > '12:00') {
      setError('Enter a six-digit PIN, valid prices and capacities, and a morning window that ends after it starts.');return
    }
    if (zones.some(item => item.id !== draft.id && item.pin === draft.pin)) {setError('A zone already exists for this PIN code.');return}
    save(previous => ({...previous,zones:zoneEdit?.id ? previous.zones.map(item => item.id === draft.id ? draft : item) : [...previous.zones,draft]}))
    setZoneEdit(undefined);setError('');notify('Delivery zone saved')
  }
  function saveLocality(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const fields = new FormData(e.currentTarget)
    const name = string(fields,'name')
    const zoneId = string(fields,'zone')
    const aliases = [...new Set(string(fields,'aliases').split(',').map(item => item.trim()).filter(Boolean))]
    if (!name || !zones.some(zone => zone.id === zoneId)) {setError('Enter a locality name and choose an existing zone.');return}
    const labels = [name,...aliases].map(cleaned)
    if (config.localities.some(item => item.zoneId === zoneId && !item.archived && item.id !== localityEdit?.id && [item.name,...item.aliases].some(label => labels.includes(cleaned(label))))) {setError('A locality or alias already uses that name in this zone.');return}
    const draft = {id:localityEdit?.id || crypto.randomUUID(),zoneId,name,aliases,active:fields.has('active'),verified:fields.has('verified')}
    save(previous => ({...previous,localities:localityEdit?.id ? previous.localities.map(item => item.id === draft.id ? draft : item) : [...previous.localities,draft]}))
    setLocalityEdit(undefined);setError('');notify('Locality saved')
  }
  function setLocalities(ids:string[],active:boolean,archive=false) {
    save(previous => ({...previous,localities:previous.localities.map(item => ids.includes(item.id) ? {...item,active,...(archive ? {archived:true} : {})} : item)}))
    setChecked([]);notify(archive ? 'Locality archived' : 'Locality availability updated')
  }
  function addClosure(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const form = e.currentTarget
    const fields = new FormData(form)
    const date = string(fields,'start'), end = string(fields,'end') || date, reason = string(fields,'reason')
    const dates = [...new Set(string(fields,'dates').split(/[\n,]+/).map(item=>item.trim()).filter(Boolean))]
    const interval = closureMode === 'list' ? dates.map(day => [day,day]) : [[date,end]]
    const localityId = string(fields,'locality') || undefined
    if (!reason || !interval.length || interval.some(([a,b]) => !validDate(a) || !validDate(b) || a < today || a > b) ||
        (scope && !zones.some(zone => zone.id === scope)) || (localityId && !config.localities.some(item => item.id === localityId && item.zoneId === scope && !item.archived))) {
      setError('Use valid upcoming dates, a matching zone/locality and a closure reason.');return
    }
    const additions:Closure[] = interval.map(([start,end]) => ({id:crypto.randomUUID(),zoneId:scope || undefined,localityId,start,end,reason,active:true}))
    save(previous => ({...previous,closures:[...previous.closures,...additions]}))
    setError('');form.reset();setScope('');notify('Delivery closure saved')
  }
  function exportList() {
    const headers = ['Reference','Date','Zone','Locality','PIN','Customer','Phone','Address','Items','Payment','Amount','Status','Instructions']
    const rows = matchedOrders.map(order => [order.ref,order.date,order.destination?.zone,order.area,order.pin,order.customer,order.phone,
      [order.address,order.landmark,order.destination?.city,order.destination?.state].filter(Boolean).join(', '),order.lines.map(line => line.product.name+' '+weight(line.grams)+' × '+line.qty).join('; '),order.payment,order.total,order.status,order.destination?.address.instructions])
    const url = URL.createObjectURL(new Blob(['\ufeff'+[headers,...rows].map(row => row.map(textCell).join(',')).join('\r\n')],{type:'text/csv;charset=utf-8'}))
    const anchor = document.createElement('a');anchor.href=url;anchor.download='rojfresh-delivery-orders.csv';anchor.click();setTimeout(()=>URL.revokeObjectURL(url),1000)
  }
  const zoneOptions = (items = zones) => items.map(zone => <option value={zone.id} key={zone.id}>{zone.name} · {zone.pin}</option>)
  const localityOptions = (id:string,includeArchived=false) => config.localities.filter(item => (!id || item.zoneId === id) && (includeArchived || !item.archived)).map(item => <option value={item.id} key={item.id}>{item.name}</option>)
  return <section className="delivery-admin" aria-label="Delivery Management">
    <p>Browser demo · Preliminary locality and operating data</p>
    <nav className="pills delivery-admin-tabs" aria-label="Delivery management sections">{tabs.map(item => <button className={tab===item?'selected':''} aria-pressed={tab===item} key={item} onClick={()=>go(item)}>{item}</button>)}</nav>
    {tab === 'Overview' && <div className="metrics delivery-metrics">{([
      ['Total zones',zones.length],['Active zones',active.length],['Inactive zones',zones.length-active.length],['Active localities',activeLocalityCount],
      ['Tomorrow’s orders',tomorrowOrders.length],['Remaining capacity',Number.isFinite(remaining)?remaining:'Unlimited'],
      ['Pending deliveries',actualOrders.filter(order=>consumesCapacity(order)&&order.status!=='Delivered').length],['Completed deliveries',actualOrders.filter(order=>order.status==='Delivered').length],
    ] as const).map(([label,value])=><article key={label}><MapPin size={19}/><small>{label}</small><strong>{value}</strong></article>)}</div>}
    {(tab === 'Delivery Zones' || tab === 'Delivery Charges') && <section className="form-card">
      <div className="admin-filters"><label className="field">Search zones<input type="search" value={query} onChange={e=>setQuery(e.target.value)}/></label><label className="field">{<LocalizedText>{"Status"}</LocalizedText>}<select value={filter} onChange={e=>setFilter(e.target.value)}><option value="">Current zones</option><option value="active">{<LocalizedText>{"Active"}</LocalizedText>}</option><option value="inactive">Inactive</option><option value="archived">Archived</option></select></label><label className="field">Sort by<select value={sort} onChange={e=>setSort(e.target.value)}><option value="name">{<LocalizedText>{"Name"}</LocalizedText>}</option><option value="pin">PIN code</option><option value="fee">{<LocalizedText>{"Delivery fee"}</LocalizedText>}</option></select></label><button className="btn primary" onClick={()=>{setError('');setZoneEdit(blankZone)}}>Add Zone</button></div>
      <div className="table-scroller" tabIndex={0} role="region" aria-label="Delivery zones table"><table><thead><tr>{['Zone','PIN','Localities','Fee','Minimum','Free from','Daily limit','Coverage','Status','Actions'].map(head=><th key={head}>{head}</th>)}</tr></thead><tbody>{matchingZones.map(zone=><tr key={zone.id}><td>{zone.name}</td><td>{zone.pin}</td><td>{config.localities.filter(item=>item.zoneId===zone.id&&!item.archived).length}</td><td>{money(zone.fee)}</td><td>{money(zone.minimum)}</td><td>{zone.freeAt===null?'—':money(zone.freeAt)}</td><td>{zone.limit || 'Unlimited'}</td><td>{zone.coverage==='full'?'Entire PIN':'Selected localities'}</td><td>{zone.archived?'Archived':zone.active?'Active':'Inactive'}</td><td>{!zone.archived && <div className="delivery-row-actions"><button className="btn secondary" onClick={()=>{setError('');setZoneEdit(zone)}} aria-label={'Edit '+zone.name}>{<LocalizedText>{"Edit"}</LocalizedText>}</button><button className="btn secondary" onClick={()=>patchZone(zone.id,{active:!zone.active})}>{zone.active?'Deactivate':'Activate'}</button><button className="btn secondary" onClick={()=>setConfirm({title:'Archive '+zone.name+'?',action:()=>patchZone(zone.id,{active:false,archived:true})})}>Archive</button></div>}</td></tr>)}</tbody></table>{!matchingZones.length && <p>No matching zones.</p>}</div>
    </section>}
    {tab === 'Localities' && <section className="form-card">
      <div className="admin-filters"><label className="field">Search localities<input type="search" value={query} onChange={e=>setQuery(e.target.value)}/></label><label className="field">Zone<select aria-label="Zone" value={zoneFilter} onChange={e=>setZoneFilter(e.target.value)}><option value="">All zones</option>{zoneOptions()}</select></label><button className="btn primary" onClick={()=>{setError('');setLocalityEdit({id:'',zoneId:zoneFilter,name:'',aliases:[],active:true})}}>Add Locality</button></div>
      {!!checked.length && <div className="form-actions"><button className="btn secondary" onClick={()=>setLocalities(checked,true)}>Activate Selected</button><button className="btn secondary" onClick={()=>setLocalities(checked,false)}>Deactivate Selected</button></div>}
      <div className="table-scroller" tabIndex={0} role="region" aria-label="Localities table"><table><thead><tr>{['Select','Locality','Zone','Aliases','Status','Actions'].map(head=><th key={head}>{head}</th>)}</tr></thead><tbody>{matchingLocalities.map(item=><tr key={item.id}><td><input type="checkbox" aria-label={'Select '+item.name} checked={checked.includes(item.id)} onChange={e=>setChecked(prev=>e.target.checked?[...prev,item.id]:prev.filter(id=>id!==item.id))}/></td><td>{item.name}<small>{item.verified?'Verified':'Preliminary'}</small></td><td>{config.zones.find(zone=>zone.id===item.zoneId)?.name}</td><td>{item.aliases.join(', ')||'—'}</td><td>{!active.some(zone=>zone.id===item.zoneId)?'Parent inactive':item.active?'Active':'Inactive'}</td><td><div className="delivery-row-actions"><button className="btn secondary" aria-label={'Edit '+item.name} onClick={()=>{setError('');setLocalityEdit(item)}}>{<LocalizedText>{"Edit"}</LocalizedText>}</button><button className="btn secondary" onClick={()=>setLocalities([item.id],!item.active)}>{item.active?'Deactivate':'Activate'}</button><button className="btn secondary" onClick={()=>setConfirm({title:'Archive '+item.name+'?',action:()=>setLocalities([item.id],false,true)})}>Archive</button></div></td></tr>)}</tbody></table></div>
    </section>}
    {(tab === 'Delivery Schedule' || tab === 'Settings') && <section className="form-card"><h2>Delivery schedule · Asia/Kolkata</h2>
      <form onSubmit={e=>{e.preventDefault();const fields=new FormData(e.currentTarget);const start=string(fields,'start'),end=string(fields,'end'),cutoff=string(fields,'cutoff'),days=fields.getAll('days').map(Number)
        if (!days.length || !clockPattern.test(start) || !clockPattern.test(end) || !clockPattern.test(cutoff) || start>=end || end>'12:00') {setError('Select weekdays and enter a valid morning delivery window.');return}
        saveSettings({...settings,start,end,cutoff,capacity:num(fields,'limit')});save(previous=>({...previous,weekdays:days,suspended:fields.has('suspended')}));setError('');notify('Delivery schedule saved')
      }}><div className="ops-form-grid"><label className="field">Default cutoff<input type="time" name="cutoff" required defaultValue={settings.cutoff}/></label><label className="field">Delivery start<input type="time" name="start" required defaultValue={settings.start??'06:00'}/></label><label className="field">Delivery end<input type="time" name="end" required max="12:00" defaultValue={settings.end??'10:00'}/></label><label className="field">Store-wide daily limit (0 = unlimited)<input type="number" name="limit" min="0" step="1" required defaultValue={settings.capacity??0}/></label></div>
      <fieldset><legend>Delivery weekdays</legend><div className="delivery-weekdays">{weekdays.map((day,i)=><label className="toggle" key={day}><input type="checkbox" name="days" value={i} defaultChecked={config.weekdays.includes(i)}/>{day}</label>)}</div></fieldset>
      <label className="toggle"><input type="checkbox" name="suspended" defaultChecked={config.suspended}/>Temporarily suspend all deliveries</label>
      {error && <p className="notice" role="alert">{error}</p>}<button className="btn primary">Save Schedule</button></form>
    </section>}
    {tab === 'Delivery Capacity' && <section className="form-card"><h2>Date-specific capacity</h2><p>A limit of 0 closes this zone to new orders for the selected date. Change a zone’s standard daily limit under Delivery Zones.</p>
      <form className="admin-filters" onSubmit={e=>{e.preventDefault();const fields=new FormData(e.currentTarget);const zoneId=string(fields,'zone'),date=string(fields,'date'),limit=num(fields,'limit')
        if (!zones.some(zone=>zone.id===zoneId)||!validDate(date)||date<today||!Number.isInteger(limit)||limit<0){setError('Choose a zone and a valid upcoming date and limit.');return}
        save(previous=>({...previous,capacity:[...previous.capacity.filter(item=>item.zoneId!==zoneId||item.date!==date),{zoneId,date,limit}]}));setError('');notify('Date capacity saved')
      }}><label className="field">Zone<select aria-label="Zone" name="zone" required><option value="">Choose zone</option>{zoneOptions()}</select></label><label className="field">Date<input name="date" type="date" required min={today}/></label><label className="field">Maximum orders<input type="number" name="limit" min="0" required step="1"/></label><button className="btn primary">Save Capacity</button></form>
      {error&&<p className="notice" role="alert">{error}</p>}<ul className="purchase">{config.capacity.map(item=><li key={item.zoneId+item.date}><span>{config.zones.find(zone=>zone.id===item.zoneId)?.name} · {dateLabel(item.date)}<small>{countsForDate(orders,item.date,item.zoneId).zone} reserved / {item.limit} maximum</small></span><button className="btn secondary" onClick={()=>save(prev=>({...prev,capacity:prev.capacity.filter(entry=>entry!==item && (entry.zoneId!==item.zoneId||entry.date!==item.date))}))}>Remove Override</button></li>)}</ul>
    </section>}
    {tab === 'Delivery Closures' && <section className="form-card"><h2>Close delivery dates</h2><p>Confirmed orders remain in the delivery list until reviewed.</p>
      <form onSubmit={addClosure}><div className="ops-form-grid"><label className="field">Zone<select aria-label="Zone" value={scope} onChange={e=>setScope(e.target.value)}><option value="">All delivery zones</option>{zoneOptions()}</select></label>{scope&&<label className="field">Locality<select key={scope} name="locality"><option value="">All localities</option>{localityOptions(scope)}</select></label>}
      <label className="field">Date selection<select value={closureMode} onChange={e=>setClosureMode(e.target.value)}><option value="range">Single date or range</option><option value="list">Multiple dates</option></select></label>
      {closureMode==='list'?<label className="field">Dates (YYYY-MM-DD, separated by commas)<textarea name="dates" required rows={2}/></label>:<><label className="field">Start date<input name="start" type="date" required min={today}/></label><label className="field">End date (optional)<input name="end" type="date" min={today}/></label></>}
      <label className="field">Reason<input name="reason" required maxLength={140} placeholder="Holiday or operational reason"/></label></div>
      {error&&<p className="notice" role="alert">{error}</p>}<button className="btn primary">Save Closure</button></form>
      <ul className="purchase">{config.closures.map(item=><li key={item.id}><span>{config.localities.find(loc=>loc.id===item.localityId)?.name||config.zones.find(zone=>zone.id===item.zoneId)?.name||'All zones'} · {item.start} {item.end!==item.start?'– '+item.end:''}<small>{item.reason} · {item.active?'Closed':'Reopened'}</small></span>{item.active&&<div className="delivery-row-actions"><button className="btn secondary" onClick={()=>{go('Delivery Orders');setAffected(true)}}>Review Affected Orders</button><button className="btn secondary" onClick={()=>save(prev=>({...prev,closures:prev.closures.map(entry=>entry.id===item.id?{...entry,active:false}:entry)}))}>Reopen</button></div>}</li>)}</ul>
    </section>}
    {tab === 'Delivery Orders' && <section className="form-card delivery-print">
      <div className="admin-filters delivery-print-hide"><label className="field">{<LocalizedText>{"Delivery date"}</LocalizedText>}<input type="date" value={dateFilter} onChange={e=>setDateFilter(e.target.value)}/></label><label className="field">Zone<select aria-label="Zone" value={zoneFilter} onChange={e=>{setZoneFilter(e.target.value);setLocalityFilter('')}}><option value="">All zones</option>{zoneOptions(config.zones)}</select></label><label className="field">Locality<select value={localityFilter} onChange={e=>setLocalityFilter(e.target.value)}><option value="">All localities</option>{localityOptions(zoneFilter,true)}</select></label>
      <label className="field">PIN code<input value={pinFilter} inputMode="numeric" onChange={e=>setPinFilter(e.target.value)}/></label><label className="field">Order status<select value={filter} onChange={e=>setFilter(e.target.value)}><option value="">{<LocalizedText>{"All statuses"}</LocalizedText>}</option>{statuses.map(status=><option key={status}>{status}</option>)}</select></label><label className="field">{<LocalizedText>{"Payment status"}</LocalizedText>}<select value={paymentFilter} onChange={e=>setPaymentFilter(e.target.value)}><option value="">All payment statuses</option>{['Due at delivery','Simulated','Legacy record'].map(status=><option key={status}>{status}</option>)}</select></label>
      <label className="toggle"><input type="checkbox" checked={affected} onChange={e=>setAffected(e.target.checked)}/>Affected by closures</label><button className="btn secondary" onClick={()=>window.print()}><Printer size={16}/> Print List</button><button className="btn secondary" onClick={exportList}><Download size={16}/> Export CSV</button></div>
      <h2>Delivery list</h2><p>{matchedOrders.length} matching demo orders</p><div className="table-scroller" tabIndex={0} role="region" aria-label="Delivery orders table"><table><thead><tr>{['Order / Date','Zone / Address','Customer / Phone','Fish & Quantity','Payment / Total','Status'].map(head=><th key={head}>{head}</th>)}</tr></thead><tbody>{matchedOrders.map(order=><tr key={order.ref}><td><Link to={'/order/'+order.ref}>{order.ref}</Link><small>{dateLabel(order.date)} · {order.window}</small></td><td>{order.destination?.zone??order.area??'Legacy address'}<small>{[order.address,order.area,order.landmark,order.destination?.city,order.destination?.state,order.pin].filter(Boolean).join(', ')}</small><small>{order.destination?.address.instructions}</small></td><td>{order.customer}<small>{order.phone}</small></td><td>{order.lines.map(line=><small key={line.id}>{line.product.name} · {weight(line.grams)} × {line.qty} · {line.cut}</small>)}</td><td>{money(order.total)}<small>{order.payment} · {order.paymentStatus??'Legacy record'}</small></td><td>{order.status}<small>{order.cancellationReason}</small>{!['Delivered','Cancelled'].includes(order.status)&&<div className="delivery-row-actions delivery-print-hide"><select aria-label={'Delivery status for '+order.ref} value={order.status} onChange={e=>void updateDemoOrder(order.ref,e.target.value).then(()=>notify('Delivery status updated'))}>{statuses.filter(status=>status!=='Cancelled').map(status=><option key={status}>{status}</option>)}</select><button className="btn secondary" onClick={()=>setCancel(order)}>{<LocalizedText>{"Cancel Order"}</LocalizedText>}</button></div>}</td></tr>)}</tbody></table></div>
    </section>}
    {zoneEdit&&<Overlay title={zoneEdit.id?'Edit Delivery Zone':'Add Delivery Zone'} onClose={()=>{setZoneEdit(undefined);setError('')}} variant="location"><form onSubmit={saveZone}><div className="ops-form-grid">
      {([['name','Zone name'],['pin','PIN code'],['city','City'],['state','State'],['country','Country']] as const).map(([key,label])=><label className="field" key={key}>{label}<input name={key} required maxLength={key==='pin'?6:80} inputMode={key==='pin'?'numeric':undefined} defaultValue={zoneEdit[key]}/></label>)}
      <label className="field">Coverage<select name="coverage" defaultValue={zoneEdit.coverage}><option value="localities">Selected Localities Only</option><option value="full">Entire PIN Code</option></select></label>
      {([['fee','Delivery fee (₹)'],['minimum','Minimum order (₹)'],['freeAt','Free delivery threshold (optional)'],['limit','Daily order limit (0 = unlimited)']] as const).map(([key,label])=><label className="field" key={key}>{label}<input type="number" name={key} min="0" step={key==='limit'?'1':'0.01'} required={key!=='freeAt'} defaultValue={zoneEdit[key]??''}/></label>)}
      {([['cutoff','Override cutoff'],['start','Override start time'],['end','Override end time']] as const).map(([key,label])=><label className="field" key={key}>{label}<input name={key} type="time" defaultValue={zoneEdit[key]??''}/></label>)}</div>
      <p>Blank time fields use the default schedule · {windowLabel(settings)}</p><label className="field">Internal notes<textarea name="notes" defaultValue={zoneEdit.notes} maxLength={300} rows={2}/></label><label className="toggle"><input name="active" type="checkbox" defaultChecked={zoneEdit.active}/>{<LocalizedText>{"Active"}</LocalizedText>}</label>{error&&<p className="notice" role="alert">{error}</p>}<button className="btn primary">Save Zone</button></form></Overlay>}
    {localityEdit&&<Overlay title={localityEdit.id?'Edit Locality':'Add Locality'} onClose={()=>{setLocalityEdit(undefined);setError('')}} variant="location"><form onSubmit={saveLocality}><label className="field">Zone<select aria-label="Zone" name="zone" required defaultValue={localityEdit.zoneId} disabled={!!localityEdit.id}><option value="">Choose zone</option>{zoneOptions(localityEdit.id ? config.zones : zones)}</select></label>{localityEdit.id && <input type="hidden" name="zone" value={localityEdit.zoneId}/>}<label className="field">Locality name<input name="name" required defaultValue={localityEdit.name} maxLength={100}/></label><label className="field">Aliases (comma-separated)<input name="aliases" defaultValue={localityEdit.aliases.join(', ')} maxLength={250}/></label><label className="toggle"><input name="active" type="checkbox" defaultChecked={localityEdit.active}/>{<LocalizedText>{"Active"}</LocalizedText>}</label><label className="toggle"><input name="verified" type="checkbox" defaultChecked={!!localityEdit.verified}/>Verified by administrator</label>{error&&<p className="notice" role="alert">{error}</p>}<button className="btn primary">Save Locality</button></form></Overlay>}
    {confirm&&<Overlay title={confirm.title} onClose={()=>setConfirm(undefined)}><p>Existing orders retain their delivery address. New orders will use the updated coverage.</p><button className="btn primary" onClick={()=>{confirm.action();setConfirm(undefined)}}>Confirm Archive</button></Overlay>}
    {cancel&&<Overlay title={'Cancel '+cancel.ref+'?'} onClose={()=>setCancel(undefined)}><form onSubmit={e=>{e.preventDefault();const reason=string(new FormData(e.currentTarget),'reason');if(!reason)return;void updateDemoOrder(cancel.ref,'Cancelled',reason).then(()=>{setCancel(undefined);notify('Demo order cancelled and capacity released')})}}><label className="field">Cancellation reason<textarea name="reason" required maxLength={300}/></label><button className="btn primary">Confirm Cancellation</button></form></Overlay>}
  </section>
}

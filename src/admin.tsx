import { DeliveryAdmin } from './delivery-admin'
import { AdminAccess } from './admin-access'
import type { DeliveryConfig } from './delivery'
import type { SetStateAction } from 'react'
import { useState } from 'react'
import { Link } from './components/shared/Link'
import { motion } from 'framer-motion'
import { ChevronDown, Fish, IndianRupee, Package, Truck, Clock3, ReceiptText, Search } from 'lucide-react'
import { groups } from './catalog'
import { dateLabel, delivery, money, statuses, subtotal, windowLabel } from './store'
import type { Order, Product, Settings } from './store'

type Props = {
  products: Product[]; orders: Order[]; settings: Settings; setting: (settings: Settings) => void
  availability: Record<string, boolean>; toggle: (id: string) => void
  reprice: (id: string, price: number) => void; updateOrder: (ref: string, status: string) => void
  time: Date; notify: (message: string) => void
  deliveryConfig: DeliveryConfig; setDeliveryConfig: (next: SetStateAction<DeliveryConfig>) => void
}
const sections = ['Overview','Orders','Products','Categories','Daily Pricing','Purchase List','Deliveries','Delivery Management','Customers','Offers','Store Operations','Reports','Settings']
const isoDay = (day: string, shift: number) => {
  const date = new Date(day + 'T00:00:00Z')
  date.setUTCDate(date.getUTCDate() + shift)
  return date.toISOString().slice(0,10)
}
const orderStatus = (status: string) => status === 'Placed' ? 'Order Confirmed' : status === 'Out for delivery' ? 'Out for Delivery' : status

function OrderTable({ orders, updateOrder }: { orders: Order[]; updateOrder: Props['updateOrder'] }) {
  return <div className="table-scroller" tabIndex={0} role="region" aria-label="Scrollable order table"><table><thead><tr><th>Reference</th><th>Customer</th><th>Products</th><th>Delivery</th><th>Payment</th><th>Total</th><th>Status</th></tr></thead><tbody>{orders.map(order => <tr key={order.ref}><td><Link to={'/order/' + order.ref} aria-label={'View order ' + order.ref}>{order.ref}</Link><small>{order.sample ? 'Sample' : 'Demo'}</small></td><td>{order.customer}</td><td>{order.lines.map(line => line.product.name + ' × ' + line.qty).join(', ')}</td><td>{dateLabel(order.date)}</td><td>{order.payment}</td><td>{money(order.total)}</td><td><select aria-label={'Status for ' + order.ref} value={order.status} onChange={e => updateOrder(order.ref,e.target.value)}>{statuses.map(status => <option value={status} key={status}>{orderStatus(status)}</option>)}</select></td></tr>)}</tbody></table>{!orders.length && <p className="table-empty">No orders match.</p>}</div>
}

export function Admin({ products, orders, settings, setting, availability, toggle, reprice, updateOrder, time, notify, deliveryConfig, setDeliveryConfig }: Props) {
  return <AdminAccess />
  /* legacy implementation retained below temporarily for typed migration compatibility */
  const [view, setView] = useState('Overview')
  const [collapsed, setCollapsed] = useState(false)
  const [query,setQuery] = useState('')
  const [status,setStatus] = useState('')
  const [deliverDate,setDeliverDate] = useState('')
  const [settingError,setSettingError] = useState('')
  const today = delivery(time,settings.cutoff).today
  const tomorrow = isoDay(today,1)
  const active = orders.filter(order => order.status !== 'Cancelled')
  const pending = active.filter(order => order.status !== 'Delivered')
  const purchase = new Map<string,{ name: string; grams: number }>()
  for (const order of pending.filter(order => order.date >= today && ['Placed','Preparing'].includes(order.status))) {
    for (const line of order.lines) {
      const key = order.date + '/' + line.product.id
      purchase.set(key,{name:line.product.name,grams:(purchase.get(key)?.grams ?? 0) + line.grams * line.qty})
    }
  }
  const revenue = (day: string) => active.filter(order => delivery(new Date(order.created),settings.cutoff).today === day).reduce((sum,order) => sum + order.total,0)
  const fishRequired = [...purchase.values()].reduce((sum,entry) => sum + entry.grams,0) / 1000
  const metrics = [
    [Package,'Total orders',orders.length],
    [IndianRupee,"Today's revenue",money(revenue(today))],
    [Truck,"Tomorrow's deliveries",pending.filter(order => order.date === tomorrow).length],
    [Clock3,'Pending orders',pending.length],
    [Fish,'Total fish required',fishRequired + ' kg'],
    [ReceiptText,'Average order value',money(active.length ? active.reduce((sum,order) => sum + order.total,0) / active.length : 0)],
  ] as const
  const days = Array.from({length:7},(_,i) => isoDay(today,i-6))
  const maxRevenue = Math.max(1,...days.map(revenue))
  const popular = products.map(product => ({name:product.name, grams:active.reduce((sum,order) => sum + order.lines.filter(line => line.product.id === product.id).reduce((g,line) => g + line.grams * line.qty,0),0)})).filter(product => product.grams).sort((a,b) => b.grams - a.grams)
  const filtered = orders.filter(order => (!status || order.status === status) && [order.ref, order.customer, ...order.lines.map(line => line.product.name)].join(' ').toLowerCase().includes(query.trim().toLowerCase()))
  const customers = new Map<string,{ name: string; contact: string; count: number }>()
  for (const order of orders) {
    const key = order.phone || order.customer
    customers.set(key,{name:order.customer,contact:order.phone || order.email || 'Sample profile',count:(customers.get(key)?.count ?? 0)+1})
  }
  const update = (ref: string, next: string) => { updateOrder(ref,next); notify('Demo order updated') }
  const report = <div className="admin-columns"><section className="form-card"><h2>Revenue · Last 7 days</h2><div className="bar-chart">{days.map(day => <div className="bar-row" key={day}><small>{dateLabel(day)}</small><span><i style={{width:(revenue(day)/maxRevenue*100)+'%'}}/></span><b>{money(revenue(day))}</b></div>)}</div></section>
    <section className="form-card"><h2>Order status breakdown</h2><ul className="purchase">{statuses.map(item => <li key={item}>{orderStatus(item)} <b>{orders.filter(order => order.status === item).length}</b></li>)}</ul></section></div>
  return <div className={'operations' + (collapsed ? ' collapsed' : '')}><aside className="ops-sidebar"><button className="ops-toggle" onClick={() => setCollapsed(!collapsed)} aria-expanded={!collapsed}><Fish size={19}/> <span>TazaMachh Admin</span><ChevronDown size={16}/></button>
  {!collapsed && <nav aria-label="Admin navigation">{sections.map(section => <button key={section} aria-current={view === section ? 'page' : undefined} onClick={() => setView(section)}>{section}</button>)}</nav>}<Link className="btn secondary" to="/shop">Open storefront</Link></aside>
  <section className="ops-main"><span className="eyebrow">TazaMachh Operations · Demo</span><h1>{view === 'Overview' ? 'Operations overview' : view}</h1><p>Sample and demo data are stored in this browser.</p>
  {view === 'Delivery Management' && <DeliveryAdmin config={deliveryConfig} save={setDeliveryConfig} orders={orders} settings={settings} saveSettings={setting} time={time} notify={notify}/>}
  {view === 'Overview' && <><div className="metrics">{metrics.map(([Icon,label,value],i) => <motion.article key={label} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: .28, delay: i * .04 }}><Icon size={20}/><small>{label}</small><strong>{value}</strong></motion.article>)}</div>{report}<div className="admin-columns"><section className="form-card"><h2>Recent orders</h2><OrderTable orders={orders.slice(0,5)} updateOrder={update}/></section><section className="form-card"><h2>Popular fish</h2><ul className="purchase">{popular.map(item => <li key={item.name}>{item.name}<b>{item.grams / 1000} kg</b></li>)}</ul></section></div></>}
  {view === 'Orders' && <section className="form-card"><div className="admin-filters"><label className="field"><span><Search size={16}/> Find an order</span><input type="search" value={query} onChange={e => setQuery(e.target.value)} placeholder="Reference, customer or fish"/></label><label className="field">Status<select value={status} onChange={e => setStatus(e.target.value)}><option value="">All statuses</option>{statuses.map(item => <option value={item} key={item}>{orderStatus(item)}</option>)}</select></label></div><OrderTable orders={filtered} updateOrder={update}/></section>}
  {(view === 'Products' || view === 'Daily Pricing') && <section className="form-card admin-products">{products.map(product => <form key={product.id} onSubmit={e => {e.preventDefault();reprice(product.id,Number(new FormData(e.currentTarget).get('price')))}}><strong>{product.name} <small lang="bn">{product.bn}</small></strong><label className="field">₹ per kg<input aria-label={product.name + ' price per kg'} type="number" name="price" min="0.01" step=".01" defaultValue={product.price} required/></label><div className="product-admin-actions"><button className="btn secondary">Save Price</button><label className="toggle"><input type="checkbox" checked={availability[product.id] !== false} onChange={() => toggle(product.id)}/>In stock</label></div></form>)}</section>}
  {view === 'Categories' && <section className="form-card"><ul className="purchase">{groups.map(group => <li key={group.name}><Link to={'/shop?category=' + encodeURIComponent(group.name)}>{group.name}</Link><b>{group.ids.length} varieties</b></li>)}</ul></section>}
  {view === 'Purchase List' && <section className="form-card"><h2>{fishRequired} kg required</h2><p>Fish for current and upcoming orders in preparation, grouped by delivery date.</p>{[...new Set([...purchase.keys()].map(key => key.split('/')[0]))].sort().map(date => <div className="purchase-group" key={date}><h3>{dateLabel(date)}</h3><ul className="purchase">{[...purchase.entries()].filter(([key]) => key.startsWith(date)).map(([key,item]) => <li key={key}>{item.name}<b>{item.grams/1000} kg</b></li>)}</ul></div>)}</section>}
  {view === 'Deliveries' && <section className="form-card"><p>Morning window · {windowLabel(settings)}</p><label className="field">Delivery date<input type="date" value={deliverDate} onChange={e => setDeliverDate(e.target.value)}/></label><OrderTable orders={pending.filter(order => deliverDate ? order.date === deliverDate : order.date >= today)} updateOrder={update}/></section>}
  {view === 'Customers' && <section className="form-card"><ul className="purchase">{[...customers].map(([id,customer]) => <li key={id}><span>{customer.name}<small>{customer.contact}</small></span><b>{customer.count} {customer.count === 1 ? 'order' : 'orders'}</b></li>)}</ul></section>}
  {view === 'Reports' && <>{report}<section className="form-card"><h2>Demo product sales</h2><p>{money(active.reduce((total,order) => total + subtotal(order.lines),0))} in fish sales before delivery charges</p></section></>}
  {view === 'Offers' && <section className="form-card"><h2>Legacy free delivery offer</h2><p>Active zone offers are edited under Delivery Management → Delivery Charges.</p><form onSubmit={e => {e.preventDefault();setting({...settings,freeAt:Number(new FormData(e.currentTarget).get('threshold'))});notify('Demo offer saved')}}><label className="field">Minimum order amount (₹)<input type="number" required min="0" step=".01" name="threshold" defaultValue={settings.freeAt ?? 999}/></label><button className="btn primary">Save Offer</button></form></section>}
  {(view === 'Store Operations' || view === 'Settings') && <section className="form-card ops-settings"><label className="toggle"><input type="checkbox" checked={settings.open} onChange={() => { setting({...settings,open:!settings.open});notify(settings.open ? 'Store closed' : 'Store opened') }}/>{settings.open ? 'Store open' : 'Store closed'}</label>
  <form onSubmit={e => {
    e.preventDefault()
    const fields = new FormData(e.currentTarget)
    const cut = String(fields.get('cutoff')), start = String(fields.get('start')), end = String(fields.get('end'))
    if (start >= end) {setSettingError('The delivery window must end after it starts.');return}
    setting({...settings,cutoff:cut,start,end,fee:Number(fields.get('fee')),capacity:Number(fields.get('capacity'))})
    setSettingError('');notify('Delivery settings saved')
  }}><div className="ops-form-grid"><label className="field">Daily cutoff (IST)<input name="cutoff" type="time" required defaultValue={settings.cutoff}/></label><label className="field">Morning window starts<input name="start" type="time" required max="11:58" defaultValue={settings.start ?? '06:00'}/></label><label className="field">Morning window ends<input name="end" type="time" required max="12:00" defaultValue={settings.end ?? '10:00'}/></label><label className="field">Delivery fee (₹)<input name="fee" type="number" required min="0" step=".01" defaultValue={settings.fee}/></label><label className="field">Daily order capacity (0 = unlimited)<input name="capacity" type="number" required min="0" step="1" defaultValue={settings.capacity ?? 0}/></label></div>{settingError && <p role="alert" className="notice">{settingError}</p>}<button className="btn primary">Save Settings</button></form>
  <form className="holiday-form" onSubmit={e => {e.preventDefault();const field = e.currentTarget;const day = String(new FormData(field).get('holiday'));setting({...settings,holidays:[...new Set([...(settings.holidays ?? []),day])].sort()});field.reset();notify('Delivery holiday saved')}}><label className="field">No-delivery date<input type="date" name="holiday" min={today} required/></label><button className="btn secondary">Add Holiday</button></form>
  <ul className="purchase">{settings.holidays?.map(day => <li key={day}>{dateLabel(day)} <button className="btn secondary" onClick={() => setting({...settings,holidays:settings.holidays?.filter(item => item !== day)})}>Remove</button></li>)}</ul></section>}
  </section></div>
}

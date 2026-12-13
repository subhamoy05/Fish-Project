import { useRef, useState } from 'react'
import { Link } from './components/shared/Link'
import { useParams } from 'next/navigation'
import { motion } from 'framer-motion'
import { ArrowLeft, ArrowRight, Check, CreditCard, ShoppingBag, Truck } from 'lucide-react'
import { dateLabel, defaultWindow, lineTotal, money, statuses, weight } from './store'
import { charge, resolveDestination, schedule } from './delivery'
import type { Address, DeliveryConfig, Destination, OrderRequest } from './delivery'
import { MapPin } from 'lucide-react'
import type { Line, Order, Settings } from './store'

const payments = ['Cash on Delivery', 'UPI (simulated)']
function Items({ lines }: { lines: Line[] }) {
  return <div className="order-items">{lines.map(line => <div key={line.id}><img src={'/fish/' + line.product.id + '.webp'} alt=""/><span><strong>{line.product.name}</strong><small>{weight(line.grams)} × {line.qty} · {line.cut}</small></span><b>{money(lineTotal(line))}</b></div>)}</div>
}
function Arrival({ date, window = defaultWindow }: { date: string; window?: string }) {
  return <div className="delivery-note"><Truck size={20}/><div><strong>{dateLabel(date)}</strong><small>{window}</small></div></div>
}
export function Checkout({ lines, settings, config, destination, orders, time, place, changeLocation }: { lines: Line[]; settings: Settings; config: DeliveryConfig; destination: Destination | null; orders: Order[]; time: Date; place: (order: OrderRequest) => Promise<string | undefined>; changeLocation: () => void }) {
  const [step, setStep] = useState(0)
  const [data, setData] = useState({ customer: '', phone: '', email: '' })
  const [address, setAddress] = useState<Address>({house:'',building:'',street:'',landmark:'',instructions:''})
  const [payment,setPayment] = useState(payments[0])
  const [error,setError] = useState('')
  const [preferred,setPreferred] = useState('')
  const [reviewedDestination,setReviewedDestination] = useState('')
  const [pending,setPending] = useState(false)
  const busy = useRef(false)
  const [ref] = useState(() => 'FC-' + crypto.randomUUID().toUpperCase())
  const resolved = resolveDestination(config,destination)
  const delivery = schedule(config,settings,orders,time,resolved)
  const day = preferred || delivery.dates[0] || ''
  const addressKey = [resolved?.zone.id,resolved?.locality?.id,resolved?.zone.pin].join('/')
  const {amount,fee,total,savings,minimumRemaining} = charge(lines,resolved?.zone)
  const available = !!resolved && delivery.dates.length > 0
  const completeAddress = [address.house,address.building,address.street,resolved?.area,address.landmark,resolved?.zone.city,resolved?.zone.state,resolved?.zone.pin].filter(Boolean).join(', ')
  const locationSummary = resolved && <p className="delivery-destination"><MapPin size={18}/><span>{resolved.area} · {resolved.zone.pin}<small>{resolved.zone.city}, {resolved.zone.state}, {resolved.zone.country}</small></span></p>
  return <section className="wrap page"><Link className="text-link back" to="/cart"><ArrowLeft size={17}/> Back to cart</Link><h1>Checkout</h1><p>TazaMachh demo order</p>
    {!lines.length ? <div className="empty"><ShoppingBag/><h2>Your cart is empty</h2><Link to="/shop" className="btn primary">Shop the catch</Link></div> : <div className="checkout-grid">
      <div><ol className="progress">{['Your details','Delivery address','Review & payment'].map((label,i) => <li className={i === step ? 'current' : i < step ? 'done' : ''} key={label} aria-current={i === step ? 'step' : undefined}><span>{i < step ? <Check size={15}/> : i + 1}</span>{label}</li>)}</ol>
      <form className="form-card checkout-form" onInvalid={e => { if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) setError(e.target.validationMessage) }} onSubmit={async e => {
        e.preventDefault()
        if (busy.current) return
        if (step === 0) {if (!data.customer.trim()) {setError('Enter your full name.');return} setError('');setStep(1);return}
        if (!available || !delivery.dates.includes(day)) {setError('Choose an eligible location and available delivery date.');return}
        if (!address.house.trim() || !address.street.trim()) {setStep(1);setError('Enter your house or flat number and street.');return}
        if (step === 1) {setReviewedDestination(addressKey);setPreferred(day);setError('');setStep(2);return}
        if (reviewedDestination !== addressKey) {setStep(1);setError('The delivery location changed. Review the address before continuing.');return}
        if (minimumRemaining) {setError('Your cart is below the delivery minimum.');return}
        busy.current = true
        setPending(true);setError('')
        try {
          const message = await place({...data,address,destination,date:day,payment,lines,ref,reviewedTotal:total,reviewedFee:fee,reviewedWindow:delivery.window})
          if (message) setError(message)
        } catch {setError('The order could not be saved. Please try again.')}
        finally {busy.current = false;setPending(false)}
      }}>
        {step === 0 && <><h2>Customer Details</h2><label className="field">Full name<input required maxLength={100} autoComplete="name" value={data.customer} onChange={e => setData({ ...data, customer: e.target.value })}/></label><label className="field">Mobile number<input required type="tel" inputMode="tel" autoComplete="tel-national" pattern="[6-9][0-9]{9}" title="Enter a 10-digit Indian mobile number" value={data.phone} onChange={e => setData({ ...data, phone: e.target.value })}/></label><label className="field">Email (optional)<input type="email" maxLength={254} autoComplete="email" value={data.email} onChange={e => setData({ ...data, email: e.target.value })}/></label></>}
        {step > 0 && <><h2>{step === 1 ? 'Delivery Address' : 'Review & Payment'}</h2>{locationSummary}<button type="button" className="btn secondary" onClick={() => {changeLocation();if(step === 2)setStep(1);setPreferred('')}}>Change Delivery Location</button>
          {!available && <p className="notice">{delivery.reason}</p>}
          {available && <label className="field">Delivery date<select value={delivery.dates.includes(day) ? day : ''} onChange={e => setPreferred(e.target.value)}>{!delivery.dates.includes(day) && <option value="">Select an available date</option>}{delivery.dates.map(date => <option key={date} value={date}>{dateLabel(date)}</option>)}</select></label>}
          {delivery.reason && available && <p className="delivery-schedule-note">{delivery.reason}. Review the next available morning.</p>}
        </>}
        {step === 1 && <><div className="address-fields">{([['house','House or flat number'],['building','Building name (optional)'],['street','Street or road'],['landmark','Landmark (optional)']] as const).map(([key,label]) => <label className="field" key={key}>{label}<input maxLength={140} required={key === 'house' || key === 'street'} value={address[key]} onChange={e => setAddress({...address,[key]:e.target.value})}/></label>)}</div><label className="field">Delivery instructions (optional)<textarea rows={2} maxLength={300} value={address.instructions} onChange={e => setAddress({...address,instructions:e.target.value})}/></label></>}
        {step === 2 && <><p><strong>{data.customer}</strong> · {data.phone}</p><p>{completeAddress}</p>{address.instructions && <p>{address.instructions}</p>}<fieldset><legend>Payment method</legend>{payments.map(method => <label className="payment-option" key={method}><input type="radio" name="payment" value={method} checked={payment === method} onChange={() => setPayment(method)}/><CreditCard size={19}/><span><strong>{method}</strong><small>{method === payments[0] ? 'Demo cash payment at delivery' : 'Simulated only. No money is charged.'}</small></span></label>)}</fieldset></>}
        {error && <p className="notice" role="alert">{error}</p>}
        {minimumRemaining > 0 && <p className="notice">Add {money(minimumRemaining)} to meet the minimum order for this zone.</p>}
        <div className="form-actions checkout-actions">{step > 0 && <button type="button" className="btn secondary" disabled={pending} onClick={() => {setStep(step - 1);setError('')}}><ArrowLeft size={17}/> Back</button>}<button className="btn primary" disabled={pending || (step > 0 && (!available || !!minimumRemaining))}>{pending ? 'Saving order…' : step === 2 ? 'Place demo order' : 'Continue'} <ArrowRight size={17}/></button></div>
      </form></div>
      <aside className="summary checkout-summary"><h2>Order Summary</h2>{available && delivery.dates.includes(day) && <Arrival date={day} window={delivery.window}/>}<Items lines={lines}/><dl><div><dt>Subtotal</dt><dd>{money(amount)}</dd></div><div><dt>Delivery</dt><dd>{!resolved ? 'Select location' : fee ? money(fee) : 'Free'}</dd></div>{savings > 0 && <div><dt>Free delivery savings</dt><dd>{money(savings)}</dd></div>}<div className="grand"><dt>{resolved ? 'Total payable' : 'Subtotal before delivery'}</dt><dd>{money(total)}</dd></div></dl>{resolved && <p>{completeAddress}</p>}</aside>
    </div>}
  </section>
}
export function Confirmation({ orders }: { orders: Order[] }) {
  const { ref } = useParams()
  const [tracking, setTracking] = useState(false)
  const order = orders.find(item => item.ref === ref)
  if (!order) return <section className="wrap page"><h1>Order not found</h1><Link className="btn primary" to="/shop">Continue shopping</Link></section>
  return <section className="wrap page confirmation"><div className="centered">
    <motion.div className="success" initial={{ scale: 0.65, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={{ type: 'spring', stiffness: 240, damping: 17 }}><Check size={39}/></motion.div>
    <span className="eyebrow">{order.sample ? 'SAMPLE ORDER' : 'DEMO ORDER CONFIRMED'}</span><h1>Thanks, {order.customer}!</h1><p>Order reference <strong>{order.ref}</strong></p></div>
    <div className="summary"><h2>Your Catch</h2><Arrival date={order.date} window={order.window}/><p className="confirmation-address">{[order.customer, order.phone, order.email, order.address, order.area, order.landmark, order.pin, order.destination?.city, order.destination?.state].filter(Boolean).join(" · ")}</p><Items lines={order.lines}/><dl><div><dt>Payment method</dt><dd>{order.payment}</dd></div><div><dt>Delivery</dt><dd>{order.fee ? money(order.fee) : 'Free'}</dd></div><div className="grand"><dt>Total</dt><dd>{money(order.total)}</dd></div></dl>
    {tracking && <section className="tracking" aria-label="Demo tracking"><h3>Demo Order Tracking</h3>{order.status === 'Cancelled' ? <p>Cancelled</p> : <ol>{statuses.slice(0, -1).map((status, i) => <li className={i <= statuses.indexOf(order.status) ? 'reached' : ''} aria-current={status === order.status ? 'step' : undefined} key={status}>{i <= statuses.indexOf(order.status) ? <Check size={15}/> : <Truck size={15}/>} {status === 'Placed' ? 'Order Confirmed' : status === 'Out for delivery' ? 'Out for Delivery' : status}</li>)}</ol>}</section>}
    <div className="form-actions"><button className="btn primary" aria-expanded={tracking} onClick={() => setTracking(!tracking)}><Truck size={18}/> {tracking ? 'Hide tracking' : 'Track Order'}</button><Link className="btn secondary" to="/shop">Continue Shopping</Link></div></div>
  </section>
}

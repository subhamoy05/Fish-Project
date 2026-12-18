import dynamic from 'next/dynamic'
import { isValidCoordinates } from './lib/map-config'
import { PREP_LABEL_MAP } from './lib/preparation-labels'
import { useCallback, useEffect, useRef, useState } from 'react'
import { Link } from './components/shared/Link'
import { useParams, useRouter } from 'next/navigation'
import { motion } from 'framer-motion'
import { ArrowLeft, ArrowRight, Check, CreditCard, MapPin, ShoppingBag, Tag, Truck } from 'lucide-react'
import { supabaseBrowser } from './lib/supabase-browser'
import { resolveProductImageSrc } from './lib/platform-defaults'
import type { PaymentSettingsConfig } from './lib/platform-types'
import {
  computeLiveCharge,
  computeLiveSchedule,
  resolveLiveDestination,
  type LiveDeliveryContext,
  type LocationChoice,
} from './delivery-location'
import { dateLabel, defaultWindow, lineTotal, money, weight } from './store'
import type { Line } from './store'
import type { StorefrontProduct } from './catalog-live'
import { OrderTrackingTimeline, type OrderHistoryRow } from './components/account/OrderTrackingTimeline'
import type { CustomerAddressRow } from './components/account/CustomerAccountDashboard'

const ORDER_TRACKING_STEPS = [
  { key: 'confirmed', label: 'Order Confirmed' },
  { key: 'procurement_pending', label: 'Sourcing' },
  { key: 'preparing', label: 'Preparing & Cutting' },
  { key: 'packed', label: 'Packed Chilled' },
  { key: 'out_for_delivery', label: 'Out for Delivery' },
  { key: 'delivered', label: 'Delivered' },
]

function Items({ lines }: { lines: Line[] }) {
  return (
    <div className="order-items">
      {lines.map(line => (
        <div key={line.id}>
          <img
            src={resolveProductImageSrc((line.product as StorefrontProduct).imagePath, line.product.id)}
            alt=""
          />
          <span>
            <strong>{line.product.name}</strong>
            <small>
              {weight(line.grams)} × {line.qty} · {line.cut}
            </small>
          </span>
          <b>{money(lineTotal(line))}</b>
        </div>
      ))}
    </div>
  )
}

function Arrival({ date, window = defaultWindow }: { date: string; window?: string }) {
  return (
    <div className="delivery-note">
      <Truck size={20} />
      <div>
        <strong>{dateLabel(date)}</strong>
        <small>{window}</small>
      </div>
    </div>
  )
}

const DeliveryPreview = dynamic(() => import('./components/map/MapPreview'), { ssr: false })

export function Checkout({
  lines,
  deliveryCtx,
  destination,
  paymentSettings,
  couponsEnabled,
  time,
  changeLocation,
  onOrderPlaced,
  customerUser,
  authReady = true,
  customerProfile,
  savedAddresses = [],
  openAuth,
}: {
  lines: Line[]
  deliveryCtx: LiveDeliveryContext
  destination: LocationChoice
  paymentSettings: PaymentSettingsConfig
  couponsEnabled: boolean
  time: Date
  changeLocation: () => void
  onOrderPlaced: (reference: string) => void
  customerUser: { id: string; email: string } | null
  authReady?: boolean
  customerProfile: { fullName: string; mobile: string }
  savedAddresses?: CustomerAddressRow[]
  openAuth: () => void
}) {
  const router = useRouter()
  const [step, setStep] = useState(0)
  const [data, setData] = useState({
    customer: '',
    phone: '',
    email: '',
  })
  const effectiveData = {
    customer: data.customer || customerProfile.fullName || '',
    phone: data.phone || customerProfile.mobile.replace(/^\+91/, '') || '',
    email: data.email || customerUser?.email || '',
  }

  const [address, setAddress] = useState({
    house: '',
    building: '',
    street: '',
    landmark: '',
    instructions: '',
  })
  const [selectedAddressId, setSelectedAddressId] = useState<string>('')
  const defaultMethod = paymentSettings.codEnabled ? 'cod' : 'online'
  const [paymentMethod, setPaymentMethod] = useState<'cod' | 'online'>(defaultMethod)
  const [paymentReference, setPaymentReference] = useState('')
  const [couponInput, setCouponInput] = useState('')
  const [appliedCoupon, setAppliedCoupon] = useState<{ code: string; discountPaise: number } | null>(null)
  const [couponMessage, setCouponMessage] = useState('')
  const [error, setError] = useState('')
  const [preferred, setPreferred] = useState('')
  const [reviewedDestination, setReviewedDestination] = useState('')
  const [pending, setPending] = useState(false)
  const busy = useRef(false)
  const [idempotencyKey] = useState(() => crypto.randomUUID())

  const resolved = resolveLiveDestination(deliveryCtx, destination)
  const scheduleResult = computeLiveSchedule(deliveryCtx, time, resolved)
  const day = preferred || scheduleResult.dates[0] || ''
  const savedPin = savedAddresses.find(a=>a.id===selectedAddressId && a.pin===resolved?.zone.pin)
  const pin = savedPin && isValidCoordinates(savedPin.latitude,savedPin.longitude) ? {...savedPin,gpsAccuracy:null} : destination && 'confirmed' in destination ? destination : null
  const addressKey = [resolved?.zone.id, resolved?.locality?.id, resolved?.zone.pin, pin?.latitude, pin?.longitude].join('/')

  const rawSubtotal = lines.reduce((sum, l) => sum + lineTotal(l), 0)
  const discountRupees = appliedCoupon ? appliedCoupon.discountPaise / 100 : 0
  const discountedSubtotal = Math.max(0, rawSubtotal - discountRupees)
  const { fee, savings, minimumRemaining } = computeLiveCharge(discountedSubtotal, resolved?.zone)
  const finalTotal = Math.round((discountedSubtotal + fee) * 100) / 100
  const available = isValidCoordinates(pin?.latitude, pin?.longitude) && !!resolved && scheduleResult.dates.length > 0
  const completeAddress = [
    address.house,
    address.building,
    address.street,
    resolved?.area,
    address.landmark,
    resolved?.zone.city,
    resolved?.zone.state,
    resolved?.zone.pin,
  ]
    .filter(Boolean)
    .join(', ')

  async function applyCoupon() {
    setCouponMessage('')
    const code = couponInput.trim().toUpperCase()
    if (!code) {
      setAppliedCoupon(null)
      return
    }
    try {
      const supabase = supabaseBrowser()
      const session = supabase ? (await supabase.auth.getSession()).data.session : null
      const res = await fetch('/api/coupons/validate', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(session?.access_token ? { Authorization: `Bearer ${session.access_token}` } : {}),
        },
        body: JSON.stringify({ code, subtotalPaise: Math.round(rawSubtotal * 100) }),
      })
      const json = (await res.json()) as {
        error?: string
        coupon?: { code: string }
        computedDiscountPaise?: number
      }
      if (!res.ok) {
        setAppliedCoupon(null)
        setCouponMessage(json.error ?? 'Invalid coupon.')
        return
      }
      setAppliedCoupon({
        code: json.coupon?.code ?? code,
        discountPaise: json.computedDiscountPaise ?? 0,
      })
      setCouponMessage(`Coupon ${code} applied!`)
    } catch {
      setCouponMessage('Unable to validate coupon right now.')
    }
  }

  return (
    <section className="wrap page">
      <Link className="text-link back" to="/cart">
        <ArrowLeft size={17} /> Back to cart
      </Link>
      <h1>Checkout</h1>
      <p>Verified order &amp; morning delivery scheduling</p>
      {!lines.length ? (
        <div className="empty">
          <ShoppingBag />
          <h2>Your cart is empty</h2>
          <Link to="/shop" className="btn primary">
            Shop the catch
          </Link>
        </div>
      ) : (
        <div className="checkout-grid">
          <div>
            {!customerUser && (
              <div className="notice" style={{ marginBottom: 14 }}>
                <strong>Sign in required to place your order</strong>
                <p style={{ margin: '6px 0 10px' }}>
                  Sign in or create a customer account so your order, invoice, and live delivery updates are saved securely.
                </p>
                <button type="button" className="btn primary" onClick={openAuth}>
                  Sign In / Create Account
                </button>
              </div>
            )}
            <ol className="progress">
              {['Your details', 'Delivery address', 'Review & payment'].map((label, i) => (
                <li
                  className={i === step ? 'current' : i < step ? 'done' : ''}
                  key={label}
                  aria-current={i === step ? 'step' : undefined}
                >
                  <span>{i < step ? <Check size={15} /> : i + 1}</span>
                  {label}
                </li>
              ))}
            </ol>
            <form
              className="form-card checkout-form"
              onInvalid={e => {
                if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement)
                  setError(e.target.validationMessage)
              }}
              onSubmit={async e => {
                e.preventDefault()
                if (busy.current) return
                if (!customerUser) {
                  openAuth()
                  return
                }
                if (step === 0) {
                  if (!effectiveData.customer.trim() || !/^[6-9]\d{9}$/.test(effectiveData.phone.trim())) {
                    setError('Enter your full name and a valid 10-digit Indian mobile number.')
                    return
                  }
                  setError('')
                  setStep(1)
                  return
                }
                if (!available || !scheduleResult.dates.includes(day)) {
                  setError('Choose an eligible location and available delivery date.')
                  return
                }
                if (!selectedAddressId && (!address.house.trim() || !address.street.trim())) {
                  setStep(1)
                  setError('Enter your house or flat number and street, or choose a saved address.')
                  return
                }
                if (step === 1) {
                  setReviewedDestination(addressKey)
                  setPreferred(day)
                  setError('')
                  setStep(2)
                  return
                }
                if (reviewedDestination !== addressKey) {
                  setStep(1)
                  setError('The delivery location changed. Review the address before continuing.')
                  return
                }
                if (minimumRemaining > 0) {
                  setError('Your cart is below the delivery minimum.')
                  return
                }
                busy.current = true
                setPending(true)
                setError('')
                try {
                  const supabase = supabaseBrowser()
                  const session = supabase ? (await supabase.auth.getSession()).data.session : null
                  if (!session?.access_token) {
                    openAuth()
                    setError('Please sign in to place your order.')
                    return
                  }
                  const res = await fetch('/api/orders', {
                    method: 'POST',
                    headers: {
                      'Content-Type': 'application/json',
                      Authorization: `Bearer ${session.access_token}`,
                    },
                    body: JSON.stringify({
                      idempotencyKey,
                      customerName: effectiveData.customer.trim(),
                      phone: effectiveData.phone.trim(),
                      addressId: selectedAddressId || undefined,
                      address,
                      latitude: pin?.latitude, longitude: pin?.longitude, gpsAccuracy: pin?.gpsAccuracy, pin: resolved?.zone.pin,
                      serviceAreaId: resolved?.zone.id,
                      localityId: resolved?.locality?.id,
                      localityName: resolved?.area,
                      deliveryDate: day,
                      paymentMethod,
                      paymentReference: paymentReference.trim() || undefined,
                      couponCode: appliedCoupon?.code,
                      items: lines.map(l => ({
                        productId: (l.product as StorefrontProduct).uuid || l.product.id,
                        grams: l.grams,
                        preparationCode: Object.keys(PREP_LABEL_MAP).find(code => PREP_LABEL_MAP[code] === l.cut) ?? l.cut,
                        preparationLabel: l.cut,
                        quantity: l.qty,
                      })),
                    }),
                  })
                  const json = (await res.json()) as { error?: string; order?: { reference: string } }
                  if (!res.ok || !json.order) {
                    setError(json.error ?? 'Could not place your order.')
                    return
                  }
                  onOrderPlaced(json.order.reference)
                  router.push('/order/' + json.order.reference)
                } catch {
                  setError('The order could not be saved. Please try again.')
                } finally {
                  busy.current = false
                  setPending(false)
                }
              }}
            >
              {step === 0 && (
                <>
                  <h2>Customer Details</h2>
                  <label className="field">
                    Full name
                    <input
                      required
                      maxLength={100}
                      autoComplete="name"
                      value={effectiveData.customer}
                      onChange={e => setData({ ...data, customer: e.target.value })}
                    />
                  </label>
                  <label className="field">
                    Mobile number (10-digit Indian mobile)
                    <input
                      required
                      type="tel"
                      inputMode="tel"
                      autoComplete="tel-national"
                      pattern="[6-9][0-9]{9}"
                      title="Enter a 10-digit Indian mobile number"
                      value={effectiveData.phone}
                      onChange={e => setData({ ...data, phone: e.target.value })}
                    />
                  </label>
                  <label className="field">
                    Email
                    <input
                      type="email"
                      maxLength={254}
                      autoComplete="email"
                      value={effectiveData.email}
                      onChange={e => setData({ ...data, email: e.target.value })}
                    />
                  </label>
                </>
              )}
              {step > 0 && (
                <>
                  <h2>{step === 1 ? 'Delivery Address' : 'Review & Payment'}</h2>
                  {pin && typeof pin.latitude === 'number' && typeof pin.longitude === 'number' && <DeliveryPreview key={addressKey} latitude={pin.latitude} longitude={pin.longitude} />}
                  {resolved && (
                    <p className="delivery-destination">
                      <MapPin size={18} />
                      <span>
                        {resolved.area} · {resolved.zone.pin}
                        <small>
                          {resolved.zone.city}, {resolved.zone.state}, {resolved.zone.country}
                        </small>
                      </span>
                    </p>
                  )}
                  <button
                    type="button"
                    className="btn secondary"
                    onClick={() => {
                      changeLocation()
                      if (step === 2) setStep(1)
                      setPreferred('')
                    }}
                  >
                    Change Delivery Location
                  </button>
                  {!available && <p className="notice">{scheduleResult.reason}</p>}
                  {available && (
                    <label className="field">
                      Delivery date
                      <select
                        value={scheduleResult.dates.includes(day) ? day : ''}
                        onChange={e => setPreferred(e.target.value)}
                      >
                        {!scheduleResult.dates.includes(day) && <option value="">Select an available date</option>}
                        {scheduleResult.dates.map(date => (
                          <option key={date} value={date}>
                            {dateLabel(date)}
                          </option>
                        ))}
                      </select>
                    </label>
                  )}
                </>
              )}
              {step === 1 && (
                <>
                  {savedAddresses.filter(a => !resolved || a.pin === resolved.zone.pin).length > 0 && (
                    <div className="saved-address-picker">
                      <strong>Use a Saved Delivery Address</strong>
                      <div className="saved-address-options">
                        {savedAddresses
                          .filter(a => !resolved || a.pin === resolved.zone.pin)
                          .map(addr => (
                            <button
                              key={addr.id}
                              type="button"
                              className={`saved-addr-btn ${selectedAddressId === addr.id ? 'selected' : ''}`}
                              onClick={() => {
                                setSelectedAddressId(selectedAddressId === addr.id ? '' : addr.id)
                                setError('')
                              }}
                            >
                              <span>
                                <strong>{addr.label}</strong>
                                {addr.is_default ? ' (Default)' : ''}
                              </span>
                              <small>
                                {addr.address_line} · {addr.locality} ({addr.pin})
                              </small>
                            </button>
                          ))}
                      </div>
                    </div>
                  )}
                  {!selectedAddressId && (
                  <div className="address-fields">
                    {(
                      [
                        ['house', 'House or flat number'],
                        ['building', 'Building name (optional)'],
                        ['street', 'Street or road'],
                        ['landmark', 'Landmark (optional)'],
                      ] as const
                    ).map(([key, label]) => (
                      <label className="field" key={key}>
                        {label}
                        <input
                          maxLength={140}
                          required={key === 'house' || key === 'street'}
                          value={address[key]}
                          onChange={e => setAddress({ ...address, [key]: e.target.value })}
                        />
                      </label>
                    ))}
                  </div>
                  )}
                  {!selectedAddressId && (
                  <label className="field">
                    Delivery instructions (optional)
                    <textarea
                      rows={2}
                      maxLength={300}
                      value={address.instructions}
                      onChange={e => setAddress({ ...address, instructions: e.target.value })}
                    />
                  </label>
                  )}
                </>
              )}
              {step === 2 && (
                <>
                  <p>
                    <strong>{effectiveData.customer}</strong> · +91 {effectiveData.phone}
                  </p>
                  <p>{completeAddress}</p>
                  {address.instructions && <p>{address.instructions}</p>}
                  {couponsEnabled && (
                    <div className="field" style={{ marginBlock: 12 }}>
                      <span>Promo / Coupon Code</span>
                      <div style={{ display: 'flex', gap: 8 }}>
                        <input
                          placeholder="Enter coupon code"
                          value={couponInput}
                          onChange={e => setCouponInput(e.target.value)}
                        />
                        <button type="button" className="btn secondary" onClick={() => void applyCoupon()}>
                          <Tag size={16} /> Apply
                        </button>
                      </div>
                      {couponMessage && <small>{couponMessage}</small>}
                    </div>
                  )}
                  <fieldset>
                    <legend>Payment method</legend>
                    {paymentSettings.codEnabled && (
                      <label className="payment-option">
                        <input
                          type="radio"
                          name="payment"
                          value="cod"
                          checked={paymentMethod === 'cod'}
                          onChange={() => setPaymentMethod('cod')}
                        />
                        <CreditCard size={19} />
                        <span>
                          <strong>{paymentSettings.codLabel}</strong>
                          <small>{paymentSettings.codDescription}</small>
                        </span>
                      </label>
                    )}
                    {paymentSettings.onlineEnabled && (
                      <label className="payment-option">
                        <input
                          type="radio"
                          name="payment"
                          value="online"
                          checked={paymentMethod === 'online'}
                          onChange={() => setPaymentMethod('online')}
                        />
                        <CreditCard size={19} />
                        <span>
                          <strong>{paymentSettings.onlineLabel}</strong>
                          <small>
                            {paymentSettings.onlineDescription}
                            {paymentSettings.upiId ? ` · UPI: ${paymentSettings.upiId}` : ''}
                          </small>
                        </span>
                      </label>
                    )}
                    {paymentMethod === 'online' && (
                      <label className="field">
                        UPI / Payment Transaction Reference (optional)
                        <input
                          placeholder="Enter UTR or reference number"
                          value={paymentReference}
                          onChange={e => setPaymentReference(e.target.value)}
                        />
                      </label>
                    )}
                  </fieldset>
                </>
              )}
              {error && (
                <p className="notice" role="alert">
                  {error}
                </p>
              )}
              {minimumRemaining > 0 && (
                <p className="notice">Add {money(minimumRemaining)} to meet the minimum order for this zone.</p>
              )}
              <div className="form-actions checkout-actions">
                {step > 0 && (
                  <button
                    type="button"
                    className="btn secondary"
                    disabled={pending}
                    onClick={() => {
                      setStep(step - 1)
                      setError('')
                    }}
                  >
                    <ArrowLeft size={17} /> Back
                  </button>
                )}
                <button
                  className="btn primary"
                  disabled={pending || !customerUser || (step > 0 && (!available || !!minimumRemaining))}
                >
                  {pending ? 'Saving order…' : step === 2 ? 'Place Order' : 'Continue'} <ArrowRight size={17} />
                </button>
              </div>
            </form>
          </div>
          <aside className="summary checkout-summary">
            <h2>Order Summary</h2>
            {available && scheduleResult.dates.includes(day) && <Arrival date={day} window={scheduleResult.window} />}
            <Items lines={lines} />
            <dl>
              <div>
                <dt>Subtotal</dt>
                <dd>{money(rawSubtotal)}</dd>
              </div>
              {discountRupees > 0 && (
                <div>
                  <dt>Discount ({appliedCoupon?.code})</dt>
                  <dd>-{money(discountRupees)}</dd>
                </div>
              )}
              <div>
                <dt>Delivery</dt>
                <dd>{!resolved ? 'Select location' : fee ? money(fee) : 'Free'}</dd>
              </div>
              {savings > 0 && (
                <div>
                  <dt>Free delivery savings</dt>
                  <dd>{money(savings)}</dd>
                </div>
              )}
              <div className="grand">
                <dt>{resolved ? 'Total payable' : 'Subtotal before delivery'}</dt>
                <dd>{money(finalTotal)}</dd>
              </div>
            </dl>
            {resolved && <p>{completeAddress}</p>}
          </aside>
        </div>
      )}
    </section>
  )
}

type HydratedOrder = {
  id: string
  reference: string
  status: string
  paymentStatus: string
  deliveryDate: string
  subtotalPaise: number
  discountPaise: number
  deliveryFeePaise: number
  totalPaise: number
  createdAt?: string
  history?: OrderHistoryRow[]
  customer?: { full_name?: string; mobile_e164?: string } | null
  address?: { address_line?: string; locality?: string; pin?: string } | null
  serviceArea?: { name?: string; pin?: string } | null
  payments?: Array<{ provider: string; status: string }>
  items?: Array<{
    id: string
    grossGrams: number
    unitPricePaise: number
    quantity: number
    preparation?: { label?: string; code?: string }
    product?: { id?: string; slug?: string; name?: { en?: string }; image_path?: string | null } | null
  }>
}

export function Confirmation({
  customerUser,
  openAuth,
}: {
  customerUser: { id: string; email: string } | null
  authReady?: boolean
  openAuth: () => void
}) {
  const { ref } = useParams<{ ref: string }>()
  const [order, setOrder] = useState<HydratedOrder | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [tracking, setTracking] = useState(true)

  const loadOrder = useCallback(async () => {
    if (!ref) return
    const supabase = supabaseBrowser()
    const session = supabase ? (await supabase.auth.getSession()).data.session : null
    if (!session?.access_token) {
      setLoading(false)
      return
    }
    setLoading(true)
    try {
      const res = await fetch(`/api/orders/${encodeURIComponent(ref)}`, {
        headers: { Authorization: `Bearer ${session.access_token}` },
        cache: 'no-store',
      })
      const json = (await res.json()) as { error?: string; order?: HydratedOrder }
      if (!res.ok || !json.order) {
        setError(json.error ?? 'Order not found.')
        setOrder(null)
      } else {
        setOrder(json.order)
        setError('')
      }
    } catch {
      setError('Unable to load order details.')
    } finally {
      setLoading(false)
    }
  }, [ref])

  useEffect(() => {
    const initTimer = setTimeout(() => {
      void loadOrder()
    }, 0)
    const supabase = supabaseBrowser()
    if (!supabase || !ref) return () => clearTimeout(initTimer)
    const channel = supabase
      .channel(`order-${ref}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'orders' }, () => void loadOrder())
      .on('postgres_changes', { event: '*', schema: 'public', table: 'order_status_history' }, () => void loadOrder())
      .subscribe()
    return () => {
      clearTimeout(initTimer)
      void supabase.removeChannel(channel)
    }
  }, [loadOrder, ref])

  if (!customerUser) {
    return (
      <section className="wrap page">
        <h1>Sign in to view order {ref}</h1>
        <p>Please sign in with the account that placed this order.</p>
        <button className="btn primary" onClick={openAuth}>
          Sign In
        </button>
      </section>
    )
  }

  if (loading) {
    return (
      <section className="wrap page">
        <div className="skeleton" />
      </section>
    )
  }

  if (error || !order) {
    return (
      <section className="wrap page">
        <h1>Order not found</h1>
        {error && (
          <p className="notice" role="alert">
            {error}
          </p>
        )}
        <Link className="btn primary" to="/shop">
          Continue shopping
        </Link>
      </section>
    )
  }

  const stepIndex = ORDER_TRACKING_STEPS.findIndex(s => s.key === order.status)

  return (
    <section className="wrap page confirmation">
      <div className="centered">
        <motion.div
          className="success"
          initial={{ scale: 0.65, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          transition={{ type: 'spring', stiffness: 240, damping: 17 }}
        >
          <Check size={39} />
        </motion.div>
        <span className="eyebrow">ORDER {order.status.replaceAll('_', ' ').toUpperCase()}</span>
        <h1>Thanks, {order.customer?.full_name || 'Customer'}!</h1>
        <p>
          Order reference <strong>{order.reference}</strong>
        </p>
      </div>
      <div className="summary">
        <h2>Your Catch</h2>
        <Arrival date={order.deliveryDate} />
        <p className="confirmation-address">
          {[
            order.customer?.full_name,
            order.customer?.mobile_e164,
            order.address?.address_line,
            order.address?.locality,
            order.address?.pin,
          ]
            .filter(Boolean)
            .join(' · ')}
        </p>
        <div className="order-items">
          {(order.items ?? []).map(item => (
            <div key={item.id}>
              <img
                src={resolveProductImageSrc(item.product?.image_path, item.product?.slug)}
                alt=""
              />
              <span>
                <strong>{item.product?.name?.en ?? 'Fresh Fish'}</strong>
                <small>
                  {weight(item.grossGrams)} × {item.quantity} ·{' '}
                  {item.preparation?.label ?? item.preparation?.code ?? 'Curry Cut'}
                </small>
              </span>
              <b>{money((item.unitPricePaise * item.quantity) / 100)}</b>
            </div>
          ))}
        </div>
        <dl>
          <div>
            <dt>Payment status</dt>
            <dd>
              {order.payments?.[0]?.provider?.toUpperCase() ?? 'COD'} · {order.paymentStatus}
            </dd>
          </div>
          {order.discountPaise > 0 && (
            <div>
              <dt>Discount</dt>
              <dd>-{money(order.discountPaise / 100)}</dd>
            </div>
          )}
          <div>
            <dt>Delivery</dt>
            <dd>{order.deliveryFeePaise ? money(order.deliveryFeePaise / 100) : 'Free'}</dd>
          </div>
          <div className="grand">
            <dt>Total</dt>
            <dd>{money(order.totalPaise / 100)}</dd>
          </div>
        </dl>
        {tracking && (
          <section className="tracking" aria-label="Order tracking">
            <h3>Live Order Tracking</h3>
            <OrderTrackingTimeline
              status={order.status}
              paymentStatus={order.paymentStatus}
              createdAt={order.createdAt}
              history={order.history}
            />
          </section>
        )}
        <div className="form-actions">
          <button className="btn primary" aria-expanded={tracking} onClick={() => setTracking(!tracking)}>
            <Truck size={18} /> {tracking ? 'Hide tracking' : 'Track Order'}
          </button>
          <Link className="btn secondary" to="/orders">
            All My Orders
          </Link>
          <Link className="btn secondary" to="/shop">
            Continue Shopping
          </Link>
        </div>
      </div>
    </section>
  )
}

'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Banknote,
  Briefcase,
  Building2,
  CalendarClock,
  Check,
  CheckCircle2,
  Home,
  Loader2,
  MapPin,
  Minus,
  Pencil,
  Plus,
  ShoppingBag,
  Star,
  Tag,
  Trash2,
  X,
} from 'lucide-react'
import { computeLiveCharge, type LiveDeliveryContext, type LocationChoice } from '@/features/delivery/components/DeliveryLocationModal'
import type { CustomerAddressRow } from '@/components/account/CustomerAccountDashboard'
import { isPointInGeoJsonPolygon, isValidCoordinates } from '@/lib/map-config'
import type { StorefrontProduct } from '@/features/products/hooks/useStorefrontData'
import { defaultWindow, lineTotal, money, weight, type Line } from '@/store'
import { timedFetch } from '@/lib/timed-fetch'
import AddressFormModal from './AddressFormModal'

type DrawerStep = 'cart' | 'address' | 'payment'

export type CartCheckoutDrawerProps = {
  open: boolean
  onClose: () => void
  lines: Line[]
  changeQty: (id: string, qty: number) => void
  deliveryCtx: LiveDeliveryContext
  destination: LocationChoice
  nextDate: string
  deliveryWindow?: string
  deliveryOpen: boolean
  unavailableLines: Set<string>
  couponsEnabled: boolean
  customerUser: { id: string; email: string } | null
  customerProfile: { fullName: string; mobile: string }
  savedAddresses: CustomerAddressRow[]
  onAddressesUpdated: (addresses: CustomerAddressRow[]) => void
  onSelectLocation: () => void
  onOrderPlaced: (reference: string) => void
  openAuth: () => void
}

function getLabelIcon(label?: string) {
  switch (label) {
    case 'Work':
      return Briefcase
    case 'Hotel':
      return Building2
    case 'Other':
      return MapPin
    default:
      return Home
  }
}

export default function CartCheckoutDrawer({
  open,
  onClose,
  lines,
  changeQty,
  deliveryCtx,
  destination,
  nextDate,
  deliveryWindow = defaultWindow,
  deliveryOpen,
  unavailableLines,
  couponsEnabled,
  customerUser,
  customerProfile,
  savedAddresses,
  onAddressesUpdated,
  onSelectLocation,
  onOrderPlaced,
  openAuth,
}: CartCheckoutDrawerProps) {
  const router = useRouter()
  const [step, setStep] = useState<DrawerStep>('cart')
  const [fetchedAddresses, setFetchedAddresses] = useState<CustomerAddressRow[] | null>(null)
  const addresses = fetchedAddresses ?? savedAddresses
  const [loadingAddresses, setLoadingAddresses] = useState(false)
  const [selectedAddressId, setSelectedAddressId] = useState<string>('')
  const [addressModalOpen, setAddressModalOpen] = useState(false)
  const [editingAddress, setEditingAddress] = useState<CustomerAddressRow | null>(null)

  const [couponInput, setCouponInput] = useState('')
  const [appliedCoupon, setAppliedCoupon] = useState<{ code: string; discountPaise: number } | null>(null)
  const [couponMessage, setCouponMessage] = useState('')
  const [applyingCoupon, setApplyingCoupon] = useState(false)

  const [placingOrder, setPlacingOrder] = useState(false)
  const [orderError, setOrderError] = useState('')
  const busyRef = useRef(false)
  const idempotencyKeyRef = useRef<string>('')

  const activeStep: DrawerStep = lines.length === 0 ? 'cart' : step

  // Prevent background scrolling while drawer is open
  useEffect(() => {
    if (!open) return
    const prevOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.body.style.overflow = prevOverflow
    }
  }, [open])

  // Escape key closes drawer (unless address modal is open)
  useEffect(() => {
    if (!open || addressModalOpen) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, addressModalOpen, onClose])

  const activeZones = useMemo(
    () => deliveryCtx.zones.filter(z => z.active && !z.archived),
    [deliveryCtx.zones]
  )

  const currentZone = useMemo(() => {
    if (!destination) return undefined
    if ('zoneId' in destination && destination.zoneId) {
      return activeZones.find(z => z.id === destination.zoneId)
    }
    if ('pin' in destination && destination.pin) {
      return activeZones.find(z => z.pin === destination.pin)
    }
    return undefined
  }, [activeZones, destination])

  const isAddressServiceable = useCallback(
    (addr: CustomerAddressRow) => {
      const zone = activeZones.find(
        z => z.id === addr.service_area_id || z.pin === addr.pin
      )
      if (!zone) return false
      if (!isValidCoordinates(addr.latitude, addr.longitude)) return false
      if (zone.boundaryGeometry) {
        return isPointInGeoJsonPolygon(addr.latitude!, addr.longitude!, zone.boundaryGeometry)
      }
      return true
    },
    [activeZones]
  )

  const effectiveSelectedAddressId = useMemo(() => {
    if (!addresses.length) return ''
    if (selectedAddressId && addresses.some(a => a.id === selectedAddressId)) return selectedAddressId
    const def = addresses.find(a => a.is_default && isAddressServiceable(a))
    const firstServiceable = addresses.find(isAddressServiceable)
    return (def || firstServiceable || addresses[0])?.id ?? ''
  }, [addresses, selectedAddressId, isAddressServiceable])

  const fetchAddresses = useCallback(async () => {
    if (!customerUser) return
    setLoadingAddresses(true)
    try {
      const res = await timedFetch('/api/customer/addresses')
      if (res.ok) {
        const data = (await res.json()) as { addresses?: CustomerAddressRow[] }
        const list = data.addresses ?? []
        setFetchedAddresses(list)
        onAddressesUpdated(list)
      }
    } finally {
      setLoadingAddresses(false)
    }
  }, [customerUser, onAddressesUpdated])

  const subtotalRupees = useMemo(
    () => lines.reduce((sum, l) => sum + lineTotal(l), 0),
    [lines]
  )

  const selectedAddress = useMemo(
    () => addresses.find(a => a.id === effectiveSelectedAddressId) ?? null,
    [addresses, effectiveSelectedAddressId]
  )

  const effectiveZone = useMemo(() => {
    if (selectedAddress) {
      return activeZones.find(
        z => z.id === selectedAddress.service_area_id || z.pin === selectedAddress.pin
      ) ?? currentZone
    }
    return currentZone
  }, [selectedAddress, activeZones, currentZone])

  const { amount, fee, total, minimumRemaining, savings } = computeLiveCharge(
    subtotalRupees,
    effectiveZone
  )
  const threshold =
    effectiveZone?.deliveryFeePaise && effectiveZone.freeDeliveryAbovePaise != null
      ? effectiveZone.freeDeliveryAbovePaise / 100
      : null

  const discountRupees = appliedCoupon ? Math.round(appliedCoupon.discountPaise / 100) : 0
  const payableTotal = Math.max(0, total - discountRupees)

  const handleApplyCoupon = async () => {
    const code = couponInput.trim().toUpperCase()
    if (!code) return
    setApplyingCoupon(true)
    setCouponMessage('')
    try {
      const res = await timedFetch('/api/coupons/validate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code, subtotalPaise: Math.round(amount * 100) }),
      })
      const data = (await res.json().catch(() => ({}))) as {
        valid?: boolean
        discountPaise?: number
        message?: string
        error?: string
      }
      if (res.ok && data.valid && typeof data.discountPaise === 'number') {
        setAppliedCoupon({ code, discountPaise: data.discountPaise })
        setCouponMessage(`Coupon ${code} applied!`)
      } else {
        setAppliedCoupon(null)
        setCouponMessage(data.message || data.error || 'Invalid or expired coupon.')
      }
    } catch {
      setCouponMessage('Could not validate coupon. Please try again.')
    } finally {
      setApplyingCoupon(false)
    }
  }

  const handleProceedFromCart = () => {
    if (!customerUser) {
      onClose()
      openAuth()
      return
    }
    void fetchAddresses()
    setStep('address')
  }

  const handleDeleteAddress = async (id: string) => {
    const res = await timedFetch(`/api/customer/addresses?id=${encodeURIComponent(id)}`, {
      method: 'DELETE',
    })
    if (res.ok) {
      const next = addresses.filter(a => a.id !== id)
      setFetchedAddresses(next)
      onAddressesUpdated(next)
      if (effectiveSelectedAddressId === id) setSelectedAddressId('')
    }
  }

  const handleSetDefault = async (id: string) => {
    const res = await timedFetch('/api/customer/addresses', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id, isDefault: true }),
    })
    if (res.ok) {
      void fetchAddresses()
    }
  }

  const handlePlaceOrder = async () => {
    if (busyRef.current || !selectedAddress || !isAddressServiceable(selectedAddress)) return
    busyRef.current = true
    setPlacingOrder(true)
    setOrderError('')

    if (!idempotencyKeyRef.current) {
      idempotencyKeyRef.current =
        typeof crypto !== 'undefined' && crypto.randomUUID
          ? crypto.randomUUID()
          : `${Date.now()}-${Math.random().toString(36).slice(2)}`
    }

    try {
      const res = await timedFetch('/api/orders', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Idempotency-Key': idempotencyKeyRef.current,
        },
        body: JSON.stringify({
          customerName:
            ((selectedAddress as Record<string, unknown>).receiver_name as string) ||
            customerProfile.fullName ||
            'Customer',
          phone:
            ((selectedAddress as Record<string, unknown>).receiver_phone as string) ||
            customerProfile.mobile,
          email: customerUser?.email || '',
          addressId: selectedAddress.id,
          address: selectedAddress.address_line,
          houseNo: selectedAddress.house_no,
          building: selectedAddress.building,
          street: selectedAddress.street,
          landmark: selectedAddress.landmark,
          instructions: selectedAddress.instructions,
          pin: selectedAddress.pin,
          locality: selectedAddress.locality,
          serviceAreaId: selectedAddress.service_area_id,
          latitude: selectedAddress.latitude,
          longitude: selectedAddress.longitude,
          deliveryDate: nextDate,
          paymentMethod: 'cod',
          couponCode: appliedCoupon?.code ?? null,
          items: lines.map(l => ({
            productId: l.product.id,
            grams: l.grams,
            cut: l.cut,
            quantity: l.qty,
          })),
        }),
      })

      const data = (await res.json().catch(() => ({}))) as {
        reference?: string
        order?: { reference?: string }
        error?: string
      }

      if (!res.ok) {
        setOrderError(data.error || 'Could not place order. Please try again.')
        return
      }

      const ref = data.reference || data.order?.reference || ''
      idempotencyKeyRef.current = ''
      onOrderPlaced(ref)
      onClose()
      if (ref) {
        router.push(`/checkout/success?ref=${encodeURIComponent(ref)}`)
      }
    } catch {
      setOrderError('Network error while placing order. Please try again.')
    } finally {
      busyRef.current = false
      setPlacingOrder(false)
    }
  }

  if (!open) return null

  const formattedDate = nextDate
    ? new Date(nextDate + 'T00:00:00').toLocaleDateString('en-IN', {
        weekday: 'short',
        day: 'numeric',
        month: 'short',
      })
    : 'Next morning'

  return (
    <>
      <div
        className="fixed inset-0 z-50 flex justify-end bg-slate-900/45 backdrop-blur-[1px] transition-opacity motion-reduce:transition-none"
        role="dialog"
        aria-modal="true"
        aria-label="Shopping cart and checkout"
        onClick={e => {
          if (e.target === e.currentTarget) onClose()
        }}
      >
        <div className="flex h-full w-full flex-col bg-white shadow-2xl sm:w-[440px] lg:w-[460px]">
          {/* Drawer Header */}
          <header className="flex items-center justify-between border-b border-slate-200 px-4 py-3.5">
            <div className="flex items-center gap-2.5">
              {activeStep !== 'cart' && (
                <button
                  type="button"
                  onClick={() => setStep(activeStep === 'payment' ? 'address' : 'cart')}
                  aria-label="Go back"
                  className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-600 hover:bg-slate-100"
                >
                  <ArrowLeft className="h-4 w-4" />
                </button>
              )}
              <div>
                <h2 className="!m-0 !text-[15px] !font-bold !leading-snug text-slate-900">
                  {activeStep === 'cart'
                    ? 'My Cart'
                    : activeStep === 'address'
                    ? 'Select delivery address'
                    : 'Delivery & Payment'}
                </h2>
                {activeStep === 'cart' && lines.length > 0 && (
                  <p className="text-xs text-slate-500">
                    {lines.reduce((s, l) => s + l.qty, 0)} items · {money(payableTotal)}
                  </p>
                )}
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close cart drawer"
              className="flex h-9 w-9 items-center justify-center rounded-lg text-slate-500 transition hover:bg-slate-100 hover:text-slate-900"
            >
              <X className="h-5 w-5" />
            </button>
          </header>

          {/* Drawer Body */}
          <div className="flex-1 overflow-y-auto bg-slate-50/70">
            {activeStep === 'cart' && (
              <>
                {lines.length === 0 ? (
                  <div className="flex h-full flex-col items-center justify-center px-6 py-16 text-center">
                    <div className="mb-4 flex h-16 w-16 items-center justify-center rounded-full bg-blue-50 text-blue-600">
                      <ShoppingBag className="h-8 w-8" />
                    </div>
                    <h3 className="!m-0 !text-[15px] !font-bold text-slate-900">Your cart is empty</h3>
                    <p className="mt-1 text-sm text-slate-500">
                      Add fresh catch for tomorrow morning&apos;s delivery.
                    </p>
                    <button
                      type="button"
                      onClick={() => {
                        onClose()
                        router.push('/shop')
                      }}
                      className="mt-5 rounded-xl bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-blue-700"
                    >
                      Browse Fresh Fish
                    </button>
                  </div>
                ) : (
                  <div className="space-y-3 p-4">
                    {/* Morning Delivery Banner */}
                    <div className="flex items-center gap-3 rounded-xl border border-blue-100 bg-blue-50/80 p-3">
                      <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-blue-600 text-white">
                        <CalendarClock className="h-4 w-4" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="text-xs font-semibold text-blue-950">
                          Fresh Morning Delivery · {formattedDate}
                        </p>
                        <p className="text-[11px] text-blue-700">{deliveryWindow}</p>
                      </div>
                    </div>

                    {/* Free delivery progress */}
                    {threshold !== null && (
                      <div className="rounded-xl border border-slate-200 bg-white p-3">
                        <p className="text-xs font-medium text-slate-700">
                          {amount >= threshold
                            ? 'Free morning delivery unlocked!'
                            : `Add ${money(threshold - amount)} more for free delivery`}
                        </p>
                        <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
                          <div
                            className="h-full rounded-full bg-blue-600 transition-all"
                            style={{ width: `${Math.min(100, (amount / threshold) * 100)}%` }}
                          />
                        </div>
                      </div>
                    )}

                    {/* Cart Items */}
                    <div className="divide-y divide-slate-100 rounded-xl border border-slate-200 bg-white">
                      {lines.map(line => {
                        const prod = line.product as StorefrontProduct
                        const isUnavailable = unavailableLines.has(line.id)
                        return (
                          <div key={line.id} className="flex gap-3 p-3">
                            <div className="h-16 w-16 shrink-0 overflow-hidden rounded-lg bg-slate-100">
                              {prod.imagePath ? (
                                // eslint-disable-next-line @next/next/no-img-element
                                <img
                                  src={prod.imagePath}
                                  alt={prod.name}
                                  className="h-full w-full object-cover"
                                />
                              ) : (
                                <div className="flex h-full w-full items-center justify-center text-xs text-slate-400">
                                  Fish
                                </div>
                              )}
                            </div>
                            <div className="min-w-0 flex-1">
                              <div className="flex items-start justify-between gap-2">
                                <p className="truncate text-sm font-semibold text-slate-900">
                                  {prod.name}
                                </p>
                                <button
                                  type="button"
                                  onClick={() => changeQty(line.id, 0)}
                                  aria-label={`Remove ${prod.name}`}
                                  className="text-slate-400 hover:text-rose-600"
                                >
                                  <Trash2 className="h-4 w-4" />
                                </button>
                              </div>
                              <p className="text-xs text-slate-500">
                                {weight(line.grams)} · {line.cut}
                              </p>
                              {isUnavailable && (
                                <p className="mt-1 text-[11px] font-medium text-rose-600">
                                  Unavailable — remove to continue
                                </p>
                              )}
                              <div className="mt-2 flex items-center justify-between">
                                <div className="inline-flex items-center rounded-lg border border-blue-200 bg-blue-50/50">
                                  <button
                                    type="button"
                                    onClick={() => changeQty(line.id, line.qty - 1)}
                                    aria-label={`Decrease ${prod.name} quantity`}
                                    className="flex h-7 w-7 items-center justify-center text-blue-700 hover:bg-blue-100"
                                  >
                                    <Minus className="h-3.5 w-3.5" />
                                  </button>
                                  <span className="min-w-[24px] text-center text-xs font-semibold text-slate-900">
                                    {line.qty}
                                  </span>
                                  <button
                                    type="button"
                                    onClick={() => changeQty(line.id, line.qty + 1)}
                                    aria-label={`Increase ${prod.name} quantity`}
                                    className="flex h-7 w-7 items-center justify-center text-blue-700 hover:bg-blue-100"
                                  >
                                    <Plus className="h-3.5 w-3.5" />
                                  </button>
                                </div>
                                <span className="text-sm font-semibold text-slate-900">
                                  {money(lineTotal(line))}
                                </span>
                              </div>
                            </div>
                          </div>
                        )
                      })}
                    </div>

                    {/* Coupon */}
                    {couponsEnabled && (
                      <div className="rounded-xl border border-slate-200 bg-white p-3">
                        <div className="flex items-center gap-2">
                          <Tag className="h-4 w-4 text-blue-600" />
                          <input
                            type="text"
                            value={couponInput}
                            onChange={e => setCouponInput(e.target.value)}
                            placeholder="Enter coupon code"
                            aria-label="Coupon code"
                            className="flex-1 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none"
                          />
                          {appliedCoupon ? (
                            <button
                              type="button"
                              onClick={() => {
                                setAppliedCoupon(null)
                                setCouponInput('')
                                setCouponMessage('')
                              }}
                              className="text-xs font-semibold text-rose-600 hover:underline"
                            >
                              Remove
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={handleApplyCoupon}
                              disabled={applyingCoupon || !couponInput.trim()}
                              className="rounded-lg bg-blue-50 px-3 py-1.5 text-xs font-semibold text-blue-700 hover:bg-blue-100 disabled:opacity-50"
                            >
                              {applyingCoupon ? 'Applying...' : 'Apply'}
                            </button>
                          )}
                        </div>
                        {couponMessage && (
                          <p
                            className={`mt-1.5 text-xs ${
                              appliedCoupon ? 'text-emerald-700' : 'text-rose-600'
                            }`}
                          >
                            {couponMessage}
                          </p>
                        )}
                      </div>
                    )}

                    {/* Bill Details */}
                    <div className="rounded-xl border border-slate-200 bg-white p-3.5 text-xs">
                      <h3 className="!mb-2 !mt-0 !text-[13px] !font-bold text-slate-900">Bill Details</h3>
                      <dl className="space-y-1.5 text-slate-600">
                        <div className="flex justify-between">
                          <dt>Item Subtotal</dt>
                          <dd className="font-medium text-slate-900">{money(amount)}</dd>
                        </div>
                        <div className="flex justify-between">
                          <dt>Delivery Charge</dt>
                          <dd className="font-medium text-slate-900">
                            {effectiveZone ? (fee > 0 ? money(fee) : 'Free') : 'Select location'}
                          </dd>
                        </div>
                        {savings > 0 && (
                          <div className="flex justify-between text-emerald-700">
                            <dt>Free Delivery Savings</dt>
                            <dd>-{money(savings)}</dd>
                          </div>
                        )}
                        {discountRupees > 0 && (
                          <div className="flex justify-between text-emerald-700">
                            <dt>Coupon Discount ({appliedCoupon?.code})</dt>
                            <dd>-{money(discountRupees)}</dd>
                          </div>
                        )}
                        <div className="flex justify-between border-t border-slate-100 pt-2 text-sm font-bold text-slate-900">
                          <dt>To Pay</dt>
                          <dd>{money(payableTotal)}</dd>
                        </div>
                      </dl>
                    </div>

                    {/* Cancellation Policy */}
                    <div className="rounded-xl border border-slate-200 bg-white p-3.5 text-xs text-slate-600">
                      <p className="font-semibold text-slate-900">Cancellation Policy</p>
                      <p className="mt-1 leading-relaxed">
                        Orders can be cancelled before 9:00 PM IST the evening prior to your scheduled morning delivery.{' '}
                        <Link
                          href="/policies"
                          onClick={onClose}
                          className="font-medium text-blue-600 hover:underline"
                        >
                          Read full policy
                        </Link>
                      </p>
                    </div>
                  </div>
                )}
              </>
            )}

            {activeStep === 'address' && (
              <div className="space-y-3 p-4">
                <button
                  type="button"
                  onClick={() => {
                    setEditingAddress(null)
                    setAddressModalOpen(true)
                  }}
                  className="flex w-full items-center justify-center gap-2 rounded-xl border-2 border-dashed border-blue-300 bg-blue-50/60 px-4 py-3 text-sm font-semibold text-blue-700 transition hover:bg-blue-50"
                >
                  <Plus className="h-4 w-4" />
                  Add a New Address
                </button>

                {loadingAddresses ? (
                  <div className="space-y-2.5">
                    {[1, 2].map(i => (
                      <div key={i} className="h-24 animate-pulse rounded-xl bg-slate-200/70" />
                    ))}
                  </div>
                ) : addresses.length === 0 ? (
                  <div className="rounded-xl border border-slate-200 bg-white p-6 text-center">
                    <MapPin className="mx-auto mb-2 h-7 w-7 text-slate-400" />
                    <p className="text-sm font-medium text-slate-900">No saved addresses yet</p>
                    <p className="mt-1 text-xs text-slate-500">
                      Add your delivery address to continue with morning delivery.
                    </p>
                  </div>
                ) : (
                  <div className="space-y-2.5">
                    {addresses.map(addr => {
                      const serviceable = isAddressServiceable(addr)
                      const selected = selectedAddressId === addr.id
                      const Icon = getLabelIcon(addr.label)
                      return (
                        <div
                          key={addr.id}
                          onClick={() => {
                            if (serviceable) setSelectedAddressId(addr.id)
                          }}
                          className={`rounded-xl border bg-white p-3.5 transition ${
                            !serviceable
                              ? 'cursor-not-allowed border-slate-200 opacity-70'
                              : selected
                              ? 'cursor-pointer border-blue-600 ring-2 ring-blue-600/15'
                              : 'cursor-pointer border-slate-200 hover:border-blue-300'
                          }`}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="flex items-center gap-2">
                              <span className="inline-flex items-center gap-1 rounded-md bg-slate-100 px-2 py-0.5 text-xs font-semibold text-slate-800">
                                <Icon className="h-3 w-3 text-blue-600" />
                                {addr.label || 'Home'}
                              </span>
                              {addr.is_default && (
                                <span className="rounded-full bg-blue-50 px-2 py-0.5 text-[10px] font-semibold text-blue-700">
                                  Default
                                </span>
                              )}
                              {serviceable ? (
                                <span className="inline-flex items-center gap-0.5 text-[11px] font-medium text-emerald-700">
                                  <CheckCircle2 className="h-3 w-3" /> Serviceable
                                </span>
                              ) : (
                                <span className="inline-flex items-center gap-0.5 text-[11px] font-medium text-rose-600">
                                  <AlertCircle className="h-3 w-3" /> Not serviceable
                                </span>
                              )}
                            </div>
                            {selected && serviceable && (
                              <span className="flex h-5 w-5 items-center justify-center rounded-full bg-blue-600 text-white">
                                <Check className="h-3 w-3" />
                              </span>
                            )}
                          </div>

                          <p className="mt-2 text-xs leading-relaxed text-slate-700">
                            {addr.address_line}
                            {addr.pin ? ` - ${addr.pin}` : ''}
                          </p>

                          <div className="mt-2.5 flex items-center gap-3 border-t border-slate-100 pt-2 text-[11px] font-medium text-slate-500">
                            <button
                              type="button"
                              onClick={e => {
                                e.stopPropagation()
                                setEditingAddress(addr)
                                setAddressModalOpen(true)
                              }}
                              className="inline-flex items-center gap-1 hover:text-blue-600"
                            >
                              <Pencil className="h-3 w-3" /> Edit
                            </button>
                            {!addr.is_default && (
                              <button
                                type="button"
                                onClick={e => {
                                  e.stopPropagation()
                                  void handleSetDefault(addr.id)
                                }}
                                className="inline-flex items-center gap-1 hover:text-blue-600"
                              >
                                <Star className="h-3 w-3" /> Set Default
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={e => {
                                e.stopPropagation()
                                void handleDeleteAddress(addr.id)
                              }}
                              className="ml-auto inline-flex items-center gap-1 text-rose-600 hover:text-rose-700"
                            >
                              <Trash2 className="h-3 w-3" /> Delete
                            </button>
                          </div>
                        </div>
                      )
                    })}
                  </div>
                )}
              </div>
            )}

            {activeStep === 'payment' && selectedAddress && (
              <div className="space-y-3 p-4">
                {orderError && (
                  <div role="alert" className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-700">
                    <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                    <span>{orderError}</span>
                  </div>
                )}

                {/* Selected Address */}
                <div className="rounded-xl border border-slate-200 bg-white p-3.5">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-slate-900">
                      Delivering to {selectedAddress.label || 'Home'}
                    </span>
                    <button
                      type="button"
                      onClick={() => setStep('address')}
                      className="text-xs font-semibold text-blue-600 hover:underline"
                    >
                      Change
                    </button>
                  </div>
                  <p className="mt-1 text-xs text-slate-600">
                    {selectedAddress.address_line} - {selectedAddress.pin}
                  </p>
                </div>

                {/* Morning Delivery Schedule */}
                <div className="rounded-xl border border-slate-200 bg-white p-3.5">
                  <h3 className="text-xs font-semibold text-slate-900">Morning Delivery Schedule</h3>
                  <div className="mt-2 flex items-center gap-2.5 rounded-lg border border-blue-200 bg-blue-50/70 p-2.5">
                    <CalendarClock className="h-4 w-4 text-blue-600" />
                    <div>
                      <p className="text-xs font-semibold text-slate-900">{formattedDate}</p>
                      <p className="text-[11px] text-slate-600">{deliveryWindow}</p>
                    </div>
                  </div>
                </div>

                {/* Payment Method: COD */}
                <div className="rounded-xl border border-slate-200 bg-white p-3.5">
                  <h3 className="text-xs font-semibold text-slate-900">Payment Method</h3>
                  <div className="mt-2 flex items-center justify-between rounded-lg border border-blue-600 bg-blue-50/50 p-3">
                    <div className="flex items-center gap-2.5">
                      <Banknote className="h-5 w-5 text-blue-600" />
                      <div>
                        <p className="text-xs font-semibold text-slate-900">Cash on Delivery (COD)</p>
                        <p className="text-[11px] text-slate-500">Pay via cash or UPI at your doorstep</p>
                      </div>
                    </div>
                    <CheckCircle2 className="h-4 w-4 text-blue-600" />
                  </div>
                </div>

                {/* Final Bill */}
                <div className="rounded-xl border border-slate-200 bg-white p-3.5 text-xs">
                  <div className="flex justify-between font-bold text-slate-900">
                    <span>Total Payable (COD)</span>
                    <span>{money(payableTotal)}</span>
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Sticky Bottom Bar */}
          {lines.length > 0 && (
            <footer className="sticky bottom-0 border-t border-slate-200 bg-white p-4">
              {activeStep === 'cart' && (
                <>
                  {minimumRemaining > 0 && (
                    <p className="mb-2 text-center text-xs font-medium text-amber-700">
                      Add {money(minimumRemaining)} more to reach the minimum order.
                    </p>
                  )}
                  {!deliveryOpen ? (
                    <button
                      type="button"
                      onClick={() => {
                        onClose()
                        onSelectLocation()
                      }}
                      className="flex w-full items-center justify-center gap-2 rounded-xl bg-blue-600 px-4 py-3 text-sm font-semibold text-white hover:bg-blue-700"
                    >
                      Choose Delivery Location
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={minimumRemaining > 0 || unavailableLines.size > 0}
                      onClick={handleProceedFromCart}
                      className="flex w-full items-center justify-between rounded-xl bg-blue-600 px-4 py-3 text-sm font-semibold text-white shadow-sm transition hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      <span>{money(payableTotal)} · Total</span>
                      <span className="inline-flex items-center gap-1">
                        Proceed <ArrowRight className="h-4 w-4" />
                      </span>
                    </button>
                  )}
                </>
              )}

              {activeStep === 'address' && (
                <button
                  type="button"
                  disabled={!selectedAddress || !isAddressServiceable(selectedAddress)}
                  onClick={() => setStep('payment')}
                  className="flex w-full items-center justify-center gap-2 rounded-xl bg-blue-600 px-4 py-3 text-sm font-semibold text-white shadow-sm transition hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  Continue to Delivery & Payment
                  <ArrowRight className="h-4 w-4" />
                </button>
              )}

              {activeStep === 'payment' && (
                <button
                  type="button"
                  disabled={placingOrder}
                  onClick={handlePlaceOrder}
                  className="flex w-full items-center justify-center gap-2 rounded-xl bg-blue-600 px-4 py-3 text-sm font-semibold text-white shadow-sm transition hover:bg-blue-700 disabled:opacity-60"
                >
                  {placingOrder && <Loader2 className="h-4 w-4 animate-spin" />}
                  {placingOrder ? 'Placing Order...' : `Place Order · ${money(payableTotal)}`}
                </button>
              )}
            </footer>
          )}
        </div>
      </div>

      {/* Add / Edit Address Modal */}
      {addressModalOpen && (
        <AddressFormModal
          key={editingAddress?.id ?? 'new'}
          open={addressModalOpen}
          onClose={() => {
            setAddressModalOpen(false)
            setEditingAddress(null)
          }}
          zones={deliveryCtx.zones}
          localities={deliveryCtx.localities}
          editingAddress={editingAddress}
          customerProfile={customerProfile}
          onSaved={(saved, serviceable) => {
            void fetchAddresses()
            if (serviceable) {
              setSelectedAddressId(saved.id)
            }
          }}
        />
      )}
    </>
  )
}

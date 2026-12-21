'use client'

import { timedFetch } from '@/lib/timed-fetch'
import { DashboardSkeleton, DeliveryLoader } from '@/components/loading'
import { supabaseBrowser } from '../../lib/supabase-browser'
import { useEffect, useMemo, useState } from 'react'
import dynamic from 'next/dynamic'
import {
  AlertTriangle,
  CheckCircle2,
  MapPin,
  Navigation,
  Phone,
  Truck,
  X,
} from 'lucide-react'
import { haversineDistanceKm, isValidCoordinates, startNavigation } from '../../lib/map-config'

const MapPreview = dynamic(() => import('../map/MapPreview'), {
  ssr: false,
  loading: () => (
    <div className="flex h-56 w-full items-center justify-center rounded-xl bg-slate-100">
      <DeliveryLoader />
    </div>
  ),
})

export type AssignedOrder = {
  id: string
  order_ref?: string
  customer_name?: string
  customer_phone?: string
  delivery_address_snapshot?: {
    house?: string
    building?: string
    street?: string
    area?: string
    landmark?: string
    instructions?: string
    pin?: string
  } | null
  delivery_latitude?: number | null
  delivery_longitude?: number | null
  delivery_pincode?: string | null
  delivery_date?: string | null
  delivery_status: string
  payment_method?: string
  total_amount?: number
  items?: Array<{ name?: string; quantity?: number; weight?: string }>
}

async function partnerHeaders() {
  const session = (await supabaseBrowser()?.auth.getSession())?.data.session
  return {Authorization: 'Bearer ' + (session?.access_token ?? ''), 'Content-Type':'application/json'}
}

export default function DeliveryPartnerDashboard() {
  const [orders, setOrders] = useState<AssignedOrder[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [activeTab, setActiveTab] = useState<'pending' | 'out' | 'completed' | 'failed'>('pending')
  const [mapOrder, setMapOrder] = useState<AssignedOrder | null>(null)
  const [partnerGps, setPartnerGps] = useState<{ lat: number; lng: number } | null>(null)
  const [issueOrder, setIssueOrder] = useState<AssignedOrder | null>(null)
  const [issueReason, setIssueReason] = useState('')

  const loadOrders = async () => {
    setLoading(true)
    setError(null)
    try {
      const res = await timedFetch('/api/delivery/partner/orders', {headers:await partnerHeaders()})
      const data = await res.json()
      if (!res.ok) {
        setError(data.error || 'Unable to load assigned deliveries.')
      } else {
        setOrders(data.orders || [])
      }
    } catch {
      setError('Network error while loading deliveries.')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    const timer = setTimeout(loadOrders, 0)
    return () => clearTimeout(timer)
  }, [])

  const requestPartnerGps = () => {
    if (typeof window !== 'undefined' && 'geolocation' in navigator) {
      navigator.geolocation.getCurrentPosition(
        pos => {
          setPartnerGps({ lat: pos.coords.latitude, lng: pos.coords.longitude })
        },
        () => {
          // Optional GPS; ignore if denied
        },
        { enableHighAccuracy: true, timeout: 8000 }
      )
    }
  }

  const [updating,setUpdating] = useState(false)
  const updateStatus = async (orderId: string, nextStatus: string, failureReason?: string) => {
    if (updating) return false
    setUpdating(true)
    try {
      const res = await timedFetch('/api/delivery/partner/orders', {
        method: 'PATCH',
        headers: await partnerHeaders(),
        body: JSON.stringify({ orderId, nextStatus, failureReason }),
      })
      if (res.ok) {
        await loadOrders()
        return true
      }
    } catch {
      setError('Unable to confirm delivery status. Refresh your assignments.')
      return false
    } finally {
      setUpdating(false)
    }
    setError('Delivery status could not be updated. Refresh your assignments.')
    return false
  }

  const [todayOnly,setTodayOnly]=useState(true)
  const today=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Kolkata',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date())
  const filteredOrders = useMemo(() => {
    return orders.filter(o => {
      if (todayOnly && o.delivery_date!==today) return false
      if (activeTab === 'pending') return o.delivery_status === 'Assigned' || o.delivery_status === 'Rescheduled'
      if (activeTab === 'out') return o.delivery_status === 'Out for Delivery'
      if (activeTab === 'completed') return o.delivery_status === 'Delivered'
      return o.delivery_status === 'Delivery Failed' || o.delivery_status === 'Cancelled'
    })
  }, [orders, activeTab, todayOnly, today])

  const cashToCollect = useMemo(() => {
    return orders
      .filter(
        o =>
          o.payment_method?.toLowerCase() === 'cod' &&
          o.delivery_status !== 'Delivered' &&
          o.delivery_status !== 'Cancelled'
      )
      .reduce((sum, o) => sum + (o.total_amount || 0), 0)
  }, [orders])

  const formatAddress = (o: AssignedOrder) => {
    const a = o.delivery_address_snapshot
    if (!a) return `PIN ${o.delivery_pincode || ''}`
    return [a.house, a.building, a.street, a.area, o.delivery_pincode || a.pin]
      .filter(Boolean)
      .join(', ')
  }

  return (
    <div className="delivery-partner-screen mx-auto max-w-3xl px-4 py-6 space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900">Delivery Partner Dashboard</h1>
          <p className="text-xs text-slate-600">Morning Fresh Fish Deliveries</p>
          {error && <a href="/login?redirect=/delivery">Sign in to your delivery account</a>}
        </div>
        <div className="rounded-xl border border-teal-200 bg-teal-50 px-4 py-2 text-right">
          <div className="text-[11px] font-semibold uppercase text-teal-700">Cash to Collect (COD)</div>
          <div className="text-base font-bold text-teal-900">₹{cashToCollect.toFixed(0)}</div>
        </div>
      </div>

      <label><input type="checkbox" checked={todayOnly} onChange={e=>setTodayOnly(e.target.checked)}/> Today’s deliveries only</label>
      <div className="grid grid-cols-4 gap-2 rounded-xl bg-slate-100 p-1">
        {(
          [
            ['pending', 'Pending'],
            ['out', 'Out'],
            ['completed', 'Delivered'],
            ['failed', 'Failed'],
          ] as const
        ).map(([key, label]) => (
          <button
            key={key}
            type="button"
            onClick={() => setActiveTab(key)}
            className={`rounded-lg py-2 text-xs font-semibold transition ${
              activeTab === key
                ? 'bg-white text-teal-800 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {updating && <DeliveryLoader />}
      {loading && !orders.length && <DashboardSkeleton orders />}

      {error && (
        <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">
          {error} <button onClick={loadOrders}>Retry</button>
        </div>
      )}

      {!loading && !error && filteredOrders.length === 0 && (
        <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
          No deliveries in this category.
        </div>
      )}

      <div className="space-y-4">
        {filteredOrders.map(order => {
          const hasCoords = isValidCoordinates(order.delivery_latitude, order.delivery_longitude)
          const fullAddr = formatAddress(order)

          return (
            <div
              key={order.id}
              className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs space-y-3"
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <span className="text-xs font-bold uppercase tracking-wide text-teal-700">
                    {order.order_ref || order.id.slice(0, 8)}
                  </span>
                  <h2 className="text-base font-bold text-slate-900">
                    {order.customer_name || 'Customer'}
                  </h2>
                </div>
                <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold text-slate-700">
                  {order.delivery_status}
                </span>
              </div>

              <div className="space-y-1 text-sm text-slate-700">
                <p className="font-medium">{fullAddr}</p>
                {order.delivery_address_snapshot?.landmark && (
                  <p className="text-xs text-slate-500">
                    Landmark: {order.delivery_address_snapshot.landmark}
                  </p>
                )}
                {order.delivery_address_snapshot?.instructions && (
                  <p className="text-xs text-amber-700 bg-amber-50 rounded-md px-2 py-1">
                    Note: {order.delivery_address_snapshot.instructions}
                  </p>
                )}
              </div>

              {order.items && order.items.length > 0 && (
                <div className="rounded-lg bg-slate-50 p-2.5 text-xs text-slate-700 space-y-1">
                  {order.items.map((item, idx) => (
                    <div key={idx} className="flex justify-between">
                      <span>{item.name}</span>
                      <span className="font-semibold">
                        x{item.quantity ?? 1} {item.weight ? `(${item.weight})` : ''}
                      </span>
                    </div>
                  ))}
                </div>
              )}

              <div className="flex items-center justify-between text-xs font-semibold text-slate-600 pt-1">
                <span>Payment: {order.payment_method || 'Online'}</span>
                <span>
                  {order.payment_method?.toLowerCase() === 'cod'
                    ? `Collect ₹${order.total_amount ?? 0}`
                    : 'Paid'}
                </span>
              </div>

              {/* Touch-friendly Action Buttons */}
              <div className="grid grid-cols-2 gap-2 pt-2">
                {order.customer_phone && (
                  <a
                    href={`tel:${order.customer_phone}`}
                    className="flex items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white py-3 text-xs font-semibold text-slate-800 hover:bg-slate-50"
                  >
                    <Phone className="h-4 w-4 text-teal-700" />
                    <span>Call Customer</span>
                  </a>
                )}

                <button
                  type="button"
                  onClick={() => {
                    requestPartnerGps()
                    setMapOrder(order)
                  }}
                  className="flex items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white py-3 text-xs font-semibold text-slate-800 hover:bg-slate-50"
                >
                  <MapPin className="h-4 w-4 text-teal-700" />
                  <span>View Location</span>
                </button>

                <button
                  type="button"
                  onClick={() =>
                    startNavigation(
                      order.delivery_latitude,
                      order.delivery_longitude,
                      fullAddr
                    )
                  }
                  className="col-span-2 flex items-center justify-center gap-2 rounded-xl bg-teal-700 py-3.5 text-sm font-bold text-white shadow-sm hover:bg-teal-800"
                >
                  <Navigation className="h-4 w-4" />
                  <span>
                    {hasCoords ? 'Start Navigation (Google Maps)' : 'Navigate via Address (Approx.)'}
                  </span>
                </button>

                {(order.delivery_status === 'Assigned' || order.delivery_status === 'Rescheduled') && (
                  <button
                    type="button"
                    disabled={updating} onClick={() => updateStatus(order.id, 'Out for Delivery')}
                    className="col-span-2 flex items-center justify-center gap-2 rounded-xl bg-blue-600 py-3 text-xs font-bold text-white hover:bg-blue-700"
                  >
                    <Truck className="h-4 w-4" />
                    <span>Start Delivery</span>
                  </button>
                )}

                {order.delivery_status === 'Out for Delivery' && (
                  <>
                    <button
                      type="button"
                      disabled={updating} onClick={() => updateStatus(order.id, 'Delivered')}
                      className="flex items-center justify-center gap-2 rounded-xl bg-emerald-600 py-3 text-xs font-bold text-white hover:bg-emerald-700"
                    >
                      <CheckCircle2 className="h-4 w-4" />
                      <span>Mark Delivered</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setIssueOrder(order)}
                      className="flex items-center justify-center gap-2 rounded-xl bg-amber-600 py-3 text-xs font-bold text-white hover:bg-amber-700"
                    >
                      <AlertTriangle className="h-4 w-4" />
                      <span>Report Issue</span>
                    </button>
                  </>
                )}
              </div>
            </div>
          )
        })}
      </div>

      {/* View Location Modal */}
      {mapOrder && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4">
          <div className="max-h-[90dvh] overflow-y-auto overscroll-contain w-full max-w-lg rounded-2xl bg-white p-4 space-y-3 shadow-2xl">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900">
                Delivery Location — {mapOrder.customer_name}
              </h3>
              <button
                type="button"
                onClick={() => setMapOrder(null)}
                className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {typeof mapOrder.delivery_latitude === 'number' &&
            typeof mapOrder.delivery_longitude === 'number' &&
            isValidCoordinates(mapOrder.delivery_latitude, mapOrder.delivery_longitude) ? (
              <>
                <MapPreview
                  latitude={mapOrder.delivery_latitude}
                  longitude={mapOrder.delivery_longitude}
                  partnerLat={partnerGps?.lat}
                  partnerLng={partnerGps?.lng}
                  heightClassName="h-64"
                />
                {partnerGps && (
                  <p className="text-xs text-slate-600">
                    Approximate aerial distance:{' '}
                    <strong>
                      {haversineDistanceKm(
                        partnerGps.lat,
                        partnerGps.lng,
                        mapOrder.delivery_latitude,
                        mapOrder.delivery_longitude
                      ).toFixed(2)}{' '}
                      km
                    </strong>{' '}
                    (Use Google Maps for actual road directions).
                  </p>
                )}
              </>
            ) : (
              <div className="rounded-xl bg-amber-50 p-4 text-xs text-amber-800">
                Exact GPS coordinates are not available for this order. Use address-based navigation.
              </div>
            )}

            <button
              type="button"
              onClick={() =>
                startNavigation(
                  mapOrder.delivery_latitude,
                  mapOrder.delivery_longitude,
                  formatAddress(mapOrder)
                )
              }
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-teal-700 py-3 text-sm font-bold text-white hover:bg-teal-800"
            >
              <Navigation className="h-4 w-4" />
              <span>Start Navigation</span>
            </button>
          </div>
        </div>
      )}

      {/* Report Issue Modal */}
      {issueOrder && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4">
          <div className="w-full max-w-md rounded-2xl bg-white p-5 space-y-3 shadow-2xl">
            <h3 className="text-base font-bold text-slate-900">Report Delivery Issue</h3>
            <textarea
              rows={3}
              value={issueReason}
              onChange={e => setIssueReason(e.target.value)}
              placeholder="e.g. Customer unreachable, wrong address..."
              className="w-full rounded-xl border border-slate-300 p-3 text-sm focus:border-teal-600 focus:outline-none"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  setIssueOrder(null)
                  setIssueReason('')
                }}
                className="rounded-lg px-4 py-2 text-sm text-slate-600 hover:bg-slate-100"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={updating}
                onClick={async () => {
                  if (!await updateStatus(issueOrder.id, 'Delivery Failed', issueReason || 'Delivery failed')) return
                  setIssueOrder(null)
                  setIssueReason('')
                }}
                className="rounded-lg bg-amber-600 px-4 py-2 text-sm font-semibold text-white hover:bg-amber-700"
              >
                Submit Issue
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

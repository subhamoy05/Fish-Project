'use client'

import { StoreImage } from '@/components/shared/StoreImage'
import { OrderReviews } from '@/components/Reviews'
import { timedFetch } from '@/lib/timed-fetch'
import { ButtonLoader, DashboardSkeleton } from '@/components/loading'
import { DeliveryCode } from '@/components/delivery/Operations'
import { useCallback, useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import {
  Calendar,
  ChevronRight,
  Clock,
  MapPin,
  Package,
  RefreshCw,
  Search,
  ShoppingBag,
  XCircle,
} from 'lucide-react'
import {
  DEFAULT_CANCELLATION_SUPPORT_MESSAGE,
  getCustomerCancellationEligibility,
} from '../../lib/cancellation'
import { supabaseBrowser } from '../../lib/supabase-browser'
import { CancelOrderModal, type CancelOrderModalOrder } from './CancelOrderModal'

interface OrderItemRecord {
  id?: string
  product_id?: string
  product_name?: string
  quantity?: number
  unit_price_paise?: number
  weight_label?: string | null
  preparation_style?: string | null
  image_url?: string | null
}

interface OrderRecord {
  id: string
  reference: string
  status: string
  payment_method?: string
  payment_status?: string
  total_paise: number
  delivery_date?: string | null
  delivery_slot?: string | null
  delivery_address?: string | null
  created_at: string
  cancelled_at?: string | null
  cancellation_reason?: string | null
  refund_status?: string | null
  refund_amount_paise?: number | null
  order_items?: OrderItemRecord[]
}

const TIMELINE_STEPS = ['pending_payment', 'confirmed', 'preparing', 'packed', 'out_for_delivery', 'delivered'] as const

const STATUS_LABELS: Record<string, string> = {
  pending_payment: 'Pending',
  confirmed: 'Confirmed',
  preparing: 'Preparing',
  packed: 'Packed',
  out_for_delivery: 'Out for Delivery',
  delivered: 'Delivered',
  cancelled: 'Cancelled',
}

function getStatusBadgeClass(status: string) {
  if (status === 'cancelled') return 'bg-red-50 text-red-700 border-red-200'
  if (status === 'delivered') return 'bg-emerald-50 text-emerald-700 border-emerald-200'
  if (status === 'out_for_delivery') return 'bg-sky-50 text-sky-700 border-sky-200'
  return 'bg-[#EEF6FF] text-[#0D6EFD] border-[#CFE2FF]'
}

export function MyOrdersView() {
  const router = useRouter()
  const [orders, setOrders] = useState<OrderRecord[]>([])
  const [loading, setLoading] = useState(true)
  const [tab, setTab] = useState<'all' | 'active' | 'delivered' | 'cancelled'>('all')
  const [searchQuery, setSearchQuery] = useState('')
  const [dateFilter, setDateFilter] = useState('')
  const [cancelTarget, setCancelTarget] = useState<CancelOrderModalOrder | null>(null)
  const [toast, setToast] = useState<{ type: 'success' | 'error'; text: string } | null>(null)
  const [reorderingRef, setReorderingRef] = useState<string | null>(null)
  const [settings, setSettings] = useState<{
    customerCancellationEnabled: boolean
    cutoffEnabled: boolean
    cutoffTime: string
    allowedStatuses: string[]
    supportMessage: string
  }>({
    customerCancellationEnabled: true,
    cutoffEnabled: true,
    cutoffTime: '23:00',
    allowedStatuses: ['pending_payment', 'confirmed'],
    supportMessage: DEFAULT_CANCELLATION_SUPPORT_MESSAGE,
  })

  const [loadError,setLoadError] = useState(false)
  const fetchOrders = useCallback(async () => {
    try {
      const supabase = supabaseBrowser()
      if (!supabase) {
        setLoading(false)
        return
      }

      const {
        data: { session },
      } = await supabase.auth.getSession()

      if (!session?.user) {
        setOrders([])
        setLoading(false)
        return
      }

      const [{ data: orderRows, error: queryError }, { data: delSettings }] = await Promise.all([
        supabase
          .from('orders')
          .select('*, order_items(*)')
          .eq('customer_id', session.user.id)
          .order('created_at', { ascending: false }),
        supabase
          .from('delivery_settings')
          .select(
            'customer_cancellation_enabled, cancellation_cutoff_enabled, cancellation_cutoff_time, allowed_cancellation_statuses, cancellation_support_message'
          )
          .limit(1)
          .maybeSingle(),
      ])

      if (queryError) throw queryError
      if (delSettings) {
        setSettings({
          customerCancellationEnabled: delSettings.customer_cancellation_enabled ?? true,
          cutoffEnabled: delSettings.cancellation_cutoff_enabled ?? true,
          cutoffTime: delSettings.cancellation_cutoff_time ?? '23:00',
          allowedStatuses: delSettings.allowed_cancellation_statuses ?? ['pending_payment', 'confirmed'],
          supportMessage: delSettings.cancellation_support_message ?? DEFAULT_CANCELLATION_SUPPORT_MESSAGE,
        })
      }

      setOrders((orderRows as OrderRecord[]) ?? [])
      setLoadError(false)
    } catch {
      setLoadError(true)
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    const request = window.setTimeout(() => { void fetchOrders() }, 0)
    return () => window.clearTimeout(request)
  }, [fetchOrders])

  // Supabase Realtime subscription for customer's own orders
  useEffect(() => {
    const supabase = supabaseBrowser()
    if (!supabase) return

    let channel: ReturnType<typeof supabase.channel> | null = null
    void (async () => {
      const {
        data: { session },
      } = await supabase.auth.getSession()
      if (!session?.user) return
      channel = supabase
        .channel(`customer-orders-${session.user.id}`)
        .on(
          'postgres_changes',
          {
            event: '*',
            schema: 'public',
            table: 'orders',
            filter: `customer_id=eq.${session.user.id}`,
          },
          () => {
            fetchOrders()
          }
        )
        .subscribe()
    })()

    return () => {
      if (channel) supabase.removeChannel(channel)
    }
  }, [fetchOrders])

  const filteredOrders = useMemo(() => {
    return orders.filter((o) => {
      if (tab === 'active' && (o.status === 'delivered' || o.status === 'cancelled')) return false
      if (tab === 'delivered' && o.status !== 'delivered') return false
      if (tab === 'cancelled' && o.status !== 'cancelled') return false

      if (searchQuery.trim()) {
        const q = searchQuery.trim().toLowerCase()
        if (!o.reference.toLowerCase().includes(q)) return false
      }

      if (dateFilter) {
        const orderDate = (o.created_at ?? '').slice(0, 10)
        if (orderDate !== dateFilter) return false
      }

      return true
    })
  }, [orders, tab, searchQuery, dateFilter])

  async function handleReorder(reference: string) {
    setReorderingRef(reference)
    setToast(null)
    try {
      const supabase = supabaseBrowser()
      const session = supabase ? (await supabase.auth.getSession()).data.session : null
      const headers: Record<string, string> = { 'Content-Type': 'application/json' }
      if (session?.access_token) headers.Authorization = `Bearer ${session.access_token}`

      const res = await timedFetch(`/api/orders/${encodeURIComponent(reference)}/reorder`, {
        method: 'POST',
        headers,
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(data.error || 'Could not reorder items.')

      if (Array.isArray(data.availableItems) && data.availableItems.length > 0 && typeof window !== 'undefined') {
        const existingCart = JSON.parse(window.localStorage.getItem('tazamachh_cart') || '[]')
        const merged = [...existingCart]
        for (const item of data.availableItems) {
          merged.push({
            productId: item.productId,
            name: item.name,
            quantity: item.quantity,
            pricePaise: item.pricePaise,
            weightLabel: item.weightLabel,
            preparationStyle: item.preparationStyle,
            imageUrl: item.imageUrl,
          })
        }
        window.localStorage.setItem('tazamachh_cart', JSON.stringify(merged))
      }

      setToast({ type: 'success', text: data.message || 'Items added to cart.' })
      router.push('/cart')
    } catch (err) {
      setToast({
        type: 'error',
        text: err instanceof Error ? err.message : 'Unable to reorder right now.',
      })
    } finally {
      setReorderingRef(null)
    }
  }

  return (
    <div className="min-h-screen bg-[#F7FAFD] pb-20 pt-6">
      <div className="mx-auto max-w-5xl px-4 sm:px-6">
        {/* Breadcrumb */}
        <nav aria-label="Breadcrumb" className="mb-4 flex items-center gap-1.5 text-xs text-[#5A738C]">
          <Link href="/" className="hover:text-[#0D6EFD]">
            Home
          </Link>
          <ChevronRight className="h-3.5 w-3.5" />
          <span className="font-medium text-[#0B1F3A]">My Orders</span>
        </nav>

        <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h1 className="text-2xl font-bold text-[#0B1F3A] sm:text-3xl">My Orders</h1>
            <p className="mt-1 text-sm text-[#5A738C]">
              Track your fresh fish deliveries, manage cancellations, and reorder favorites.
            </p>
          </div>
          <Link
            href="/shop"
            className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#0D6EFD] px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-[#0B5ED7]"
          >
            <ShoppingBag className="h-4 w-4" />
            Shop Fresh Fish
          </Link>
        </div>

        {toast && (
          <div
            role="status"
            className={`mb-4 rounded-xl border px-4 py-3 text-sm font-medium ${
              toast.type === 'success'
                ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                : 'border-red-200 bg-red-50 text-red-700'
            }`}
          >
            {toast.text}
          </div>
        )}

        {/* Tabs + Search + Date Filter */}
        <div className="mb-6 space-y-3 rounded-2xl border border-[#DCE8F2] bg-white p-4 shadow-sm">
          <div className="flex flex-wrap gap-2">
            {(
              [
                { id: 'all', label: 'All Orders' },
                { id: 'active', label: 'Active Orders' },
                { id: 'delivered', label: 'Delivered Orders' },
                { id: 'cancelled', label: 'Cancelled Orders' },
              ] as const
            ).map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id)}
                className={`rounded-xl px-3.5 py-2 text-xs font-semibold transition sm:text-sm ${
                  tab === t.id
                    ? 'bg-[#0D6EFD] text-white'
                    : 'bg-[#F3F8FC] text-[#334E68] hover:bg-[#E5F0FA]'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#5A738C]" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search by Order ID..."
                aria-label="Search by Order ID"
                className="w-full rounded-xl border border-[#DCE8F2] bg-[#F9FCFF] py-2 pl-9 pr-3 text-sm text-[#0B1F3A] outline-none focus:border-[#0D6EFD]"
              />
            </div>
            <div className="relative">
              <Calendar className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#5A738C]" />
              <input
                type="date"
                value={dateFilter}
                onChange={(e) => setDateFilter(e.target.value)}
                aria-label="Filter by order date"
                className="w-full rounded-xl border border-[#DCE8F2] bg-[#F9FCFF] py-2 pl-9 pr-3 text-sm text-[#0B1F3A] outline-none focus:border-[#0D6EFD]"
              />
            </div>
          </div>
        </div>

        {loadError && <button onClick={() => void fetchOrders()}>Could not load orders. Retry</button>}
        {loading ? <DashboardSkeleton orders /> : loadError && !orders.length ? null : filteredOrders.length === 0 ? (
          <div className="rounded-2xl border border-[#DCE8F2] bg-white p-10 text-center">
            <Package className="mx-auto mb-3 h-10 w-10 text-[#8AA4BD]" />
            <h2 className="text-lg font-semibold text-[#0B1F3A]">No orders found</h2>
            <p className="mt-1 text-sm text-[#5A738C]">
              {tab === 'cancelled'
                ? 'You have no cancelled orders.'
                : 'Try adjusting your filters or place a fresh fish order.'}
            </p>
            <Link
              href="/shop"
              className="mt-4 inline-flex items-center gap-2 rounded-xl bg-[#0D6EFD] px-4 py-2 text-sm font-semibold text-white hover:bg-[#0B5ED7]"
            >
              Browse Fresh Catch
            </Link>
          </div>
        ) : (
          <div className="space-y-4">
            {filteredOrders.map((order) => {
              const items = order.order_items ?? []
              const firstItem = items[0]
              const itemsSummary =
                items.map((i) => `${i.product_name ?? 'Fish'} × ${i.quantity ?? 1}`).join(', ') || 'Fresh Fish Order'

              const eligibility = getCustomerCancellationEligibility({
                status: order.status,
                deliveryDate: order.delivery_date,
                cutoffEnabled: settings.cutoffEnabled,
                cutoffTime: settings.cutoffTime,
                customerCancellationEnabled: settings.customerCancellationEnabled,
                allowedStatuses: settings.allowedStatuses,
                supportMessage: settings.supportMessage,
              })

              const activeStepIndex = TIMELINE_STEPS.indexOf(order.status as (typeof TIMELINE_STEPS)[number])

              return (
                <article
                  key={order.id}
                  className="rounded-2xl border border-[#DCE8F2] bg-white p-4 shadow-sm transition sm:p-5"
                >
                  {/* Header */}
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E5EEF6] pb-3">
                    <div>
                      <span className="text-sm font-bold text-[#0B1F3A]">Order #{order.reference}</span>
                      <p className="text-xs text-[#5A738C]">
                        Placed on{' '}
                        {new Intl.DateTimeFormat('en-IN', {
                          timeZone: 'Asia/Kolkata',
                          dateStyle: 'medium',
                          timeStyle: 'short',
                        }).format(new Date(order.created_at))}
                      </p>
                    </div>
                    <span
                      className={`inline-flex items-center rounded-full border px-3 py-1 text-xs font-semibold ${getStatusBadgeClass(
                        order.status
                      )}`}
                    >
                      {STATUS_LABELS[order.status] ?? order.status}
                    </span>
                  </div>

                  {order.status === 'out_for_delivery' && <DeliveryCode reference={order.reference} />}
                  {/* Product & Delivery Summary */}
                  <div className="mt-4 flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
                    <div className="flex gap-3.5">
                      <div className="h-16 w-16 shrink-0 overflow-hidden rounded-xl border border-[#DCE8F2] bg-[#F3F8FC]">
                        {firstItem?.image_url ? (
                          <StoreImage
                            src={firstItem.image_url}
                            alt={firstItem.product_name ?? 'Fish'}
                            className="h-full w-full object-cover"
                          />
                        ) : (
                          <div className="flex h-full w-full items-center justify-center text-[#8AA4BD]">
                            <Package className="h-6 w-6" />
                          </div>
                        )}
                      </div>
                      <div className="space-y-1 text-xs text-[#334E68]">
                        <p className="text-sm font-semibold text-[#0B1F3A]">
                          {firstItem?.product_name ?? 'Fresh Fish'}
                          {items.length > 1 ? ` + ${items.length - 1} more` : ''}
                        </p>
                        {firstItem?.weight_label && <p>Weight: {firstItem.weight_label}</p>}
                        {firstItem?.preparation_style && <p>Cut &amp; Clean: {firstItem.preparation_style}</p>}
                        <p>
                          Qty: {items.reduce((sum, i) => sum + Number(i.quantity ?? 1), 0)} • Total:{' '}
                          <span className="font-bold text-[#0B1F3A]">₹{(order.total_paise / 100).toFixed(2)}</span>
                        </p>
                      </div>
                    </div>

                    <div className="space-y-1 text-xs text-[#5A738C] sm:text-right">
                      <p className="inline-flex items-center gap-1 sm:justify-end">
                        <MapPin className="h-3.5 w-3.5 text-[#0D6EFD]" />
                        <span className="line-clamp-1 max-w-[240px]">{order.delivery_address ?? 'Saved address'}</span>
                      </p>
                      <p className="inline-flex items-center gap-1 sm:justify-end">
                        <Clock className="h-3.5 w-3.5 text-[#0D6EFD]" />
                        <span>
                          Expected: {order.delivery_date ?? 'Next morning'}{' '}
                          {order.delivery_slot ? `(${order.delivery_slot})` : ''}
                        </span>
                      </p>
                      <p>
                        Payment: {(order.payment_method ?? 'Online').toUpperCase()} (
                        {order.payment_status ?? 'pending'})
                      </p>
                    </div>
                  </div>

                  {/* Order Tracking Timeline (for non-cancelled orders) */}
                  {order.status !== 'cancelled' && (
                    <div className="mt-4 overflow-x-auto border-t border-[#F0F5FA] pt-3">
                      <div className="flex min-w-[460px] items-center justify-between gap-1 text-[11px]">
                        {TIMELINE_STEPS.map((step, idx) => {
                          const reached = activeStepIndex >= idx
                          return (
                            <div key={step} className="flex flex-1 items-center gap-1">
                              <span
                                className={`h-2.5 w-2.5 shrink-0 rounded-full ${
                                  reached ? 'bg-[#0D6EFD]' : 'bg-[#DCE8F2]'
                                }`}
                              />
                              <span className={reached ? 'font-semibold text-[#0B1F3A]' : 'text-[#8AA4BD]'}>
                                {STATUS_LABELS[step]}
                              </span>
                            </div>
                          )
                        })}
                      </div>
                    </div>
                  )}

                  {/* Cancellation Deadline or Cancelled Info */}
                  {order.status === 'cancelled' ? (
                    <div className="mt-3 rounded-xl border border-red-100 bg-red-50/60 px-3.5 py-2.5 text-xs text-red-800">
                      <span className="font-semibold">Cancelled:</span> {order.cancellation_reason ?? 'Cancelled'} •
                      Refund status: <span className="font-semibold uppercase">{order.refund_status ?? 'none'}</span>
                    </div>
                  ) : eligibility.eligible ? (
                    <p className="mt-3 text-xs text-[#0D6EFD]">
                      You can cancel this order until {eligibility.deadline.deadlineLabel}, provided preparation has
                      not started.
                    </p>
                  ) : (
                    <p className="mt-3 text-xs text-[#5A738C]">{eligibility.reason}</p>
                  )}

                  {/* Actions */}
                  <div className="mt-4 flex flex-wrap items-center justify-end gap-2 border-t border-[#E5EEF6] pt-3">
                    <Link
                      href={`/order/${encodeURIComponent(order.reference)}`}
                      className="rounded-xl border border-[#DCE8F2] bg-white px-3.5 py-2 text-xs font-semibold text-[#0B1F3A] transition hover:bg-[#F3F8FC]"
                    >
                      View Order Details
                    </Link>

                    {eligibility.eligible && (
                      <button
                        type="button"
                        onClick={() =>
                          setCancelTarget({
                            id: order.id,
                            reference: order.reference,
                            totalPaise: order.total_paise,
                            paymentMethod: order.payment_method,
                            paymentStatus: order.payment_status,
                            status: order.status,
                            itemsSummary,
                            deadlineLabel: eligibility.deadline.deadlineLabel,
                          })
                        }
                        className="inline-flex items-center gap-1.5 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2 text-xs font-semibold text-red-700 transition hover:bg-red-100"
                      >
                        <XCircle className="h-3.5 w-3.5" />
                        Cancel Order
                      </button>
                    )}

                    {order.status === 'delivered' && <OrderReviews order={order.id} />}
                    {(order.status === 'delivered' || order.status === 'cancelled') && (
                      <button
                        type="button"
                        disabled={reorderingRef === order.reference}
                        onClick={() => handleReorder(order.reference)}
                        className="inline-flex items-center gap-1.5 rounded-xl bg-[#0D6EFD] px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-[#0B5ED7] disabled:opacity-50"
                      >
                        {reorderingRef === order.reference ? <ButtonLoader /> : <RefreshCw size={14} />}
                        {reorderingRef === order.reference ? 'Checking stock...' : 'Reorder'}
                      </button>
                    )}
                  </div>
                </article>
              )
            })}
          </div>
        )}
      </div>

      <CancelOrderModal
        order={cancelTarget}
        open={Boolean(cancelTarget)}
        onClose={() => setCancelTarget(null)}
        onCancelled={() => {
          fetchOrders()
        }}
      />
    </div>
  )
}

import { StoreImage } from '@/components/shared/StoreImage'
import { DashboardSkeleton } from '@/components/loading'
import { useState, useSyncExternalStore } from 'react'
import { OrderReviews } from '@/components/Reviews'
import { matchingFishImage } from '@/lib/fish-images'
import { Link } from '@/components/shared/Link'
import { motion } from 'framer-motion'
import {

  ArrowRight,
  Fish,
  Leaf,
  PackageCheck,
  Scissors,
  ShoppingBag,

  Truck,
  Waves,
} from 'lucide-react'
import { defaultWebsiteContent, resolveProductImageSrc } from '@/lib/platform-defaults'
import type { LiveCategory, WebsiteContentConfig } from '@/lib/platform-types'
import { dateLabel, money } from '@/store'
import { getCustomerCancellationEligibility } from '@/lib/cancellation'
import { CancelOrderModal, type CancelOrderModalOrder } from '@/components/orders/CancelOrderModal'

export function FishImage({
  id,
  src,
  alt,
  detail = false,
  eager = false,
}: {
  id: string
  src?: string | null
  alt: string
  detail?: boolean
  eager?: boolean
}) {
  const [failedSources, setFailedSources] = useState<string[]>([])
  const primary = src ? resolveProductImageSrc(src, id) : matchingFishImage(id, detail) ?? resolveProductImageSrc(src, id)
  const fallback = matchingFishImage(id, detail)
  const resolved = failedSources.includes(primary) && fallback !== primary ? fallback : primary
  if (!resolved || failedSources.includes(resolved)) {
    return (
      <span
        className="image-unavailable"
        role={alt ? 'img' : undefined}
        aria-label={alt ? `${alt} (image unavailable)` : undefined}
      >
        <Fish aria-hidden="true" />
      </span>
    )
  }
  return (
    <StoreImage
      className="fish-image" width={800} height={600} sizes="(max-width: 640px) 50vw, 360px"
      src={resolved}
      alt={alt}
      loading={eager ? 'eager' : 'lazy'}
      decoding="async"
      onError={() => setFailedSources(previous => [...previous, resolved])}
    />
  )
}

export function CategoryLinks({
  categories = [],
  active,
  menu = false,
}: {
  categories?: LiveCategory[]
  active?: string
  menu?: boolean
}) {
  if (!categories.length) {
    return (
      <p className="table-empty">
        No active categories are published yet. Categories added in Admin appear here automatically.
      </p>
    )
  }
  return (
    <div className={menu ? 'mega-grid' : 'category-editorial'}>
      {categories.map(category => (
        <Link
          to={`/shop?category=${encodeURIComponent(category.slug)}`}
          key={category.id}
          aria-current={active === category.slug || active === category.nameEn ? 'page' : undefined}
        >
          <FishImage id={category.slug} src={category.imagePath} alt="" />
          <span>{category.nameEn}</span>
          <ArrowRight aria-hidden="true" size={15} />
        </Link>
      ))}
    </div>
  )
}

const journeyIcons = [ShoppingBag, Fish, Scissors, PackageCheck, Truck] as const

function subscribeReducedMotion(onChange: () => void) {
  const query = window.matchMedia('(prefers-reduced-motion: reduce)')
  query.addEventListener('change', onChange)
  return () => query.removeEventListener('change', onChange)
}

export function Journey({ content }: { content: WebsiteContentConfig }) {
  const reducedMotion = useSyncExternalStore(
    subscribeReducedMotion,
    () => window.matchMedia('(prefers-reduced-motion: reduce)').matches,
    () => false,
  )
  const steps = content.journeySteps.length === journeyIcons.length
    ? content.journeySteps : defaultWebsiteContent.journeySteps
  return (
    <section id="how" className="wrap section journey">
      <header className="journey-intro">
        <div>
          <span className="eyebrow"><Waves size={16} /> {content.journeyEyebrow}</span>
          <h2>{content.journeyTitle === 'From the Market to Your Morning.' ? defaultWebsiteContent.journeyTitle : content.journeyTitle}</h2>
          <p>We buy fresh fish based on your order.</p>
        </div>
      <div className="journey-photo">
        <FishImage
          id="market"
          src={content.journeyImagePath}
          alt="Fresh fish arranged on crushed ice at the market"
        />
        <FishImage id="rohu" src="/fish/rohu-detail.webp" alt="A closer look at fresh rohu" />
      </div>
      </header>
        <ol>
          {steps.map((step, index) => {
            const Icon = journeyIcons[index]
            return (
              <motion.li
                key={step.title + index}
                initial="waiting"
                whileInView="visible"
                viewport={{ once: true }}
              >
                {index < steps.length - 1 && <motion.span aria-hidden="true" className="journey-line"
                  variants={{ waiting: { clipPath: reducedMotion ? 'inset(0%)' : 'var(--journey-start)' }, visible: { clipPath: 'inset(0%)' } }}
                  transition={{ duration: reducedMotion ? 0 : 0.5, delay: index * 0.09 }} />}
                <span className="feature-icon">
                  <Icon size={19} aria-hidden="true" />
                </span>
                <motion.div variants={{ waiting: { y: reducedMotion ? 0 : 8, opacity: reducedMotion ? 1 : 0.65 }, visible: { y: 0, opacity: 1 } }}
                  transition={{ duration: reducedMotion ? 0 : 0.4, delay: index * 0.09 }}>
                  <h3>{step.title}</h3>
                  <p>{step.copy}</p>
                </motion.div>
              </motion.li>
            )
          })}
        </ol>
      <p className="journey-tagline">You Order. We Source. We Prepare. We Deliver.</p>
    </section>
  )
}



export type CustomerOrderSummary = {
  id: string
  reference: string
  status: string
  paymentStatus: string
  deliveryDate: string
  totalPaise: number
  items: Array<{
    id: string
    product?: { name?: { en?: string } } | null
  }>
}

export function OrderHistory({
  onReorder,
  orders,
  signedIn,
  loading,
  error,
  onSignIn,
}: {
  onReorder: (reference: string) => void
  orders: CustomerOrderSummary[]
  signedIn: boolean
  loading: boolean
  error: string
  onSignIn: () => void
}) {
  const [tab, setTab] = useState<'all' | 'active' | 'delivered' | 'cancelled'>('all')
  const [cancelTarget, setCancelTarget] = useState<CancelOrderModalOrder | null>(null)
  const [cancelledRefs, setCancelledRefs] = useState<Record<string, boolean>>({})

  const todayIst = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date())

  const normalizedOrders = orders.map((o) =>
    cancelledRefs[o.reference] ? { ...o, status: 'cancelled' } : o
  )

  const filteredOrders = normalizedOrders.filter((o) => {
    const s = o.status.toLowerCase()
    if (tab === 'active') return s !== 'delivered' && s !== 'cancelled'
    if (tab === 'delivered') return s === 'delivered'
    if (tab === 'cancelled') return s === 'cancelled'
    return true
  })

  return (
    <section className="wrap page history">
      <span className="eyebrow">
        <PackageCheck size={17} /> Order status updates
      </span>
      <h1>Your orders</h1>

      {signedIn && !loading && !error && orders.length > 0 && (
        <div className="mb-4 flex flex-wrap gap-2" role="tablist" aria-label="Filter orders by status">
          {(
            [
              { id: 'all', label: 'All Orders' },
              { id: 'active', label: 'Active' },
              { id: 'delivered', label: 'Delivered' },
              { id: 'cancelled', label: 'Cancelled' },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={tab === t.id}
              onClick={() => setTab(t.id)}
              className={`rounded-xl px-3.5 py-2 text-xs font-semibold transition ${
                tab === t.id
                  ? 'bg-[#0D6EFD] text-white'
                  : 'border border-[#DCE8F2] bg-white text-[#334E68] hover:bg-[#F3F8FC]'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
      )}

      {!signedIn ? (
        <div className="empty">
          <ShoppingBag />
          <h2>Sign in to view your orders</h2>
          <p>Your RojFresh orders are linked securely to your customer account.</p>
          <button className="btn primary" onClick={onSignIn}>
            Sign In / Create Account
          </button>
        </div>
      ) : loading ? (
        <DashboardSkeleton orders />
      ) : error ? (
        <p className="notice" role="alert">
          {error}
        </p>
      ) : filteredOrders.length ? (
        filteredOrders.map(order => {
          const normalizedStatus = order.status.toLowerCase()
          const isPastDeliveryDate = Boolean(order.deliveryDate && order.deliveryDate < todayIst)
          const eligibility = isPastDeliveryDate
            ? { eligible: false, reason: 'Scheduled delivery date has passed.', deadline: { deadlineLabel: '' } }
            : getCustomerCancellationEligibility({
                status: normalizedStatus,
                deliveryDate: order.deliveryDate,
              })
          const itemsSummary =
            order.items.map(item => item.product?.name?.en ?? 'Fresh Fish').join(', ') || 'Fresh Fish'

          return (
            <article className="summary history-card" key={order.id}>
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <strong>{order.reference}</strong>
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold capitalize ${
                      normalizedStatus === 'cancelled'
                        ? 'bg-red-50 text-red-700'
                        : normalizedStatus === 'delivered'
                          ? 'bg-emerald-50 text-emerald-700'
                          : 'bg-[#EEF6FF] text-[#0D6EFD]'
                    }`}
                  >
                    {normalizedStatus.replaceAll('_', ' ')}
                  </span>
                </div>
                <p>
                  {dateLabel(order.deliveryDate)} · {normalizedStatus.replaceAll('_', ' ')} ·{' '}
                  {money(order.totalPaise / 100)}
                </p>
                <small>{itemsSummary}</small>
              </div>
              {normalizedStatus === 'delivered' && <OrderReviews order={order.id} />}
              <div className="flex flex-wrap items-center gap-2">
                {order.status.toLowerCase() === 'delivered' && (
                  <button className="btn secondary" onClick={() => onReorder(order.reference)}>Buy again</button>
                )}
                <Link className="btn secondary" to={'/order/' + order.reference}>
                  View order <ArrowRight size={16} />
                </Link>
                {eligibility.eligible && (
                  <button
                    type="button"
                    onClick={() =>
                      setCancelTarget({
                        id: order.id,
                        reference: order.reference,
                        totalPaise: order.totalPaise,
                        status: normalizedStatus,
                        itemsSummary,
                        deadlineLabel: eligibility.deadline.deadlineLabel,
                      })
                    }
                    className="btn rounded-xl border border-red-300 bg-white px-3.5 py-2 text-xs font-semibold text-red-600 transition hover:bg-red-50"
                  >
                    Cancel Order
                  </button>
                )}
              </div>
            </article>
          )
        })
      ) : (
        <div className="empty">
          <ShoppingBag />
          <h2>No orders found</h2>
          <Link className="btn primary" to="/shop">
            Explore the catch
          </Link>
        </div>
      )}

      <CancelOrderModal
        order={cancelTarget}
        open={Boolean(cancelTarget)}
        onClose={() => setCancelTarget(null)}
        onCancelled={({ reference }) => {
          setCancelledRefs((prev) => ({ ...prev, [reference]: true }))
        }}
      />
    </section>
  )
}

export function CutArt({ cut }: { cut: string }) {
  const Icon = cut.toLowerCase().includes('whole') ? Fish : cut.toLowerCase().includes('clean') ? Leaf : Scissors
  return (
    <svg viewBox="0 0 54 30" width="54" height="30" aria-hidden="true">
      <rect width="54" height="30" rx="7" fill="var(--color-secondary-surface)" />
      <Icon x="16" y="4" width="22" height="22" strokeWidth="1.5" />
      {cut.toLowerCase().includes('fry') && <path d="M6 12h6m30 6h6" stroke="currentColor" strokeWidth="1.5" />}
    </svg>
  )
}

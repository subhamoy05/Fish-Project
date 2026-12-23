import { Text as LocalizedText } from '@/lib/i18n'
import { StoreImage } from '@/components/shared/StoreImage'
import { DashboardSkeleton } from '@/components/loading'
import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { OrderReviews } from '@/components/Reviews'
import { matchingFishImage } from '@/lib/fish-images'
import { Link } from '@/components/shared/Link'
import { motion } from 'framer-motion'
import {
  ArrowUpRight,
  Check,
  MapPinOff,

  ArrowRight,
  Fish,
  Headset,
  History,
  Leaf,
  Package,
  PackageCheck,
  Scissors,
  ShoppingBag,
  ShieldCheck,

  Truck,
  Waves,
} from 'lucide-react'
import ordersStyles from './orders-welcome.module.css'
import { defaultWebsiteContent, resolveProductImageSrc } from '@/lib/platform-defaults'
import type { LiveCategory, WebsiteContentConfig } from '@/lib/platform-types'
import { dateLabel, money } from '@/store'
import { getCustomerCancellationEligibility } from '@/lib/cancellation'
import { CancelOrderModal, type CancelOrderModalOrder } from '@/components/orders/CancelOrderModal'

export function DeliveryStatusBar({ available = false, onSelectLocation }: {
  available?: boolean
  onSelectLocation: () => void
}) {
  return (
    <div className="wrap delivery-status-wrap">
      <div className="delivery-status" data-available={available}>
        <span className="delivery-status-icon" aria-hidden="true">
          <span className="delivery-status-ring" />
          <span className="delivery-status-ring" />
          <MapPinOff className="delivery-status-pin" size={22} />
          <Check className="delivery-status-check" size={22} />
        </span>
        <div className="delivery-status-copy" role="status">
          <span className="delivery-status-label"><i aria-hidden="true" />{<LocalizedText>{available ? 'SERVICE AVAILABLE' : 'OUTSIDE SERVICE AREA'}</LocalizedText>}</span>
          <strong>{<LocalizedText>{available ? 'Delivery available at your location.' : 'Delivery is currently unavailable at your selected location.'}</LocalizedText>}</strong>
          {!available && <span className="delivery-status-description">{<LocalizedText>{'Select another location to check delivery.'}</LocalizedText>}</span>}
        </div>
        <button type="button" className="delivery-status-action" aria-label="Change Location" onClick={onSelectLocation}>
          {<LocalizedText>Change</LocalizedText>} <ArrowUpRight size={16} aria-hidden="true" />
        </button>
      </div>
    </div>
  )
}

export function FishImage({
  id,
  src,
  alt,
  detail = false,
  eager = false,
  reveal = false,
}: {
  id: string
  src?: string | null
  alt: string
  detail?: boolean
  eager?: boolean
  reveal?: boolean
}) {
  const [failedSources, setFailedSources] = useState<string[]>([])
  const [loadedSource, setLoadedSource] = useState<string>()
  const specificPrawn = /prawn|shrimp/i.test(id) && !/^(prawns|shrimp)$/i.test(id)
  const localPhoto = matchingFishImage(id, detail)
  const hasSpecificPrawnPhoto = !!localPhoto && !/^\/fish\/prawns(?:-detail)?\.webp$/i.test(localPhoto)
  const candidate = src ? resolveProductImageSrc(src, id) : (specificPrawn && !hasSpecificPrawnPhoto ? null : localPhoto) ?? resolveProductImageSrc(src, id)
  const primary = specificPrawn && /^\/fish\/prawns(?:-detail)?\.webp$/i.test(candidate ?? '')
    ? (hasSpecificPrawnPhoto ? localPhoto : '')
    : candidate
  // A generic species image cannot distinguish different prawn products.
  const fallback = specificPrawn && !hasSpecificPrawnPhoto ? null : localPhoto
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
  const image = (
    <StoreImage
      className={'fish-image' + (reveal && loadedSource === resolved ? ' is-loaded' : '')} width={800} height={600} sizes="(max-width: 640px) 50vw, 360px"
      src={resolved}
      unoptimized={resolved.startsWith('/fish/') ? true : undefined}
      alt={alt}
      loading={eager ? 'eager' : 'lazy'}
      decoding="async"
      onLoad={() => setLoadedSource(resolved)}
      onError={() => setFailedSources(previous => [...previous, resolved])}
    />
  )
  return reveal ? <span className="card-image-reveal">{image}</span> : image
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

function DeliveryIllustration() {
  return <svg className={ordersStyles.art} viewBox="0 0 340 240" aria-hidden="true" focusable="false">
    <defs>
      <linearGradient id="orders-box-front" x1="0" y1="0" x2="1" y2="1">
        <stop stopColor="#eac48d" /><stop offset="1" stopColor="#c99151" />
      </linearGradient>
      <linearGradient id="orders-box-side" x1="0" y1="0" x2="1" y2="1">
        <stop stopColor="#c59152" /><stop offset="1" stopColor="#a87039" />
      </linearGradient>
    </defs>
    <path d="M13 180C48 151 70 201 109 194S163 165 208 186 287 211 327 174" fill="none" stroke="#a2bfa5" strokeWidth="2" strokeDasharray="3 7" strokeLinecap="round" className={ordersStyles.route} />
    <ellipse cx="177" cy="196" rx="89" ry="12" fill="#294b35" opacity=".14" className={ordersStyles.shadow} />
    <g className={ordersStyles.parcel}>
      <path d="M92 83 178 56 262 79 175 109Z" fill="#f2d4a5" />
      <path d="M92 83 175 106 175 185 92 163Z" fill="url(#orders-box-front)" />
      <path d="M175 106 262 79 262 157 175 185Z" fill="url(#orders-box-side)" />
      <path d="M126 72 145 66 231 89 211 96Z" fill="#dbad73" />
      <path d="M211 96 231 89 231 110 211 117Z" fill="#b58149" />
      <g transform="translate(101 114) skewY(15)" fill="#62431f">
        <text fontSize="13" fontWeight="800" fontFamily="system-ui, sans-serif">RojFresh</text>
        <path d="M53 -4q0-8 8-9-1 8-8 9m-1 1q-6-2-6-8 6 1 6 8" />
      </g>
      <path d="m239 131 10-3m-10 7 10-3m-10 7 7-2" stroke="#80572e" strokeWidth="2" strokeLinecap="round" />
    </g>
    <g className={ordersStyles.pin}>
      <circle cx="267" cy="58" r="24" fill="none" stroke="#318456" strokeWidth="2" className={ordersStyles.pulse} />
      <path d="M267 30c-15 0-26 11-26 25 0 19 26 41 26 41s26-22 26-41c0-14-11-25-26-25Z" fill="#12603e" stroke="#f5faef" strokeWidth="4" />
      <circle cx="267" cy="54" r="9" fill="#e3f5d8" />
    </g>
    <g className={ordersStyles.motionLines} stroke="#39865b" strokeWidth="3.5" strokeLinecap="round">
      <path d="m78 69-12-6m19-5-8-12m17 8-3-13" />
    </g>
  </svg>
}

function OrdersWelcome({ onSignIn, onSignUp, onSelectLocation, onSupport, locationUnavailable }: {
  onSignIn: () => void
  onSignUp: () => void
  onSelectLocation: () => void
  onSupport: (trigger: HTMLButtonElement) => void
  locationUnavailable: boolean
}) {
  const root = useRef<HTMLElement>(null)
  useEffect(() => {
    const element = root.current
    if (!element || !('IntersectionObserver' in window)) return
    let visible = false
    const visibility = () => { element.dataset.running = String(visible && !document.hidden) }
    const visibilityObserver = new IntersectionObserver(([entry]) => { visible = entry.isIntersecting; visibility() })
    visibilityObserver.observe(element.querySelector('[data-illustration]') ?? element)
    document.addEventListener('visibilitychange', visibility)
    const benefits = element.querySelector('[data-benefits]')
    const reveal = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) {
        entry.target.setAttribute('data-revealed', 'true')
        reveal.disconnect()
      }
    })
    if (benefits) reveal.observe(benefits)
    return () => {
      visibilityObserver.disconnect()
      reveal.disconnect()
      document.removeEventListener('visibilitychange', visibility)
    }
  }, [])

  return <section ref={root} className={`orders-welcome ${ordersStyles.page}`}>
    {locationUnavailable && <DeliveryStatusBar onSelectLocation={onSelectLocation} />}
    <div className={ordersStyles.layout}>
      <div className={ordersStyles.hero}>
        <div className={ordersStyles.copy}>
          <span className={ordersStyles.eyebrow}>Order status updates</span>
          <h1>{<LocalizedText>{"Your Orders"}</LocalizedText>}</h1>
          <p>Track your orders, view details, and manage your purchases.</p>
        </div>
        <div className={ordersStyles.illustration} data-illustration><DeliveryIllustration /></div>
      </div>
      <div className={ordersStyles.actions}>
        <div className={ordersStyles.card}>
          <span className={ordersStyles.bag}><ShoppingBag size={30} aria-hidden="true" /></span>
          <h2>{<LocalizedText>{"Sign in to view your orders"}</LocalizedText>}</h2>
          <p>Your RojFresh orders are securely linked to your account.</p>
          <div className={ordersStyles.buttons}>
            <button type="button" onClick={onSignIn}>{<LocalizedText>{"Sign In"}</LocalizedText>}</button>
            <button type="button" onClick={onSignUp}>{<LocalizedText>{"Create New Account"}</LocalizedText>}</button>
          </div>
        </div>
        <div className={ordersStyles.benefits} data-benefits>
          <div><span><Package size={23} aria-hidden="true" /></span>{<LocalizedText>{"Track Your Orders"}</LocalizedText>}</div>
          <div><span><History size={23} aria-hidden="true" /></span>{<LocalizedText>{"Order History"}</LocalizedText>}</div>
          <div><span><ShieldCheck size={23} aria-hidden="true" /></span>{<LocalizedText>{"Secure & Private"}</LocalizedText>}</div>
        </div>
        <button type="button" className={ordersStyles.support} onClick={event => onSupport(event.currentTarget)} aria-haspopup="dialog">
          <Headset size={18} aria-hidden="true" /> {<LocalizedText>{"Help & Support"}</LocalizedText>}
        </button>
      </div>
    </div>
  </section>
}

export function OrderHistory({
  onReorder,
  orders,
  signedIn,
  loading,
  error,
  onSignIn,
  onSignUp,
  onSelectLocation,
  onSupport,
  locationUnavailable,
}: {
  onReorder: (reference: string) => void
  orders: CustomerOrderSummary[]
  signedIn: boolean
  loading: boolean
  error: string
  onSignIn: () => void
  onSignUp: () => void
  onSelectLocation: () => void
  onSupport: (trigger: HTMLButtonElement) => void
  locationUnavailable: boolean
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

  if (!signedIn) return <OrdersWelcome {...{ onSignIn, onSignUp, onSelectLocation, onSupport, locationUnavailable }} />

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

      {loading ? (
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
                  <button className="btn secondary" onClick={() => onReorder(order.reference)}>{<LocalizedText>{"Buy again"}</LocalizedText>}</button>
                )}
                <Link className="btn secondary" to={'/order/' + order.reference}>
                  {<LocalizedText>{"View order"}</LocalizedText>} <ArrowRight size={16} />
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
                    {<LocalizedText>{"Cancel Order"}</LocalizedText>}
                  </button>
                )}
              </div>
            </article>
          )
        })
      ) : (
        <div className="empty">
          <ShoppingBag />
          <h2>{<LocalizedText>{"No orders found"}</LocalizedText>}</h2>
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

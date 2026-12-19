import LocationSelectionModal from './components/map/LocationSelectionModal'
import { PREP_LABEL_MAP } from './lib/preparation-labels'
import {

  HeaderLocationSelector,
  computeLiveCharge,
  computeLiveSchedule,
  resolveLiveDestination,
  type LiveDeliveryContext,
  type LocationChoice,
  type ResolvedArea,
} from './delivery-location'
import { lazy, Suspense, useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { useStorefrontData, type StorefrontProduct } from './catalog-live'
import { supabaseBrowser } from './lib/supabase-browser'
import type { HomepageBanner, WebsiteContentConfig } from './lib/platform-types'
import { Link, NavLink } from './components/shared/Link'
import { useParams, usePathname, useRouter, useSearchParams } from 'next/navigation'
import { motion } from 'framer-motion'
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  BadgeCheck,
  Bell,
  Bookmark,
  Camera,
  ChevronDown,
  ChevronRight,
  Clock3,
  Fish,
  Heart,
  Home,
  Leaf,
  LogOut,
  Mail,
  MapPin,
  Menu,
  Minus,
  PackageCheck,
  Phone,
  Plus,
  RefreshCw,
  Scissors,
  Search,
  ShieldCheck,
  ShoppingBag,
  Trash2,
  Truck,
  UserRound,
  Waves,
} from 'lucide-react'
import { money, weight, lineTotal, dateLabel, useStored, defaultWindow } from './store'
import type { Line } from './store'
import { Overlay } from './ui'
import { CategoryLinks, CutArt, FishImage, Journey, OrderHistory, Reviews, type CustomerOrderSummary } from './experience'
import { CustomerAuthFlow } from './components/auth/CustomerAuthFlow'
import { AnnouncementBar } from './components/storefront/AnnouncementBar'
import { MobileBottomNavigation } from './components/storefront/MobileBottomNavigation'
import { HeroBanner } from './components/storefront/HeroBanner'
import { PromotionalBanner } from './components/storefront/PromotionalBanner'
import { OceanFreshFooter } from './components/storefront/Footer'
import {
  CustomerAccountDashboard,
  type CustomerAccountData,
  type CustomerAccountOrder,
} from './components/account/CustomerAccountDashboard'

const Checkout = lazy(() => import('./checkout').then(module => ({ default: module.Checkout })))
const Confirmation = lazy(() => import('./checkout').then(module => ({ default: module.Confirmation })))
const AdminAccess = lazy(() => import('./admin-access').then(module => ({ default: module.AdminAccess })))

function Brand() {
  return (
    <Link to="/" className="brand">
      <img src="/tazamachh.png" width={2172} height={724} alt="TazaMachh home. Order Today. Fresh Tomorrow." />
    </Link>
  )
}

function AnnouncementMarquee({ messages }: { messages: string[] }) {
  const [paused, setPaused] = useState(false)
  return (
    <div className="announcement-marquee" data-paused={paused}>
      <div className="announcement-marquee-viewport" aria-label={messages.join('. ')}>
        <div className="announcement-marquee-track">
          {[0, 1].map(copy => (
            <div className="announcement-marquee-group" aria-hidden={copy === 1} key={copy}>
              {messages.map((message, index) => <span key={`${copy}-${index}`}>{message}<i aria-hidden="true" /></span>)}
            </div>
          ))}
        </div>
      </div>
      <button type="button" className="announcement-pause" onClick={() => setPaused(!paused)} aria-label={paused ? 'Play announcements' : 'Pause announcements'}>{paused ? 'Play' : 'Pause'}</button>
    </div>
  )
}

function DeliveryNote({ date, window = defaultWindow }: { date: string; window?: string }) {
  return (
    <div className="delivery-note">
      <Truck size={19} />
      <div>
        <strong>{dateLabel(date)}</strong>
        <small>{window}</small>
      </div>
    </div>
  )
}

function Counter({ value, set, max = 99, name = 'Quantity' }: { value: number; set: (n: number) => void; max?: number; name?: string }) {
  return (
    <div className="counter">
      <button aria-label={'Decrease ' + name} disabled={value <= 1} onClick={() => set(value - 1)}>
        <Minus size={14} />
      </button>
      <output>{value}</output>
      <button aria-label={'Increase ' + name} disabled={value >= max} onClick={() => set(value + 1)}>
        <Plus size={14} />
      </button>
    </div>
  )
}

type Add = (product: StorefrontProduct, grams: number, cut: string, qty: number) => void
type Commerce = {
  unavailableLines: Set<string>
  date: string
  window: string
  open: boolean
  selectLocation: () => void
  reason: string
  zone?: ResolvedArea['zone']
  saved: string[]
  save: (id: string) => void
  lines: Line[]
  change: (id: string, qty: number) => void
  wishlistEnabled: boolean
}

const ALL_WEIGHT_OPTIONS = [250, 500, 750, 1000, 1500, 2000, 2500, 3000, 5000]

function productWeights(product: StorefrontProduct) {
  const active = product.variants.filter(v => v.active).map(v => v.grams)
  return active
}

function productCuts(product: StorefrontProduct) {
  const list = product.preparationCodes.map(c => PREP_LABEL_MAP[c]).filter(Boolean)
  return list
}

function formatOfferBadge(product: StorefrontProduct) {
  const savedPaise = Math.max(0, product.sellingPricePaise - product.effectivePricePaise)
  if (savedPaise <= 0) return ''
  const pct =
    product.discountPercent > 0
      ? product.discountPercent
      : product.sellingPricePaise > 0
      ? Math.round((savedPaise / product.sellingPricePaise) * 100)
      : 0
  return `${pct > 0 ? pct + '% OFF — ' : ''}SAVE ${money(savedPaise / 100)}`
}

function ProductCard({
  product,
  add,
  quick,
  commerce,
  initialGrams = 500,
  preferredCut = '',
}: {
  product: StorefrontProduct
  add: Add
  quick: () => void
  commerce: Commerce
  initialGrams?: number
  preferredCut?: string
}) {
  const availableWeights = productWeights(product)
  const fallbackGrams = availableWeights.includes(initialGrams) ? initialGrams : availableWeights[0]
  const [selection, setSelection] = useState<{ grams: number; defaultGrams: number }>()
  const grams = selection?.defaultGrams === fallbackGrams ? selection.grams : fallbackGrams
  const availableCuts = productCuts(product)
  const [selectedCut, setSelectedCut] = useState('')
  const cut = [selectedCut, preferredCut].find(value => availableCuts.includes(value)) ?? availableCuts[0]
  const available = product.inStock && product.effectivePricePaise > 0
  const line = commerce.lines.find(
    item => item.product.id === product.id && item.product.price === product.price && item.grams === grams && item.cut === cut
  )
  const wished = commerce.saved.includes(product.id)
  const hasDiscount = product.sellingPricePaise > product.effectivePricePaise

  return (
    <motion.article
      className="product-card"
      layout="position"
      initial={{ opacity: 0, y: 8 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true }}
      transition={{ duration: 0.22 }}
    >
      <div className="product-photo">
        <Link to={'/product/' + product.slug} aria-label={product.name + ' details'}>
          <FishImage id={product.slug} src={product.imagePath} alt={[product.name, product.bn].join(' / ')} />
        </Link>
        <span className="fresh">
          <Leaf size={12} />
          {!product.inStock
            ? 'Out of stock'
            : hasDiscount
            ? formatOfferBadge(product)
            : product.bestSeller
            ? 'Best Seller'
            : product.newArrival
            ? 'New Arrival'
            : product.premium
            ? 'Premium'
            : 'Market fresh'}
        </span>
        <div className="photo-actions">
          {commerce.wishlistEnabled && (
            <button
              className="icon quick"
              aria-pressed={wished}
              onClick={() => commerce.save(product.id)}
              aria-label={'Save ' + product.name}
            >
              <Heart size={17} fill={wished ? 'currentColor' : 'none'} />
            </button>
          )}
          <button className="icon quick" onClick={quick} aria-label={'Quick view ' + product.name}>
            <Search size={17} />
          </button>
        </div>
        {commerce.open && available && (
          <div className="photo-purchase">
            {line ? (
              <Counter value={line.qty} set={n => commerce.change(line.id, n)} name={product.name + ' quantity'} />
            ) : (
              <button className="photo-add" onClick={() => add(product, grams, cut, 1)} aria-label={'Add ' + product.name + ' to cart'}>
                ADD <Plus size={16} />
              </button>
            )}
          </div>
        )}
      </div>
      <div className="product-body">
        <div className="product-name">
          <Link to={'/product/' + product.slug}>{product.name}</Link>
          {product.bn && <span lang="bn">{product.bn}</span>}
        </div>
        <div className="price">
          {money(product.price)} <small>/ kg</small>
          {hasDiscount && (
            <small style={{ textDecoration: 'line-through', marginLeft: 6 }}>
              {money(product.sellingPricePaise / 100)}
            </small>
          )}
        </div>
        <span className="card-delivery">
          <Truck size={14} />
          {available && commerce.open ? dateLabel(commerce.date) : !product.inStock ? 'Out of stock' : 'Select location'}
        </span>
        <select className="card-cut" aria-label={product.name + ' preparation'} value={cut} onChange={e => setSelectedCut(e.target.value)}>
          {availableCuts.map(option => <option key={option}>{option}</option>)}
        </select>
        <div className="card-action">
          <select
            aria-label={product.name + ' weight'}
            value={grams}
            onChange={e => setSelection({ grams: +e.target.value, defaultGrams: fallbackGrams })}
          >
            {availableWeights.map(g => (
              <option key={g} value={g}>
                {weight(g)}
              </option>
            ))}
          </select>
          {!commerce.open && available ? (
            <button className="btn secondary" onClick={commerce.selectLocation}>
              Choose Location
            </button>
          ) : !available ? <span className="card-unavailable">Unavailable</span> : null}
        </div>
        <small className="portion-price">
          {money(lineTotal({ id: '', product, grams, cut, qty: line?.qty ?? 1 }))}
          {line ? ' in cart' : ' per portion'}
          {preferredCut ? ' · ' + cut : ''}
        </small>
      </div>
    </motion.article>
  )
}

function ProductDetail({
  product,
  commerce,
  add,
}: {
  product: StorefrontProduct
  commerce: Commerce
  add: Add
}) {
  const availableWeights = productWeights(product)
  const availableCuts = productCuts(product)
  const [grams, setGrams] = useState(availableWeights.includes(500) ? 500 : availableWeights[0])
  const [cut, setCut] = useState(availableCuts[0])
  const [qty, setQty] = useState(1)
  const [detail, setDetail] = useState(false)
  const [zoom, setZoom] = useState(false)
  const router = useRouter()
  const available = product.inStock && product.effectivePricePaise > 0
  const hasDiscount = product.sellingPricePaise > product.effectivePricePaise
  const offerText = formatOfferBadge(product)
  const totalRupees = lineTotal({ id: '', product, grams, cut, qty })

  const gallery = product.galleryPaths.length ? [product.imagePath, ...product.galleryPaths].filter(Boolean) as string[] : []
  const activeSrc = detail && gallery[1] ? gallery[1] : product.imagePath

  return (
    <div className="product-detail">
      <div className="product-gallery">
        <button
          className={'gallery-main' + (zoom ? ' zoomed' : '')}
          aria-label={zoom ? 'Zoom out' : 'Zoom in'}
          aria-pressed={zoom}
          onClick={() => setZoom(!zoom)}
        >
          <FishImage
            key={String(detail)}
            id={product.slug}
            src={activeSrc}
            detail={detail && !gallery[1]}
            alt={[product.name, product.bn].join(' / ')}
            eager
          />
          <span className="announcement-copy min-w-0">
            <Search size={18} />
          </span>
        </button>
        <div className="gallery-thumbs">
          {(gallery.length > 1 ? [false, true] : []).map(close => (
            <button
              key={String(close)}
              aria-label={close ? 'Close-up' : 'Full view'}
              aria-pressed={close === detail}
              onClick={() => {
                setDetail(close)
                setZoom(false)
              }}
            >
              <FishImage
                id={product.slug}
                src={close && gallery[1] ? gallery[1] : product.imagePath}
                detail={close && !gallery[1]}
                alt=""
              />
            </button>
          ))}
        </div>
      </div>
      <div className="detail-copy">
        <span className="eyebrow">
          {product.category} · {available ? 'Market fresh' : 'Out of stock'}
          {product.bestSeller ? ' · Best Seller' : ''}
          {product.newArrival ? ' · New Arrival' : ''}
        </span>
        <h2>
          {product.name} {product.bn && <small lang="bn">{product.bn}</small>}
        </h2>
        {product.shortDescription && <p><strong>{product.shortDescription}</strong></p>}
        <p>{product.note}</p>
        <div className="price">
          {money(product.price)} <small>/ kg</small>
          {hasDiscount && (
            <>
              <small style={{ textDecoration: 'line-through', marginLeft: 8 }}>
                {money(product.sellingPricePaise / 100)}
              </small>
              <span className="fresh" style={{ position: 'static', marginLeft: 8 }}>
                {offerText}
              </span>
            </>
          )}
        </div>
        <fieldset className="field">
          <legend>
            Weight ({product.weightBasis === 'cleaned' ? 'final cleaned weight' : 'pre-cleaning gross weight'})
          </legend>
          <div className="pills">
            {availableWeights.map(g => (
              <button
                type="button"
                className={grams === g ? 'selected' : ''}
                aria-pressed={grams === g}
                key={g}
                onClick={() => setGrams(g)}
              >
                {weight(g)}
              </button>
            ))}
          </div>
        </fieldset>
        <fieldset className="field">
          <legend>Preparation &amp; Cutting</legend>
          <div className="cut-options">
            {availableCuts.map(c => (
              <button type="button" key={c} aria-pressed={c === cut} onClick={() => setCut(c)}>
                <CutArt cut={c} />
                {c}
              </button>
            ))}
          </div>
        </fieldset>
        <div className="field">
          <span>Quantity</span>
          <Counter value={qty} set={setQty} />
        </div>
        {(product.storageInstructions || product.allergenInfo) && (
          <div style={{ marginBlock: 10 }}>
            {product.storageInstructions && <small style={{ display: 'block' }}>Storage: {product.storageInstructions}</small>}
            {product.allergenInfo && <small style={{ display: 'block' }}>Allergen info: {product.allergenInfo}</small>}
          </div>
        )}
        {commerce.date ? (
          <DeliveryNote date={commerce.date} window={commerce.window} />
        ) : (
          <p className="notice">{commerce.reason}</p>
        )}
        <div className="purchase-action" style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          {available && !commerce.open ? (
            <button className="btn primary full" onClick={commerce.selectLocation}>
              <MapPin size={17} /> Choose Delivery Location
            </button>
          ) : (
            <>
              <button
                className="btn primary"
                style={{ flex: 1 }}
                disabled={!commerce.open || !available}
                onClick={() => add(product, grams, cut, qty)}
              >
                <ShoppingBag size={18} />{' '}
                {available && commerce.open ? 'Add to Cart · ' + money(totalRupees) : 'Out of stock'}
              </button>
              {available && commerce.open && (
                <button
                  className="btn secondary"
                  onClick={() => {
                    add(product, grams, cut, qty)
                    router.push('/checkout')
                  }}
                >
                  Buy Now <ArrowRight size={16} />
                </button>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  )
}

function ProductPage({
  products,
  loading,
  error,
  commerce,
  add,
  quick,
  reload,
}: {
  products: StorefrontProduct[]
  loading: boolean
  error: string
  commerce: Commerce
  add: Add
  quick: (p: StorefrontProduct) => void
  reload: () => void
}) {
  const { id } = useParams<{ id: string }>()
  const product = products.find(p => p.slug === id || p.uuid === id || p.id === id)
  const related = products
    .filter(p => p.id !== product?.id)
    .sort((a, b) => Number(b.category === product?.category) - Number(a.category === product?.category))
    .slice(0, 4)

  return (
    <section className="wrap page product-page">
      <Link className="text-link back" to="/shop">
        <ArrowLeft size={17} /> Back to the catch
      </Link>
      {loading ? (
        <div className="skeleton" />
      ) : error ? (
        <div className="empty">
          <p className="notice" role="alert">
            {error}
          </p>
          <button className="btn secondary" onClick={reload}>
            <RefreshCw size={16} /> Retry
          </button>
        </div>
      ) : product ? (
        <>
          <h1 className="sr-only">{product.name}</h1>
          <ProductDetail key={id} product={product} commerce={commerce} add={add} />
          {related.length > 0 && (
            <section className="section">
              <h2>You might also like</h2>
              <div className="product-grid">
                {related.map(p => (
                  <ProductCard key={p.id} product={p} commerce={commerce} add={add} quick={() => quick(p)} />
                ))}
              </div>
            </section>
          )}
        </>
      ) : (
        <div className="empty">
          <Fish />
          <h1>Fish unavailable</h1>
          <p>This product is currently unpublished or out of stock.</p>
          <Link className="btn primary" to="/shop">
            Browse available fish
          </Link>
        </div>
      )}
    </section>
  )
}

function Countdown({ remaining, cutoff }: { remaining: number | null; cutoff: string }) {
  const units = [
    [remaining !== null ? Math.floor(remaining / 3600) : null, 'HRS'],
    [remaining !== null ? Math.floor(remaining / 60) % 60 : null, 'MIN'],
    [remaining !== null ? remaining % 60 : null, 'SEC'],
  ] as const
  const [h, m] = cutoff.split(':').map(Number)
  const cutoffLabel = (h % 12 || 12) + (m ? ':' + String(m).padStart(2, '0') : '') + (h < 12 ? ' AM' : ' PM')
  return (
    <div className="countdown">
      <div className="count-label">
        <span>
          <Clock3 size={19} />
        </span>
        <div>
          <strong>Time left to order</strong>
          <small>Daily cutoff {cutoffLabel} IST</small>
        </div>
      </div>
      <div className="digits" aria-label="Order cutoff countdown">
        {units.map(([number, label]) => (
          <div key={label}>
            <b>{number !== null ? String(number).padStart(2, '0') : '--'}</b>
            <small>{label}</small>
          </div>
        ))}
      </div>
    </div>
  )
}

const TRUST_ICONS = {
  fish: Fish,
  badge: BadgeCheck,
  scissors: Scissors,
  truck: Truck,
  shield: ShieldCheck,
} as const

function Landing({
  products,
  categories,
  banners,
  content,
  reviews,
  loading,
  error,
  reload,
  add,
  quick,
  commerce,
  cutoff,
  remaining,
  reviewsEnabled,
}: {
  products: StorefrontProduct[]
  categories: ReturnType<typeof useStorefrontData>['data']['categories']
  banners: HomepageBanner[]
  content: WebsiteContentConfig
  reviews: ReturnType<typeof useStorefrontData>['data']['reviews']
  loading: boolean
  error: string
  reload: () => void
  add: Add
  quick: (p: StorefrontProduct) => void
  commerce: Commerce
  cutoff: string
  remaining: number | null
  reviewsEnabled: boolean
}) {
  const featured = products.filter(p => p.featured)
  const catchList = (featured.length ? featured : products).slice(0, 8)
  const premiumBanner = banners.find(b => b.placement === 'premium_section')
  const offerBanner = banners.find(b => b.placement === 'offer_banner')

  return (
    <>
      <HeroBanner
        deliveryLabel={commerce.date ? `Next delivery: ${dateLabel(commerce.date)} (${commerce.window})` : content.hero.kicker}
        acceptingOrders={commerce.open}
        heroImageSrc="/fish/editorial-hero.webp"
        onShopClick={() => {
          const el = document.getElementById('catch')
          if (el) el.scrollIntoView({ behavior: 'smooth' })
        }}
      />
      <PromotionalBanner
        items={[
          {
            id: 'todays-offers',
            title: "Today's Offers",
            subtitle: 'Genuine savings on fresh daily catch.',
            ctaLabel: 'Shop Offers',
            imageSrc: '/fish/rohu.webp',
            imageAlt: "Today's fresh fish offers",
            badgeText: offerBanner?.eyebrow || 'Fresh Deals',
            onAction: () => { window.location.href = '/shop' },
          },
          {
            id: 'family-combos',
            title: 'Family Combos',
            subtitle: 'Curated packs for effortless family meals.',
            ctaLabel: 'Explore Combos',
            imageSrc: '/fish/katla.webp',
            imageAlt: 'Family fish combo packs',
            onAction: () => { window.location.href = '/shop' },
          },
          {
            id: 'premium-catch',
            title: 'Premium Catch',
            subtitle: 'Handpicked Hilsa, Bhetki & jumbo prawns.',
            ctaLabel: 'View Premium',
            imageSrc: '/fish/hilsa.webp',
            imageAlt: 'Premium fresh seafood catch',
            badgeText: premiumBanner?.eyebrow || 'Chef Choice',
            onAction: () => { window.location.href = '/shop' },
          },
        ]}
      />
      <section className="trust" aria-label="What to expect">
        <div className="wrap trust-grid">
          {content.trustBadges.map(badge => {
            const Symbol = TRUST_ICONS[badge.icon] ?? Fish
            return (
              <div key={badge.id || badge.label}>
                <Symbol size={19} />
                <b>{badge.label}</b>
              </div>
            )
          })}
        </div>
      </section>
      <section id="categories" className="wrap section">
        <div className="section-head">
          <div>
            <span className="eyebrow">
              <Waves size={17} /> {content.categoriesEyebrow}
            </span>
            <h2>{content.categoriesTitle}</h2>
          </div>
          <Link className="text-link" to="/shop">
            Shop all fish <ArrowRight size={17} />
          </Link>
        </div>
        <CategoryLinks categories={categories} />
      </section>
      <section id="cutoff" className="wrap">
        <div className="cutoff-band">
          <div>
            <span className="eyebrow">
              <Clock3 size={16} />
              {commerce.open ? 'Orders open' : 'Check delivery availability'}
            </span>
            <h2>Plan your morning catch.</h2>
            <p>
              {commerce.date
                ? 'Next available delivery · ' + dateLabel(commerce.date) + ' · ' + commerce.window
                : commerce.reason}
            </p>
          </div>
          <Countdown remaining={remaining} cutoff={cutoff} />
          <Link className="btn light" to="/shop">
            {commerce.open ? 'Order Now' : 'Browse fish'} <ArrowRight size={17} />
          </Link>
        </div>
      </section>
      <section id="catch" className="wrap section">
        <div className="section-head">
          <div>
            <span className="eyebrow">
              <Fish size={17} /> {content.catchEyebrow}
            </span>
            <h2>{content.catchTitle}</h2>
            <p>{content.catchSubtitle}</p>
          </div>
          <Link className="text-link" to="/shop">
            View all fish <ArrowRight size={17} />
          </Link>
        </div>
        {loading ? (
          <div className="product-grid">
            {[1, 2, 3, 4].map(n => (
              <div key={n} className="skeleton" />
            ))}
          </div>
        ) : error ? (
          <div className="empty">
            <p className="notice" role="alert">
              {error}
            </p>
            <button className="btn secondary" onClick={reload}>
              <RefreshCw size={16} /> Retry
            </button>
          </div>
        ) : catchList.length ? (
          <div className="product-grid">
            {catchList.map(p => (
              <ProductCard key={p.id} product={p} add={add} quick={() => quick(p)} commerce={commerce} />
            ))}
          </div>
        ) : (
          <div className="empty">
            <Fish />
            <h3>Today&apos;s catch is being updated</h3>
            <p>No active products are currently published. Check back shortly or browse our shop.</p>
          </div>
        )}
      </section>
      <Journey content={content} />
      {premiumBanner && (
        <section className="wrap section premium-section">
          <div>
            <span className="eyebrow">{premiumBanner.eyebrow}</span>
            <h2>{premiumBanner.title}</h2>
            <p>{premiumBanner.subtitle}</p>
            <Link className="btn light" to={premiumBanner.ctaHref || '/shop'}>
              {premiumBanner.ctaLabel || 'Explore fish'} <ArrowRight size={17} />
            </Link>
          </div>
          <FishImage id="hilsa" src={premiumBanner.imagePath} alt={premiumBanner.title} />
        </section>
      )}
      {offerBanner && (
        <section className="wrap">
          <div className="offer">
            <div>
              <span className="eyebrow">{offerBanner.eyebrow}</span>
              <h2>
                {commerce.zone?.deliveryFeePaise === 0
                  ? 'Free delivery in ' + commerce.zone.name
                  : commerce.zone?.freeDeliveryAbovePaise != null
                  ? 'Free delivery on orders ' + money(commerce.zone.freeDeliveryAbovePaise / 100) + '+'
                  : offerBanner.title}
              </h2>
              <p>{offerBanner.subtitle}</p>
            </div>
            <Link to={offerBanner.ctaHref || '/shop'} className="btn primary">
              {offerBanner.ctaLabel || 'Shop the catch'} <ArrowRight size={17} />
            </Link>
          </div>
        </section>
      )}
      <section id="about" className="wrap section why">
        <span className="eyebrow">{content.aboutEyebrow}</span>
        <h2>{content.aboutTitle}</h2>
        <p>{content.aboutBody}</p>
        <div className="why-points">
          {content.aboutPoints.map((pt, idx) => {
            const Icon = [Leaf, Scissors, Truck][idx % 3]
            return (
              <span key={pt}>
                <Icon size={19} /> {pt}
              </span>
            )
          })}
        </div>
      </section>
      {reviewsEnabled && <Reviews reviews={reviews} />}
      <section id="faq" className="wrap section faq centered">
        <span className="eyebrow">{content.faqEyebrow}</span>
        <h2>{content.faqTitle}</h2>
        {content.faqs.map(item => (
          <details key={item.question}>
            <summary>
              {item.question}
              <Plus size={17} />
            </summary>
            <p>{item.answer}</p>
          </details>
        ))}
      </section>
    </>
  )
}

const sorting = [
  ['featured', 'Recommended'],
  ['low', 'Price: Low to High'],
  ['high', 'Price: High to Low'],
  ['popular', 'Popularity'],
  ['new', 'New Arrivals'],
  ['discount', 'Highest Discount'],
  ['alpha', 'Alphabetical (A–Z)'],
]

function Shop({
  products,
  categories,
  loading,
  error,
  reload,
  quick,
  add,
  commerce,
}: {
  products: StorefrontProduct[]
  categories: ReturnType<typeof useStorefrontData>['data']['categories']
  loading: boolean
  error: string
  reload: () => void
  quick: (p: StorefrontProduct) => void
  add: Add
  commerce: Commerce
}) {
  const params = useSearchParams()
  const router = useRouter()
  const pathname = usePathname()
  const [authReady, setAuthReady] = useState(false)
  const [panel, setPanel] = useState<'filter' | 'sort'>()
  const category = params.get('category') || 'All Fish'
  const query = params.get('q') || ''
  const sort = params.get('sort') || 'featured'
  const rawWeight = Number(params.get('weight'))
  const selectedWeight = ALL_WEIGHT_OPTIONS.includes(rawWeight) ? rawWeight : 500
  const rawCut = params.get('cut') || ''
  const selectedCut = Object.values(PREP_LABEL_MAP).includes(rawCut) ? rawCut : ''

  const update = (key: string, value: string) => {
    const next = new URLSearchParams(params.toString())
    if (value) next.set(key, value)
    else next.delete(key)
    router.replace(pathname + (next.toString() ? '?' + next.toString() : ''))
  }
  const reset = () => router.replace(pathname)

  const matchedCategory = categories.find(
    c => c.slug.toLowerCase() === category.toLowerCase() || c.nameEn.toLowerCase() === category.toLowerCase()
  )

  const qLower = query.trim().toLowerCase()
  const filtered = products.filter(p => {
    const catSlug = category.toLowerCase()
    const matchesCat =
      category === 'All Fish' ||
      p.categorySlug.toLowerCase() === catSlug ||
      p.category.toLowerCase() === catSlug ||
      (matchedCategory && (p.categoryId === matchedCategory.id || p.extraCategoryIds.includes(matchedCategory.id))) ||
      (catSlug === 'todays-offers' && p.sellingPricePaise > p.effectivePricePaise) ||
      (catSlug === 'best-sellers' && p.bestSeller) ||
      (catSlug === 'new-arrivals' && p.newArrival) ||
      (catSlug === 'premium-fish' && p.premium) ||
      (catSlug === 'boneless-fish' && p.bonelessAllowed)
    const matchesQuery =
      !qLower ||
      [p.name, p.bn, p.note, p.category, ...p.aliases].join(' ').toLowerCase().includes(qLower)
    const matchesMin = !params.get('min') || p.price >= Number(params.get('min'))
    const matchesMax = !params.get('max') || p.price <= Number(params.get('max'))
    const matchesAvail = !params.get('availability') || (params.get('availability') === 'in') === p.inStock
    const matchesWeight = !params.get('weight') || productWeights(p).includes(rawWeight)
    const matchesCut = !selectedCut || productCuts(p).includes(selectedCut)
    const matchesOffers = !params.has('offers') || p.sellingPricePaise > p.effectivePricePaise
    const matchesPremium = !params.has('premium') || p.premium
    const matchesBoneless = !params.has('boneless') || p.bonelessAllowed
    const matchesSaved = !params.has('saved') || commerce.saved.includes(p.id)
    return (
      matchesCat &&
      matchesQuery &&
      matchesMin &&
      matchesMax &&
      matchesAvail &&
      matchesWeight &&
      matchesCut &&
      matchesOffers &&
      matchesPremium &&
      matchesBoneless &&
      matchesSaved
    )
  })

  if (sort === 'low') filtered.sort((a, b) => a.price - b.price)
  else if (sort === 'high') filtered.sort((a, b) => b.price - a.price)
  else if (sort === 'popular') filtered.sort((a, b) => Number(b.bestSeller) - Number(a.bestSeller) || Number(b.featured) - Number(a.featured))
  else if (sort === 'new') filtered.sort((a, b) => Number(b.newArrival) - Number(a.newArrival))
  else if (sort === 'discount') filtered.sort((a, b) => (b.sellingPricePaise - b.effectivePricePaise) - (a.sellingPricePaise - a.effectivePricePaise))
  else if (sort === 'alpha') filtered.sort((a, b) => a.name.localeCompare(b.name))

  const filters = () => (
    <>
      <div className="range-fields">
        <label className="field">
          Min ₹/kg
          <input
            type="number"
            min="0"
            value={params.get('min') ?? ''}
            placeholder="0"
            onChange={e => update('min', e.target.value)}
          />
        </label>
        <label className="field">
          Max ₹/kg
          <input
            type="number"
            min="0"
            value={params.get('max') ?? ''}
            placeholder="Any"
            onChange={e => update('max', e.target.value)}
          />
        </label>
      </div>
      <label className="field">
        Availability
        <select value={params.get('availability') ?? ''} onChange={e => update('availability', e.target.value)}>
          <option value="">All products</option>
          <option value="in">In stock</option>
          <option value="out">Sold out</option>
        </select>
      </label>
      <label className="field">
        Preferred weight
        <select value={params.get('weight') ?? ''} onChange={e => update('weight', e.target.value)}>
          <option value="">Any weight</option>
          {ALL_WEIGHT_OPTIONS.map(g => (
            <option key={g} value={g}>
              {weight(g)}
            </option>
          ))}
        </select>
      </label>
      <label className="field">
        Cutting preference
        <select value={selectedCut} onChange={e => update('cut', e.target.value)}>
          <option value="">Any preparation</option>
          {[...new Set(Object.values(PREP_LABEL_MAP))].map(cut => (
            <option key={cut}>{cut}</option>
          ))}
        </select>
      </label>
      <label className="toggle">
        <input
          type="checkbox"
          checked={params.has('offers')}
          onChange={e => update('offers', e.target.checked ? '1' : '')}
        />
        Today&apos;s offers only
      </label>
      <label className="toggle">
        <input
          type="checkbox"
          checked={params.has('premium')}
          onChange={e => update('premium', e.target.checked ? '1' : '')}
        />
        Premium fish only
      </label>
      <label className="toggle">
        <input
          type="checkbox"
          checked={params.has('boneless')}
          onChange={e => update('boneless', e.target.checked ? '1' : '')}
        />
        Boneless options only
      </label>
      {commerce.wishlistEnabled && (
        <label className="toggle">
          <input
            type="checkbox"
            checked={params.has('saved')}
            onChange={e => update('saved', e.target.checked ? '1' : '')}
          />
          Saved fish only
        </label>
      )}
    </>
  )

  const sortControl = () => (
    <select aria-label="Sort fish" value={sort} onChange={e => update('sort', e.target.value)}>
      {sorting.map(([id, label]) => (
        <option key={id} value={id}>
          {label}
        </option>
      ))}
    </select>
  )

  const chips = [
    ['category', matchedCategory?.nameEn ?? category],
    ['min', 'From ₹' + params.get('min')],
    ['max', 'Up to ₹' + params.get('max')],
    ['availability', params.get('availability') === 'in' ? 'In stock' : 'Sold out'],
    ['weight', weight(selectedWeight)],
    ['cut', selectedCut],
    ['saved', 'Saved fish'],
  ].filter(([key]) => params.has(key))

  return (
    <div className="shop-page">
      <div className="shop-mast">
        <section className="wrap">
          <nav className="breadcrumb" aria-label="Breadcrumb">
            <Link to="/">Home</Link>
            <ChevronRight size={14} />
            <span>Shop Fish</span>
          </nav>
          <span className="eyebrow">
            <Fish size={16} /> The fresh fish counter
          </span>
          <h1>{category === 'All Fish' ? "Shop Today's Catch" : matchedCategory?.nameEn ?? category}</h1>
          <p>Choose your fish, portion and preparation with live pricing and morning delivery slots.</p>
        </section>
      </div>
      <section className="wrap shop-content">
        <div className="shop-sticky">
          <div className="pills category-pills">
            <button
              className={category === 'All Fish' ? 'selected' : ''}
              aria-pressed={category === 'All Fish'}
              onClick={() => update('category', '')}
            >
              All Fish
            </button>
            {categories.map(cat => (
              <button
                className={category === cat.slug || category === cat.nameEn ? 'selected' : ''}
                aria-pressed={category === cat.slug || category === cat.nameEn}
                onClick={() => update('category', cat.slug)}
                key={cat.id}
              >
                {cat.nameEn}
              </button>
            ))}
          </div>
          <div className="shop-search">
            <label>
              <Search size={17} />
              <input
                type="search"
                aria-label="Search fish"
                placeholder="Search fish in English or Bengali"
                value={query}
                onChange={e => update('q', e.target.value)}
              />
            </label>
            <div className="desktop-sort">{sortControl()}</div>
            <div className="mobile-filters">
              <button className="btn secondary" onClick={() => setPanel('filter')}>
                Filters
              </button>
              <button className="btn secondary" onClick={() => setPanel('sort')}>
                Sort
              </button>
            </div>
          </div>
        </div>
        <div className="shop-layout">
          <aside className="summary shop-filters">
            <h2>Filters</h2>
            {filters()}
            <button className="text-link" onClick={reset}>
              Reset filters
            </button>
          </aside>
          <div className="shop-results">
            <div className="result-bar">
              <p role="status">
                {filtered.length + (filtered.length === 1 ? ' fish variety' : ' fish varieties')}
              </p>
              <div className="pills">
                {chips.map(([key, label]) => (
                  <button key={key} onClick={() => update(key, '')} aria-label={'Remove ' + label + ' filter'}>
                    {label} ×
                  </button>
                ))}
              </div>
            </div>
            {loading ? (
              <div className="product-grid">
                {[1, 2, 3, 4, 5, 6].map(n => (
                  <div key={n} className="skeleton" />
                ))}
              </div>
            ) : error ? (
              <div className="empty">
                <p className="notice" role="alert">
                  {error}
                </p>
                <button className="btn secondary" onClick={reload}>
                  <RefreshCw size={16} /> Retry
                </button>
              </div>
            ) : filtered.length ? (
              <div className="product-grid">
                {filtered.map(p => (
                  <ProductCard
                    key={p.id}
                    product={p}
                    add={add}
                    quick={() => quick(p)}
                    commerce={commerce}
                    initialGrams={selectedWeight}
                    preferredCut={selectedCut}
                  />
                ))}
              </div>
            ) : (
              <div className="empty">
                <Fish />
                <h2>No fish found</h2>
                <p>No active products match your filters right now.</p>
                <button className="btn secondary" onClick={reset}>
                  Reset filters
                </button>
              </div>
            )}
          </div>
        </div>
        {panel && (
          <Overlay title={panel === 'filter' ? 'Filter fish' : 'Sort fish'} onClose={() => setPanel(undefined)} sheet>
            {panel === 'filter' ? filters() : sortControl()}
            <button className="btn primary full" onClick={() => setPanel(undefined)}>
              Show {filtered.length} {filtered.length === 1 ? 'result' : 'results'}
            </button>
          </Overlay>
        )}
      </section>
    </div>
  )
}

function CartContents({
  lines,
  commerce,
  zone,
  change,
  close,
  drawer,
}: {
  lines: Line[]
  commerce: Commerce
  zone?: ResolvedArea['zone']
  change: (id: string, qty: number) => void
  close?: () => void
  drawer?: boolean
}) {
  const subtotalRupees = lines.reduce((sum, l) => sum + lineTotal(l), 0)
  const { amount, fee, total, minimumRemaining, savings } = computeLiveCharge(subtotalRupees, zone)
  const threshold = zone?.deliveryFeePaise && zone.freeDeliveryAbovePaise != null ? zone.freeDeliveryAbovePaise / 100 : null
  const select = () => {
    close?.()
    commerce.selectLocation()
  }

  if (!lines.length) {
    return (
      <div className="empty">
        <ShoppingBag />
        <h2>Your cart is empty</h2>
        <p>Find something fresh for your next meal.</p>
        <Link className="btn primary" to="/shop" onClick={close}>
          Shop today’s catch
        </Link>
      </div>
    )
  }

  return (
    <div className={drawer ? 'cart-layout in-drawer' : 'cart-layout'}>
      <div className="cart-lines">
        {lines.map(line => (
          <article key={line.id}>
            <FishImage
              id={line.product.id}
              src={(line.product as StorefrontProduct).imagePath}
              alt=""
            />
            <div className="cart-info">
              <Link to={'/product/' + line.product.id} onClick={close}>
                <strong>{line.product.name}</strong>
              </Link>
              <small>
                {weight(line.grams)} · {line.cut}
              </small>
              {commerce.unavailableLines.has(line.id) && <p role="status">This selection is unavailable. Remove it to continue.</p>}
              <Counter
                value={line.qty}
                set={n => change(line.id, n)}
                name={line.product.name + ' quantity'}
              />
            </div>
            <div className="line-price">
              <motion.strong key={line.qty} initial={{ opacity: 0.65 }} animate={{ opacity: 1 }}>
                {money(lineTotal(line))}
              </motion.strong>
              <button className="icon" aria-label={'Remove ' + line.product.name} onClick={() => change(line.id, 0)}>
                <Trash2 size={17} />
              </button>
            </div>
          </article>
        ))}
      </div>
      <aside className="summary">
        <h2>Order Summary</h2>
        {commerce.date ? (
          <DeliveryNote date={commerce.date} window={commerce.window} />
        ) : (
          <p className="notice">{commerce.reason}</p>
        )}
        {threshold && (
          <div className="free-delivery-progress">
            <p>
              {amount >= threshold
                ? 'Free delivery unlocked'
                : 'Add ' + money(threshold - amount) + ' more to unlock free delivery.'}
            </p>
            <progress value={Math.min(amount, threshold)} max={threshold} aria-label="Free delivery progress" />
          </div>
        )}
        <dl>
          <div>
            <dt>Subtotal</dt>
            <dd>{money(amount)}</dd>
          </div>
          <div>
            <dt>Delivery</dt>
            <dd>{zone ? (fee ? money(fee) : 'Free') : 'Select location'}</dd>
          </div>
          {savings > 0 && (
            <div>
              <dt>Free delivery savings</dt>
              <dd>{money(savings)}</dd>
            </div>
          )}
          <div className="grand">
            <dt>{zone ? 'Grand total' : 'Subtotal before delivery'}</dt>
            <dd>{money(total)}</dd>
          </div>
        </dl>
        {minimumRemaining > 0 && (
          <p className="notice">Add {money(minimumRemaining)} to reach the minimum order.</p>
        )}
        {commerce.open && !minimumRemaining && !commerce.unavailableLines.size ? (
          <Link className="btn primary full" to="/checkout" onClick={close}>
            Proceed to Checkout <ArrowRight size={17} />
          </Link>
        ) : !commerce.open ? (
          <button className="btn primary full" onClick={select}>
            Choose Delivery Location
          </button>
        ) : (
          <Link className="btn secondary full" to="/shop" onClick={close}>
            Continue Shopping
          </Link>
        )}
        {drawer && (
          <Link className="btn secondary full" to="/cart" onClick={close}>
            View full cart
          </Link>
        )}
      </aside>
    </div>
  )
}

function Footer({ content, businessName }: { content: WebsiteContentConfig; businessName: string }) {
  return (
    <footer>
      <div className="wrap footer-grid">
        <div>
          <Brand />
          <p>{content.contact.footerTagline}</p>
        </div>
        <div>
          <h3>Explore</h3>
          <Link to="/shop">Shop the catch</Link>
          <Link to="/#how">How it works</Link>
          <Link to="/#about">About {businessName}</Link>
          <Link to="/#cutoff">Delivery information</Link>
          <Link to="/#faq">Delivery &amp; payment FAQ</Link>
        </div>
        <div>
          <h3>Contact</h3>
          <a href={'mailto:' + content.contact.email}>
            <Mail size={17} /> {content.contact.email}
          </a>
          {content.contact.phone && (
            <a href={'tel:' + content.contact.phone.replace(/\s+/g, '')}>
              <Phone size={17} /> {content.contact.phone}
            </a>
          )}
          <span>
            <MapPin size={17} /> {content.contact.location}
          </span>
          {content.contact.instagramUrl && (
            <a href={content.contact.instagramUrl} target="_blank" rel="noreferrer">
              <Camera size={17} /> Instagram
            </a>
          )}
        </div>
      </div>
      <div className="wrap copyright">
        © {new Date().getFullYear()} {businessName}
      </div>
    </footer>
  )
}

export function App() {
  const live = useStorefrontData()
  const [lines, setLines] = useStored<Line[]>('cart', [])
  const [selection, setSelection] = useStored<LocationChoice>('delivery-location', null)
  const [saved, setSaved] = useStored<string[]>('wishlist', [])
  const [time, setTime] = useState<Date | null>(null)
  const [drawer, setDrawer] = useState(false)
  const [quick, setQuick] = useState<StorefrontProduct>()
  const [search, setSearch] = useState(false)
  const [searchFocused, setSearchFocused] = useState(false)
  const [searchText, setSearchText] = useState('')
  const [searchHint, setSearchHint] = useState(0)
  const [menu, setMenu] = useState(false)
  const [account, setAccount] = useState(false)
  const [locationPicker, setLocationPicker] = useState(false)
  const [dismissed, setDismissed] = useState(false)
  const [mega, setMega] = useState(false)
  const [toast, setToast] = useState<{ message: string; id: number }>()

  // Customer Supabase Auth state
  const [customerUser, setCustomerUser] = useState<{ id: string; email: string } | null>(null)
  const [customerProfile, setCustomerProfile] = useState({ fullName: '', mobile: '' })
  const [customerAccountData, setCustomerAccountData] = useState<CustomerAccountData | null>(null)
  const [customerOrders, setCustomerOrders] = useState<CustomerAccountOrder[]>([])
  const [ordersLoading, setOrdersLoading] = useState(false)
  const [ordersError, setOrdersError] = useState('')
  const [customerNotifications, setCustomerNotifications] = useState<
    Array<{ id: string; payload?: { title?: string; message?: string }; read_at?: string | null; created_at: string }>
  >([])
  const [accountMenuOpen, setAccountMenuOpen] = useState(false)
  const mergedForUserRef = useRef<string | null>(null)
  const linesRef = useRef(lines)
  const savedRef = useRef(saved)
  useEffect(() => {
    linesRef.current = lines
  }, [lines])
  useEffect(() => {
    savedRef.current = saved
  }, [saved])

  const pathname = usePathname()
  const [authReady, setAuthReady] = useState(false)
  const searchParams = useSearchParams()
  const home = pathname === '/'
  const headerRef = useRef<HTMLElement>(null)
  const mainRef = useRef<HTMLElement>(null)
  const router = useRouter()

  const loadCustomerSessionData = useCallback(async () => {
    const supabase = supabaseBrowser()
    if (!supabase) return
    const {
      data: { session },
    } = await supabase.auth.getSession()
    if (!session?.user) {
      setCustomerUser(null)
      setCustomerAccountData(null)
      setCustomerOrders([])
      setCustomerNotifications([])
      mergedForUserRef.current = null
      setAuthReady(true)
      return
    }
    setCustomerUser({ id: session.user.id, email: session.user.email ?? '' })
    setOrdersLoading(true)
    try {
      const [acctRes, ordersRes] = await Promise.all([
        fetch('/api/customer/account', {
          headers: { Authorization: `Bearer ${session.access_token}` },
          cache: 'no-store',
        }),
        fetch('/api/orders', {
          headers: { Authorization: `Bearer ${session.access_token}` },
          cache: 'no-store',
        }),
      ])
      if (acctRes.ok) {
        const acct = (await acctRes.json()) as CustomerAccountData
        setCustomerAccountData(acct)
        setCustomerProfile({
          fullName: acct.profile?.full_name ?? '',
          mobile: acct.profile?.mobile_e164 ?? '',
        })
        setCustomerNotifications(acct.notifications ?? [])
      }
      if (ordersRes.ok) {
        const ord = (await ordersRes.json()) as { orders?: CustomerAccountOrder[] }
        setCustomerOrders(ord.orders ?? [])
        setOrdersError('')
      } else {
        setOrdersError('Unable to load your orders.')
      }

      // Merge guest cart & wishlist once per authenticated session
      if (mergedForUserRef.current !== session.user.id) {
        mergedForUserRef.current = session.user.id
        const guestItems = linesRef.current.map(l => ({
          productId: (l.product as StorefrontProduct).uuid || l.product.id,
          grams: l.grams,
          preparationLabel: l.cut,
          quantity: l.qty,
        }))
        if (guestItems.length > 0) {
          await fetch('/api/customer/cart', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${session.access_token}`,
            },
            body: JSON.stringify({ mode: 'merge', items: guestItems }),
          }).catch(() => null)
        }
        if (savedRef.current.length > 0) {
          const wishRes = await fetch('/api/customer/wishlist', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${session.access_token}`,
            },
            body: JSON.stringify({ action: 'merge', productIds: savedRef.current }),
          }).catch(() => null)
          if (wishRes?.ok) {
            const wJson = (await wishRes.json()) as { productIds?: string[] }
            if (Array.isArray(wJson.productIds) && wJson.productIds.length > 0) {
              setSaved(wJson.productIds)
            }
          }
        }
      }
    } catch {
      setOrdersError('Unable to load customer session data.')
    } finally {
      setOrdersLoading(false)
      setAuthReady(true)
    }
  }, [setSaved])

  useEffect(() => {
    const initTimer = setTimeout(() => {
      void loadCustomerSessionData()
    }, 0)
    const supabase = supabaseBrowser()
    if (!supabase) return () => clearTimeout(initTimer)
    const { data: sub } = supabase.auth.onAuthStateChange(() => {
      void loadCustomerSessionData()
    })
    return () => {
      clearTimeout(initTimer)
      sub.subscription.unsubscribe()
    }
  }, [loadCustomerSessionData])

  // Realtime updates for customer orders & notifications
  useEffect(() => {
    const supabase = supabaseBrowser()
    if (!supabase || !customerUser) return
    const channel = supabase
      .channel(`customer-live-${customerUser.id}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'orders', filter: `customer_id=eq.${customerUser.id}` },
        () => void loadCustomerSessionData()
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'notifications', filter: `customer_id=eq.${customerUser.id}` },
        () => void loadCustomerSessionData()
      )
      .subscribe()
    return () => {
      void supabase.removeChannel(channel)
    }
  }, [customerUser, loadCustomerSessionData])

  useLayoutEffect(() => {
    const header = headerRef.current
    const main = mainRef.current
    const hero = main?.querySelector('.pond-hero')
    if (!home || !header || !main || !hero) return

    const measure = () => {
      main.style.setProperty('--immersive-header-height', `${header.offsetHeight}px`)
      updateGlass()
    }
    const updateGlass = () => {
      header.toggleAttribute('data-past-hero', hero.getBoundingClientRect().bottom <= header.offsetHeight)
    }
    const observer = new ResizeObserver(measure)
    observer.observe(header)
    observer.observe(hero)
    measure()
    window.addEventListener('scroll', updateGlass, { passive: true })
    return () => {
      observer.disconnect()
      window.removeEventListener('scroll', updateGlass)
      main.style.removeProperty('--immersive-header-height')
      header.removeAttribute('data-past-hero')
    }
  }, [home])

  useEffect(() => {
    const t0 = setTimeout(() => {
      setDismissed(window.sessionStorage.getItem('freshcatch:location-dismissed') === 'yes')
      setTime(new Date())
    }, 0)
    const timer = setInterval(() => setTime(new Date()), 1000)
    return () => {
      clearTimeout(t0)
      clearInterval(timer)
    }
  }, [])

  useEffect(() => {
    const targets = document.querySelectorAll<HTMLElement>('.ocean-hero-shell, .premium-section, .offer')
    const observer = new IntersectionObserver(entries => {
      entries.forEach(entry => entry.target.toggleAttribute('data-motion-visible', entry.isIntersecting))
    }, { threshold: 0.05 })
    targets.forEach(target => observer.observe(target))
    const updateVisibility = () => document.body.toggleAttribute('data-motion-hidden', document.hidden)
    document.addEventListener('visibilitychange', updateVisibility)
    updateVisibility()
    return () => {
      observer.disconnect()
      document.removeEventListener('visibilitychange', updateVisibility)
      document.body.removeAttribute('data-motion-hidden')
    }
  }, [home])

  useEffect(() => {
    if (search && (searchFocused || searchText)) return
    const timer = window.setInterval(() => setSearchHint(index => (index + 1) % 6), 3000)
    return () => window.clearInterval(timer)
  }, [search, searchFocused, searchText])

  useEffect(() => {
    if (!toast) return
    const timer = setTimeout(() => setToast(undefined), 2700)
    return () => clearTimeout(timer)
  }, [toast])

  useEffect(() => {
    if (window.location.hash)
      requestAnimationFrame(() => document.getElementById(window.location.hash.slice(1))?.scrollIntoView())
    else globalThis.window.scrollTo(0, 0)
  }, [pathname, searchParams])

  const notify = (message: string) => setToast({ message, id: Date.now() })
  const deliveryCtx: LiveDeliveryContext = live.data.delivery
  const resolved = resolveLiveDestination(deliveryCtx, selection)
  const scheduleState = time ? computeLiveSchedule(deliveryCtx, time, resolved) : null
  const nextDate = scheduleState?.dates[0] ?? ''
  const isTomorrow = scheduleState ? Date.parse(nextDate) - Date.parse(scheduleState.today) === 86_400_000 : false
  const selectLocation = () => {
    setDrawer(false)
    setQuick(undefined)
    setLocationPicker(true)
  }
  const dismissLocation = () => {
    setLocationPicker(false)
    setDismissed(true)
    window.sessionStorage.setItem('freshcatch:location-dismissed', 'yes')
  }

  const allProducts = live.products
  // Keep cart line prices synced with live database products
  const cartLines = lines.map(line => ({
    ...line,
    product: allProducts.find(p => p.id === line.product.id || p.uuid === (line.product as StorefrontProduct).uuid) ?? line.product,
  }))
  const count = lines.reduce((sum, line) => sum + line.qty, 0)
  const cartSubtotal = lines.reduce((sum, line) => sum + lineTotal(line), 0)
  const unavailableLines = new Set(lines.filter(line => {
    const product = allProducts.find(p => p.id === line.product.id)
    const variant = product?.variants.find(v => v.active && v.grams === line.grams)
    return !product || !productCuts(product).includes(line.cut) || !variant || variant.availableQuantityGrams < line.qty * line.grams
  }).map(line => line.id))

  const add: Add = (product, grams, cut, qty) => {
    if (!nextDate || !product.inStock) return
    const id =
      lines.find(line => line.product.id === product.id && line.grams === grams && line.cut === cut)?.id ??
      [product.id, product.price, grams, cut].join('|')
    setLines(previous =>
      previous.some(line => line.id === id)
        ? previous.map(line => (line.id === id ? { ...line, qty: Math.min(99, line.qty + qty) } : line))
        : [...previous, { id, product, grams, cut, qty }]
    )
    notify(product.name + ' added to your cart')
    if (quick) setQuick(undefined)
  }

  const change = (id: string, qty: number) =>
    setLines(previous =>
      qty > 0 ? previous.map(line => (line.id === id ? { ...line, qty } : line)) : previous.filter(line => line.id !== id)
    )

  const toggleSavedWishlist = (id: string) => {
    setSaved(previous => (previous.includes(id) ? previous.filter(item => item !== id) : [...previous, id]))
    if (customerUser) {
      void (async () => {
        const supabase = supabaseBrowser()
        const token = supabase ? (await supabase.auth.getSession()).data.session?.access_token : undefined
        if (!token) return
        await fetch('/api/customer/wishlist', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
          body: JSON.stringify({ action: 'toggle', productId: id }),
        }).catch(() => null)
      })()
    }
  }

  const handleReorder = (order: CustomerAccountOrder) => {
    let addedCount = 0
    for (const item of order.items) {
      const prod = allProducts.find(
        p => p.uuid === item.productId || p.id === item.product?.id || p.slug === item.product?.slug
      )
      if (!prod || !prod.inStock) continue
      const grams = item.grossGrams ?? 500
      const cut = item.preparation?.label ?? 'Curry Cut'
      const qty = item.quantity ?? 1
      const id = [prod.id, prod.price, grams, cut].join('|')
      setLines(prev =>
        prev.some(l => l.id === id)
          ? prev.map(l => (l.id === id ? { ...l, qty: Math.min(99, l.qty + qty) } : l))
          : [...prev, { id, product: prod, grams, cut, qty }]
      )
      addedCount += 1
    }
    if (addedCount > 0) {
      notify(`Added ${addedCount} item(s) from ${order.reference} to your cart`)
      setDrawer(true)
    } else {
      notify('Items from this order are currently out of stock.')
    }
  }

  const handleCustomerLogout = async () => {
    await supabaseBrowser()?.auth.signOut()
    setCustomerUser(null)
    setCustomerAccountData(null)
    setAccountMenuOpen(false)
    setAccount(false)
    notify('Signed out safely')
  }

  const commerce: Commerce = {
    unavailableLines,
    date: nextDate,
    window: scheduleState?.window ?? '',
    open: !!nextDate,
    reason: scheduleState?.reason ?? 'Checking delivery schedule…',
    selectLocation,
    zone: resolved?.zone,
    saved,
    save: toggleSavedWishlist,
    lines: cartLines,
    change,
    wishlistEnabled: live.data.featureFlags.wishlistEnabled,
  }

  const unreadNotifCount = customerNotifications.filter(n => !n.read_at).length

  const admin = pathname === '/admin'
  const deliveryBanner = !admin && time && selection && (!resolved || !nextDate) && (
    <div className="delivery-banner">
      <span>{resolved ? (scheduleState?.reason ?? 'Checking delivery schedule…') : 'Delivery is currently unavailable at your selected location.'}</span>
      <button className="text-link" onClick={selectLocation}>
        Change Location
      </button>
    </div>
  )

  const maintenance = !admin && live.data.featureFlags.maintenanceMode
  const content = live.data.websiteContent
  const isCheckout = pathname === '/checkout' || pathname.startsWith('/checkout/')

  return (
    <>
      <a href="#main" className="skip">
        Skip to content
      </a>
      {isCheckout ? (
        <header ref={headerRef} className="site-head checkout-head">
          <div className="wrap checkout-head-inner">
            <Link to="/cart" className="checkout-back-link" aria-label="Back to cart">
              <ArrowLeft size={20} aria-hidden="true" />
              <span className="checkout-back-text">Cart</span>
            </Link>
            <Brand />
            <div className="checkout-secure-badge" aria-label="Secure Checkout">
              <ShieldCheck size={16} aria-hidden="true" />
              <span>Secure Checkout</span>
            </div>
          </div>
        </header>
      ) : (
      <header ref={headerRef} className="site-head">
        <AnnouncementBar
          messages={[
            content.announcementPrefix,
            isTomorrow ? content.announcementHighlight : 'Next Available Morning Delivery',
            ...content.trustBadges.map(badge => badge.label),
          ].filter(Boolean)}
        />
        <div className="wrap navigation">
          <button className="icon menu-toggle shrink-0" aria-label="Open navigation" aria-expanded={menu} aria-controls="mobile-site-menu" onClick={() => setMenu(true)}>
            <span className="hamburger-lines" aria-hidden="true"><span /><span /><span /></span>
          </button>
          <Brand />
          <nav aria-label="Main navigation">
            <NavLink end to="/">
              Home
            </NavLink>
            <NavLink to="/shop">Shop Fish</NavLink>
            <button
              onClick={() => setMega(!mega)}
              aria-expanded={mega}
              aria-controls={mega ? 'category-menu' : undefined}
            >
              Categories <ChevronDown size={14} />
            </button>
            <Link to="/#how">How It Works</Link>
            <Link to="/#about">About Us</Link>
          </nav>
          <div className="header-tools">
            <HeaderLocationSelector selection={selection} resolved={resolved} open={selectLocation} />
            <Link className="icon mobile-account-control shrink-0" to={customerUser ? '/account' : '/login'} aria-label={customerUser ? 'My account' : 'Log in'}>
              <UserRound size={21} />
            </Link>
            <button className="header-search desktop-tool" aria-label="Search fish" onClick={() => setSearch(true)}>
              <Search size={20} />
              <span key={searchHint} className="search-hint">{['Search for Rohu', 'Search for Hilsa', 'Search for Katla', 'Search for Prawns', 'Search for রুই', 'Search for fresh fish'][searchHint]}</span>
            </button>
            {customerUser ? (
              <div className="account-menu-wrap desktop-tool">
                <button
                  type="button"
                  className="account-pill-btn"
                  aria-expanded={accountMenuOpen}
                  aria-label="Customer account menu"
                  onClick={() => setAccountMenuOpen(!accountMenuOpen)}
                >
                  <span className="header-avatar">
                    {customerAccountData?.profile.avatar_url ? (
                      <img src={customerAccountData.profile.avatar_url} alt="" />
                    ) : (
                      (customerProfile.fullName || customerUser.email || 'T')[0]?.toUpperCase()
                    )}
                  </span>
                  {unreadNotifCount > 0 && <b className="notif-badge">{unreadNotifCount}</b>}
                  <ChevronDown size={14} />
                </button>
                {accountMenuOpen && (
                  <div className="account-dropdown" role="menu">
                    <div className="account-dropdown-head">
                      <strong>{customerProfile.fullName || 'TazaMachh Customer'}</strong>
                      <small>{customerProfile.mobile || customerUser.email}</small>
                    </div>
                    <Link to="/account" role="menuitem" onClick={() => setAccountMenuOpen(false)}>
                      <UserRound size={15} /> My Account
                    </Link>
                    <Link to="/orders" role="menuitem" onClick={() => setAccountMenuOpen(false)}>
                      <PackageCheck size={15} /> My Orders ({customerOrders.length})
                    </Link>
                    <Link to="/account?tab=addresses" role="menuitem" onClick={() => setAccountMenuOpen(false)}>
                      <MapPin size={15} /> Saved Addresses
                    </Link>
                    <Link to="/account?tab=wishlist" role="menuitem" onClick={() => setAccountMenuOpen(false)}>
                      <Heart size={15} /> Wishlist ({saved.length})
                    </Link>
                    <Link to="/account?tab=notifications" role="menuitem" onClick={() => setAccountMenuOpen(false)}>
                      <Bell size={15} /> Notifications {unreadNotifCount > 0 ? `(${unreadNotifCount})` : ''}
                    </Link>
                    <button type="button" role="menuitem" onClick={() => void handleCustomerLogout()}>
                      <LogOut size={15} /> Logout
                    </button>
                  </div>
                )}
              </div>
            ) : (
              <div className="header-auth-links desktop-tool">
                <Link to="/login" className="btn secondary header-auth-btn">
                  Login
                </Link>
                <Link to="/register" className="btn primary header-auth-btn">
                  Register
                </Link>
              </div>
            )}
            <button
              className="cart-button"
              aria-label={'Open cart, ' + count + ' items'}
              onClick={() => setDrawer(true)}
            >
              <ShoppingBag size={19} />
              {count > 0 && <span>{money(cartSubtotal)}</span>}
              <b key={count} aria-hidden="true">{count}</b>
            </button>
          </div>
          <button className="mobile-header-search" type="button" onClick={() => setSearch(true)}>
            <Search size={19} aria-hidden="true" />
            <span key={searchHint} className="search-hint">{['Search for Rohu', 'Search for Hilsa', 'Search for Katla', 'Search for Prawns', 'Search for রুই', 'Search for fresh fish'][searchHint]}</span>
          </button>
        </div>
        <nav aria-label="Category navigation" className="border-t border-[#DCE7F0]/70 bg-white/95">
          <div className="wrap flex items-center gap-1 overflow-x-auto py-1.5 scrollbar-none">
            {[
              { label: 'Home', to: '/' },
              { label: 'All Fish', to: '/shop' },
              ...live.data.categories.slice(0, 8).map(c => ({
                label: c.nameEn,
                to: `/shop?category=${encodeURIComponent(c.slug)}`,
              })),
            ].map(item => {
              const isActive =
                item.to === '/'
                  ? pathname === '/'
                  : item.to === '/shop'
                    ? pathname === '/shop' && !searchParams.get('category')
                    : pathname === '/shop' && searchParams.get('category') === item.to.split('category=')[1]
              return (
                <Link
                  key={item.to}
                  to={item.to}
                  className={`relative shrink-0 whitespace-nowrap rounded-lg px-3 py-1.5 text-[13px] font-semibold transition-colors ${
                    isActive
                      ? 'text-[#0066CC]'
                      : 'text-[#64748B] hover:bg-[#EAF6FF]/60 hover:text-[#102A43]'
                  }`}
                >
                  {item.label}
                  {isActive && (
                    <motion.span
                      layoutId="activeCategoryUnderline"
                      className="absolute inset-x-3 -bottom-1.5 h-0.5 rounded-full bg-[#0066CC]"
                      transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
                    />
                  )}
                </Link>
              )
            })}
          </div>
        </nav>
        {mega && (
          <div
            className="mega-menu"
            id="category-menu"
            onKeyDown={e => {
              if (e.key === 'Escape') {
                setMega(false)
                document.querySelector<HTMLElement>('.navigation nav button')?.focus()
              }
            }}
            onClick={() => setMega(false)}
          >
            <div className="wrap">
              <CategoryLinks categories={live.data.categories} menu />
            </div>
          </div>
        )}
        {home && deliveryBanner}
      </header>
      )}
      {!home && !isCheckout && deliveryBanner}
      {maintenance && (
        <div className="delivery-banner" role="status">
          <strong>Store Notice:</strong> {live.data.featureFlags.maintenanceMessage}
        </div>
      )}
      <main id="main" ref={mainRef}>
        <motion.div
          key={pathname}
          initial={home ? false : { opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ duration: 0.22 }}
        >
          <Suspense
            fallback={
              <div className="wrap page" role="status">
                <div className="skeleton" />
                Loading…
              </div>
            }
          >
            {home ? (
              <Landing
                products={allProducts}
                categories={live.data.categories}
                banners={live.data.banners}
                content={content}
                reviews={live.data.reviews}
                loading={live.loading}
                error={live.error}
                reload={() => void live.reload(false)}
                add={add}
                quick={setQuick}
                commerce={commerce}
                cutoff={resolved?.zone.cutoffTime ?? deliveryCtx.operating.cutoff}
                remaining={scheduleState ? scheduleState.remaining : null}
                reviewsEnabled={live.data.featureFlags.reviewsEnabled}
              />
            ) : pathname === '/shop' ? (
              <Shop
                products={allProducts}
                categories={live.data.categories}
                loading={live.loading}
                error={live.error}
                reload={() => void live.reload(false)}
                add={add}
                quick={setQuick}
                commerce={commerce}
              />
            ) : pathname.startsWith('/product/') ? (
              <ProductPage
                products={allProducts}
                loading={live.loading}
                error={live.error}
                commerce={commerce}
                add={add}
                quick={setQuick}
                reload={() => void live.reload(false)}
              />
            ) : pathname === '/cart' ? (
              <section className="wrap page">
                <Link to="/shop" className="text-link back">
                  <ArrowLeft size={17} /> Continue shopping
                </Link>
                <h1>Your Cart</h1>
                <CartContents
                  lines={cartLines}
                  commerce={commerce}
                  zone={resolved?.zone}
                  change={change}
                />
              </section>
            ) : pathname === '/checkout' && unavailableLines.size ? (
              <section className="wrap section">
                <h1>Review your cart</h1>
                <p>{live.loading ? 'Checking availability…' : 'One or more selections are unavailable.'}</p>
                <Link className="btn primary" to="/cart">View cart</Link>
              </section>
            ) : pathname === '/checkout' ? (
              <Checkout
                lines={cartLines}
                deliveryCtx={deliveryCtx}
                destination={selection}
                paymentSettings={live.data.paymentSettings}
                couponsEnabled={live.data.featureFlags.couponsEnabled}
                time={time ?? new Date(0)}
                changeLocation={selectLocation}
                onOrderPlaced={() => {
                  setLines([])
                  void loadCustomerSessionData()
                  void live.reload(true)
                }}
                customerUser={customerUser}
                authReady={authReady}
                customerProfile={customerProfile}
                savedAddresses={customerAccountData?.addresses ?? []}
                openAuth={() => router.push('/login?next=/checkout')}
              />
            ) : pathname === '/login' ? (
              <CustomerAuthFlow initialMode="signin" onAuthenticated={loadCustomerSessionData} />
            ) : pathname === '/register' ? (
              <CustomerAuthFlow initialMode="signup" onAuthenticated={loadCustomerSessionData} />
            ) : pathname === '/auth/reset-password' ? (
              <CustomerAuthFlow initialMode="reset" onAuthenticated={loadCustomerSessionData} />
            ) : pathname === '/account' ? (
              <CustomerAccountDashboard
                accountData={customerAccountData}
                orders={customerOrders}
                products={allProducts}
                deliveryCtx={deliveryCtx}
                savedWishlistIds={saved}
                onToggleWishlist={toggleSavedWishlist}
                onReorder={handleReorder}
                onReload={loadCustomerSessionData}
                onLogout={handleCustomerLogout}
              />
            ) : pathname === '/orders' ? (
              <OrderHistory
                orders={customerOrders as unknown as CustomerOrderSummary[]}
                signedIn={!!customerUser}
                loading={ordersLoading}
                error={ordersError}
                onSignIn={() => router.push('/login?next=/orders')}
              />
            ) : pathname.startsWith('/order/') ? (
              <Confirmation key={pathname} customerUser={customerUser} authReady={authReady} openAuth={() => router.push('/login?next=' + encodeURIComponent(pathname))} />
            ) : pathname === '/admin' ? (
              <AdminAccess />
            ) : (
              <section className="wrap page">
                <h1>Page not found</h1>
                <Link className="btn primary" to="/">
                  Back to TazaMachh
                </Link>
              </section>
            )}
          </Suspense>
        </motion.div>
      </main>
      <OceanFreshFooter
        businessName={live.data.delivery.operating.businessName || 'TazaMachh'}
        tagline={content.contact.footerTagline || 'Order Today. Fresh Tomorrow.'}
        email={content.contact.email}
        phone={content.contact.phone}
        address={content.contact.location}
        instagramUrl={content.contact.instagramUrl}
        whatsappUrl={content.contact.whatsappUrl}
        deliveryAreas={live.data.delivery.zones.filter(z => z.active).map(z => z.name)}
        onSelectLocation={selectLocation}
      />
      {!admin && pathname !== '/checkout' && count > 0 && (
        <Link className="mobile-cart-summary" to="/cart" aria-label={`View cart: ${count} items, ${money(cartSubtotal)} subtotal`}>
          <span>{count} {count === 1 ? 'item' : 'items'} · {money(cartSubtotal)}</span>
          <strong>View Cart <ArrowRight size={17} aria-hidden="true" /></strong>
        </Link>
      )}
      {!admin && (
        <nav className="mobile-nav" aria-label="Mobile navigation">
          <NavLink end to="/">
            <Home size={19} />
            Home
          </NavLink>
          <NavLink to="/shop">
            <Fish size={19} />
            Shop
          </NavLink>
          <NavLink to="/orders">
            <PackageCheck size={19} />
            Orders
          </NavLink>
          <NavLink to={customerUser ? '/account' : '/login'}>
            <UserRound size={19} />
            {customerUser ? 'Account' : 'Login'}
          </NavLink>
          <button type="button" onClick={() => setSearch(true)}>
            <Search size={19} />
            Search
          </button>
        </nav>
      )}
      <Overlay
        title="Your Cart"
        side
        open={drawer}
        onClose={() => {
          setDrawer(false)
          requestAnimationFrame(() => document.querySelector<HTMLButtonElement>('.cart-button')?.focus())
        }}
      >
        <CartContents
          lines={cartLines}
          commerce={commerce}
          zone={resolved?.zone}
          change={change}
          close={() => setDrawer(false)}
          drawer
        />
      </Overlay>
      {quick && (
        <Overlay title="Quick View" onClose={() => setQuick(undefined)}>
          <ProductDetail product={quick} commerce={commerce} add={add} />
        </Overlay>
      )}
      {search && (
        <Overlay title="Find your fish" onClose={() => setSearch(false)}>
          <form
            className="search-form"
            onSubmit={e => {
              e.preventDefault()
              const q = new FormData(e.currentTarget).get('q')
              setSearch(false)
              router.push('/shop?q=' + encodeURIComponent(String(q)))
            }}
          >
            <label className="field">
              Search by English or Bengali name
              <input type="search" name="q" value={searchText} onChange={e => setSearchText(e.target.value)} onFocus={() => setSearchFocused(true)} onBlur={() => setSearchFocused(false)} placeholder={['Search for Rohu', 'Search for Hilsa', 'Search for Katla', 'Search for Prawns', 'Search for রুই', 'Search for fresh fish'][searchHint]} autoFocus />
            </label>
            <button className="btn primary">
              <Search size={18} /> Search
            </button>
          </form>
        </Overlay>
      )}
      {menu && (
        <Overlay title="TazaMachh" side onClose={() => setMenu(false)}>
          <nav className="mobile-menu" id="mobile-site-menu" aria-label="Site navigation">
            {[
              ['/', 'Home'],
              ['/shop', 'Shop Fish'],
              ['/#categories', 'Categories'],
              ['/#how', 'How It Works'],
              ['/#about', 'About Us'],
              ...(customerUser
                ? [
                    ['/account', 'My Account'],
                    ['/orders', `My Orders (${customerOrders.length})`],
                    ['/account?tab=addresses', 'Saved Addresses'],
                    ['/account?tab=wishlist', `Wishlist (${saved.length})`],
                  ]
                : [
                    ['/login', 'Login'],
                    ['/register', 'Register'],
                  ]),
            ].map(([path, label]) => (
              <Link key={path} to={path} onClick={() => setMenu(false)}>
                {label}
                <ArrowRight size={16} />
              </Link>
            ))}
            {customerUser && (
              <button
                type="button"
                className="btn secondary"
                style={{ marginTop: 10 }}
                onClick={() => {
                  setMenu(false)
                  void handleCustomerLogout()
                }}
              >
                <LogOut size={16} /> Logout
              </button>
            )}
          </nav>
        </Overlay>
      )}
      {account && (
        <Overlay title={customerUser ? 'Your Account' : 'Customer Sign In'} onClose={() => setAccount(false)}>
          {customerUser ? (
            <div>
              <p>
                Signed in as <strong>{customerProfile.fullName || customerUser.email}</strong>
              </p>
              <div className="form-actions">
                <Link to="/account" className="btn primary" onClick={() => setAccount(false)}>
                  <UserRound size={17} /> My Account
                </Link>
                <Link to="/orders" className="btn secondary" onClick={() => setAccount(false)}>
                  <PackageCheck size={17} /> My Orders ({customerOrders.length})
                </Link>
                <button
                  type="button"
                  className="btn secondary"
                  onClick={() => void handleCustomerLogout()}
                >
                  <LogOut size={16} /> Logout
                </button>
              </div>
            </div>
          ) : (
            <CustomerAuthFlow
              compact
              initialMode="signin"
              onAuthenticated={async () => {
                await loadCustomerSessionData()
                setAccount(false)
              }}
            />
          )}
        </Overlay>
      )}
      {!admin && (locationPicker || (!selection && !dismissed)) && (
        <LocationSelectionModal
          open
          zones={deliveryCtx.zones}
          localities={deliveryCtx.localities}
          initialLocation={selection && 'confirmed' in selection ? {...selection, latitude: selection.latitude ?? null, longitude: selection.longitude ?? null} : null}
          onClose={dismissLocation}
          onUnsupported={pin => setSelection({pin, unsupported: true})}
          onConfirm={choice => { setSelection(choice); dismissLocation() }}
        />
      )}
      {!admin && !isCheckout && (
        <MobileBottomNavigation
          activePath={pathname || '/'}
          cartCount={count}
          cartTotal={cartSubtotal}
          onNavigate={path => router.push(path)}
          onOpenCart={() => setDrawer(true)}
          onOpenSearch={() => setSearch(true)}
        />
      )}
      {toast && (
        <motion.div className="toast" role="status" key={toast.id} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}>
          <PackageCheck size={20} />
          {toast.message}
        </motion.div>
      )}
    </>
  )
}

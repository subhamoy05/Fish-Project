import { prepareMerge, retryMerge } from '@/lib/cart-sync'
import { Text as LocalizedText } from '@/lib/i18n'
import { StoreImage } from '@/components/shared/StoreImage'
import { accountSection, accountTitles } from '@/components/account/routes'
import { timedFetch } from '@/lib/timed-fetch'
import { BusyLabel, CartLoader, CategorySkeleton, CategoryPageSkeleton, CheckoutLoader, DashboardSkeleton, PageLoader, ProductSkeleton } from '@/components/loading'
import { HeaderSearch, belongsTo } from '@/components/storefront/HeaderSearch'
import { FishSearch } from '@/components/storefront/FishSearch'
import { ProductReviews } from '@/components/Reviews'
import dynamic from 'next/dynamic'
import {AnnouncementMarquee, DeliveryNote, Counter} from './StorefrontControls'
import {productWeights,productCuts,formatOfferBadge,portions,type Portion} from './product-options'
import {


  computeLiveCharge,
  computeLiveSchedule,
  resolveLiveDestination,
  type LiveDeliveryContext,
  type LocationChoice,
  type ResolvedArea,
} from '@/features/delivery/components/DeliveryLocationModal'
import * as Dialog from '@radix-ui/react-dialog'
import { lazy, Suspense, useCallback, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react'
import { useStorefrontData, type StorefrontProduct } from '@/features/products/hooks/useStorefrontData'
import { supabaseBrowser } from '@/lib/supabase-browser'
import type { HomepageBanner, WebsiteContentConfig } from '@/lib/platform-types'
import { Link, NavLink } from '@/components/shared/Link'
import { useParams, usePathname, useRouter, useSearchParams } from 'next/navigation'
import { motion, useReducedMotion } from 'framer-motion'
import {
  House, LayoutGrid, CircleHelp, Info, LogIn, UserPlus,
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
  LogOut,
  Mail,
  MapPin,
  Menu, ShoppingCart, Tags, LifeBuoy,
  PackageCheck,
  Phone,
  Plus,
  Minus,
  Check,
  RefreshCw,
  Search,
  Scissors,
  SlidersHorizontal,
  Sparkles,
  ShieldCheck,
  ShoppingBag,
  Trash2,
  Truck,
  UserRound,
  X,
  Waves,
} from 'lucide-react'
import { money, weight, lineTotal, dateLabel, useStored } from '@/store'
import type { Line } from '@/store'
import { Overlay } from '@/components/ui/Overlay'
import { CutArt, DeliveryStatusBar, FishImage, OrderHistory, type CustomerOrderSummary } from '@/features/home/components/StorefrontExperience'
import { HowItWorksSection } from '@/components/storefront/HowItWorksSection'
import { FAQAccordion } from '@/components/storefront/FAQAccordion'
import { LoginModal } from '@/components/auth/LoginModal'
import { matchesFish } from '@/lib/fish-search'
import { LanguageSelector, localized, useLanguage } from '@/lib/i18n'
import { MobileRouteHeader, ShoppingScrollBar } from '@/components/layout/MobileHeader'
import { StorefrontBrand as Brand } from '@/components/layout/StorefrontBrand'
import { AppearanceSelector } from '@/components/layout/StorefrontTheme'
import { getHeaderVisibility } from '@/components/layout/header-visibility'
import { MobileBottomNavigation } from '@/components/storefront/MobileBottomNavigation'
import { HeroBanner } from '@/components/storefront/HeroBanner'
import { PromotionalBanner } from '@/components/storefront/PromotionalBanner'
import { OceanFreshFooter } from '@/components/storefront/Footer'
import { BRAND, currentBrandText } from '@/lib/brand'
import {
  CustomerAccountDashboard,
  type CustomerAccountData,
  type CustomerAccountOrder,
} from '@/components/account/CustomerAccountDashboard'

const LocationSelectionModal = dynamic(() => import('@/components/map/LocationSelectionModal'))
const Checkout = lazy(() => import('@/features/checkout/components/CheckoutView').then(module => ({ default: module.Checkout })))
const Confirmation = lazy(() => import('@/features/checkout/components/CheckoutView').then(module => ({ default: module.Confirmation })))
const CartCheckoutDrawer = lazy(() => import('@/features/checkout/components/CartCheckoutDrawer'))

// Use the same signed-out snapshot for SSR and the first hydration render.
// React reads the client snapshot after hydration, even with a cached session.
const subscribeToHydration = () => () => {}
const getClientHydration = () => true
const getServerHydration = () => false

type Add = (product: StorefrontProduct, grams: number, cut: string, qty: number) => void | Promise<boolean>
type Commerce = {
  localityId?: string
  unavailableLines: Set<string>
  date: string
  window: string
  canAdd: boolean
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

function flyProduct(card: HTMLElement) {
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
  const image = card.querySelector('img')
  const target = Array.from(document.querySelectorAll<HTMLElement>(
    window.matchMedia('(max-width: 768px)').matches ? '[data-mobile-cart]' : '.market-cart'
  )).find(el => el.getBoundingClientRect().width > 0)
  if (!image || !target) return
  const from = image.getBoundingClientRect()
  const to = target.getBoundingClientRect()
  const thumb = document.createElement('img')
  thumb.src = image.currentSrc || image.src
  thumb.className = 'cart-flight'
  thumb.alt = ''
  thumb.style.left = from.left + from.width / 2 - 22 + 'px'
  thumb.style.top = from.top + from.height / 2 - 22 + 'px'
  document.body.appendChild(thumb)
  const dx = to.left + to.width / 2 - from.left - from.width / 2
  const dy = to.top + to.height / 2 - from.top - from.height / 2
  const animation = thumb.animate([
    { transform: 'translate(0,0) scale(1)', opacity: 1 },
    { transform: `translate(${dx * .5}px,${dy * .5 - 65}px) scale(.8)`, opacity: 1, offset: .5 },
    { transform: `translate(${dx}px,${dy}px) scale(.18)`, opacity: .7 },
  ], { duration: 550, easing: 'cubic-bezier(.2,.65,.3,1)' })
  animation.onfinish = () => {
    thumb.remove()
    target.classList.remove('cart-bounce')
    void target.offsetWidth
    target.classList.add('cart-bounce')
  }
  animation.oncancel = () => thumb.remove()
}

function ProductCard({
  product,
  add,
  quick,
  commerce,
  initialGrams = 500,
  preferredCut = '',
  option, onChoose, pending = false, onVisit,
  onOptions, index = 0,
}: {
  product: StorefrontProduct
  add: Add
  quick: () => void
  commerce: Commerce
  initialGrams?: number
  preferredCut?: string
  option?: Portion
  onChoose?: () => void
  pending?: boolean
  onVisit?: () => void
  onOptions?: () => void
  index?: number
}) {
  const { language, t } = useLanguage()
  const availableWeights = productWeights(product)
  const fallbackGrams = availableWeights.includes(initialGrams) ? initialGrams : availableWeights[0]
  const selectedLine = option && commerce.lines.find(item => item.product.id === product.id && item.product.price === product.price)
  const grams = selectedLine ? selectedLine.grams : option?.grams ?? fallbackGrams
  const availableCuts = productCuts(product)
  const cut = selectedLine ? selectedLine.cut : option?.cut ?? (availableCuts.includes(preferredCut) ? preferredCut : availableCuts[0])
  const available = product.inStock && product.effectivePricePaise > 0
  const line = commerce.lines.find(
    item => item.product.id === product.id && item.product.price === product.price && item.grams === grams && item.cut === cut
  )
  const customisable = availableWeights.length > 1 || availableCuts.length > 1
  const wished = commerce.saved.includes(product.id)
  const hasDiscount = product.sellingPricePaise > product.effectivePricePaise
  const cardRef = useRef<HTMLElement>(null)
  const reducedMotion = useReducedMotion()
  const hadLine = useRef(!!line)
  useLayoutEffect(() => {
    const added = !hadLine.current && !!line
    const removed = hadLine.current && !line
    hadLine.current = !!line
    if (removed && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
      cardRef.current?.querySelector('.fresh-add')?.animate(
        [{ transform: 'scaleX(.85)', opacity: .75 }, { transform: 'scaleX(1)', opacity: 1 }],
        { duration: 220, easing: 'ease-out' }
      )
    }
    if (!added || matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const stepper = cardRef.current?.querySelector('.fresh-stepper')
    stepper?.animate([{ transform: 'scaleX(.82)', opacity: .75 }, { transform: 'scaleX(1)', opacity: 1 }], { duration: 220, easing: 'ease-out' })
    stepper?.querySelector('.stepper-confirm')?.animate([
      { opacity: 1 }, { opacity: 1, offset: .55 }, { opacity: 0 },
    ], { duration: 600 })
    stepper?.querySelector('.stepper-number')?.animate([
      { opacity: 0 }, { opacity: 0, offset: .55 }, { opacity: 1 },
    ], { duration: 600 })
  }, [line])
  async function addOne() {
    await add(product, grams, cut, 1)
  }

  return (
    <motion.article
      ref={cardRef}
      className="product-card fresh-card"
      data-product-card={product.id}
      initial={reducedMotion ? false : { opacity: 0, y: 8 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true }}
      transition={{ duration: 0.2, delay: (index % 4) * 0.01 }}
    >
      <div className="product-photo">
        <Link to={'/product/' + product.slug} onClick={onVisit} aria-label={product.name + ' details'}>
          <FishImage reveal eager={index < 4} id={product.slug} src={product.imagePath} alt="" />
        </Link>
        {hasDiscount && available && <span className="fresh">{formatOfferBadge(product)}</span>}
        <div className="photo-actions">
          {commerce.wishlistEnabled && (
            <button
              type="button"
              className="fresh-heart"
              aria-pressed={wished}
              onClick={() => commerce.save(product.id)}
              aria-label={'Save ' + product.name}
            >
              <Heart size={19} fill={wished ? 'currentColor' : 'none'} />
              {wished && <span className="heart-particles" aria-hidden="true"><i/><i/><i/><i/></span>}
            </button>
          )}
        </div>
      </div>
      <div className="product-body">
        <div className="product-name">
          <Link to={'/product/' + product.slug} onClick={onVisit}>{localized(language, { en: product.name, hi: product.hi, bn: product.bn })}</Link>
        </div>
        {option && onOptions && portions(product).length > 1
          ? <button type="button" className="card-portion portion-picker" onClick={onOptions} aria-label={'Choose cut and weight for ' + product.name}>
              {weight(grams)}{cut ? ' · ' + t(cut) : ''} <ChevronDown size={13} aria-hidden="true"/>
            </button>
          : <small className="card-portion">{weight(grams)}{cut ? ' · ' + t(cut) : ''}</small>}
        <div className="card-buy-row">
          <div className="price">
            {money(lineTotal({ id: '', product, grams, cut, qty: 1 }))}
          </div>
          {!available ? <span className="card-unavailable">{<LocalizedText>{"Out of stock"}</LocalizedText>}</span>
            : !commerce.canAdd ? <button className="btn secondary" onClick={commerce.selectLocation}>Location</button>
            : <div className="fresh-action" data-quantity={!!line}>
                {line ? <div className="fresh-stepper">
                  <Check className="stepper-confirm" size={16} aria-hidden="true"/>
                  <button type="button" aria-label={'Decrease ' + product.name} onClick={() => commerce.change(line.id, line.qty - 1)}><Minus size={15}/></button>
                  <span className="rolling-number stepper-number" key={line.qty} aria-live="polite">{line.qty}</span>
                  <button type="button" aria-label={'Increase ' + product.name} disabled={pending || line.qty >= 99} onClick={() => void addOne()}><Plus size={15}/></button>
                </div> : <button type="button" className="fresh-add" disabled={pending} onClick={() => onChoose ? onChoose() : customisable ? quick() : void addOne()} aria-label={'Add ' + product.name}>
                  <BusyLabel busy={pending}><span className="add-symbol"><Plus size={16}/></span> {t('ADD')}</BusyLabel>
                </button>}
              </div>}
        </div>
        <small className="card-unit">{money(product.price)}/kg</small>
        {line && available && commerce.canAdd && customisable && !option &&
          <button className="card-customise" onClick={quick}>Customise cut &amp; weight</button>}
      </div>
    </motion.article>
  )
}

function ProductDetail({
  initial, pending, failure, clearFailure, onArea,
  product,
  commerce,
  add,
}: {
  onArea?:(grams:number,cut:string,qty:number)=>void
  clearFailure?: () => void
  initial?:Portion; pending?:boolean; failure?:string
  product: StorefrontProduct
  commerce: Commerce
  add: Add
}) {
  const { language, t } = useLanguage()
  const availableWeights = initial ? [...new Set(portions(product).map(o=>o.grams))] : productWeights(product)
  const availableCuts = productCuts(product)
  const [grams, setGrams] = useState(initial?.grams ?? (availableWeights.includes(500) ? 500 : availableWeights[0]))
  const [cut, setCut] = useState(initial?.cut ?? availableCuts[0])
  const [qty, setQty] = useState(initial?.qty ?? 1)
  const [detail, setDetail] = useState(false)
  const [zoom, setZoom] = useState(false)
  const router = useRouter()
  const available = product.inStock && product.effectivePricePaise > 0
  const hasDiscount = product.sellingPricePaise > product.effectivePricePaise
  const offerText = formatOfferBadge(product)
  const totalRupees = lineTotal({ id: '', product, grams, cut, qty })

  const gallery = product.galleryPaths.length ? [product.imagePath, ...product.galleryPaths].filter(Boolean) as string[] : []
  const preparationCharge = totalRupees - Math.round(product.effectivePricePaise * grams / 1000)*qty/100
  const activeSrc = detail && gallery[1] ? gallery[1] : product.imagePath

  return (
    <div className="product-detail" data-counter={!!initial}>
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
          {localized(language, { en: product.name, hi: product.hi, bn: product.bn })}
        </h2>
        {product.shortDescription && <p><strong>{product.shortDescription}</strong></p>}
        <p>{localized(language, { en: product.note, hi: product.descriptionHi, bn: product.descriptionBn })}</p>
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
        <fieldset className="field" disabled={pending}>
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
                onClick={() => { clearFailure?.(); setGrams(g) }}
              >
                {weight(g)}
              </button>
            ))}
          </div>
        </fieldset>
        <fieldset className="field" disabled={pending}>
          <legend>Preparation &amp; Cutting</legend>
          <div className="cut-options">
            {availableCuts.map(c => (
              <button type="button" key={c} aria-pressed={c === cut} onClick={() => { clearFailure?.(); setCut(c) }}>
                <CutArt cut={c} />
                {t(c)}
              </button>
            ))}
          </div>
        </fieldset>
        <div className="field">
          <span>Quantity</span>
          <Counter value={qty} set={n => { if (!pending) { clearFailure?.(); setQty(n) } }} />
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
        {initial && <p className="counter-total">{weight(grams)} × {qty} · {money(totalRupees)} {preparationCharge>0 ? 'including '+money(preparationCharge)+' preparation' : 'including preparation'}</p>}
        <div className="purchase-action" style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          {failure && <p role="alert" style={{width:"100%"}}>{failure}</p>}
          {available && !commerce.canAdd ? (
            <button className="btn primary full" onClick={() => initial && onArea ? onArea(grams,cut,qty) : commerce.selectLocation()}>
              <MapPin size={17} /> Choose Delivery Location
            </button>
          ) : (
            <>
              <button
                className="btn primary"
                style={{ flex: 1 }}
                disabled={pending || !commerce.canAdd || !available}
                onClick={() => add(product, grams, cut, qty)}
              >
                <ShoppingBag size={18} />{' '}
                <BusyLabel busy={!!pending}>{available && commerce.canAdd ? 'Add to Cart · ' + money(totalRupees) : 'Out of stock'}</BusyLabel>
              </button>
              {available && commerce.canAdd && (
                <button
                  className="btn secondary"
                  disabled={pending}
                  onClick={async () => {
                    if (await add(product, grams, cut, qty)) router.push('/checkout')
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
  purchase,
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
  purchase: ReturnType<typeof usePurchase>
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
        <ProductSkeleton count={1} />
      ) : error ? (
        <div className="empty">
          <p className="notice" role="alert">
            {error}
          </p>
          <button className="btn secondary" onClick={reload}>
            <RefreshCw size={16} /> {<LocalizedText>{"Retry"}</LocalizedText>}
          </button>
        </div>
      ) : product ? (
        <>
          <h1 className="sr-only">{product.name}</h1>
          <ProductDetail pending={purchase.pending} failure={purchase.failure} clearFailure={purchase.clearFailure} key={id} product={product} commerce={commerce} add={add} />
          {product.reviewsEnabled && <ProductReviews key={product.uuid} product={product.uuid} />}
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

function usePurchase(commerce:Commerce, add:Add, refresh:ReturnType<typeof useStorefrontData>['reload'], pickerOpen:boolean) {
  const [choice, setChoice] = useState<Portion>()
  const [pendingId, setPendingId] = useState<StorefrontProduct['id']>()
  const pending = pendingId !== undefined
  const [failure, setFailure] = useState('')
  const lock = useRef(false)
  const resume = useRef<Portion | undefined>(undefined)
  const pickerWasOpen = useRef(false)
  useEffect(()=>{
    if(pickerWasOpen.current && !pickerOpen && resume.current){
      const saved = resume.current
      resume.current=undefined
      const frame = requestAnimationFrame(()=>setChoice(saved))
      return ()=>cancelAnimationFrame(frame)
    }
    pickerWasOpen.current=pickerOpen
  },[pickerOpen])
  const latest = useRef(commerce)
  useLayoutEffect(() => { latest.current = commerce })
  function open(option:Portion) {
    setFailure('')
    setChoice(option)
  }
  async function submit(product:StorefrontProduct, grams:number, cut:string, qty:number) {
    if(lock.current) return false
    lock.current=true
    setPendingId(product.id)
    setFailure('')
    try {
      const existing = () => latest.current.lines
        .filter(l => l.product.id === product.id && l.grams === grams)
        .reduce((n,l) => n + l.qty, 0)
      const quantity = existing() + qty
      const response = await fetch('/api/storefront/quote', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: AbortSignal.timeout(15000),
        body: JSON.stringify({ productId: product.uuid, grams, cut, quantity,
          date: commerce.date || undefined, zoneId: commerce.zone?.id, localityId: commerce.localityId }),
      })
      const quote = await response.json()
      if (!response.ok) {
        if (quote.code === 'limited') setFailure('Only limited stock is available. Please reduce the quantity.')
        else if (quote.code === 'unavailable') setFailure('This product is currently unavailable.')
        else if (quote.code === 'delivery') {
          setFailure('Delivery changed. Review the new window and try again.')
          void refresh(true)
        } else setFailure('Unable to verify this item right now. Please try again.')
        return false
      }
      if (!Number.isSafeInteger(quote.unitPaise) || quote.unitPaise <= 0) throw new Error()
      const unit = lineTotal({id:'',product,grams,cut,qty:1})
      if (quote.unitPaise !== Math.round(unit * 100) ||
          quote.variantId !== product.variants.find(v => v.active && v.grams === grams)?.id) {
        const fresh = (await refresh(true))?.products.find(p => p.uuid === product.uuid)
        const option = fresh && portions(fresh).find(o => o.grams === grams && o.cut === cut)
        if (option && choice) setChoice({...option, qty})
        setFailure('The price has been updated. Please review your selection.')
        return false
      }
      const current = latest.current
      if (!current.canAdd || current.date !== commerce.date || current.zone?.id !== commerce.zone?.id ||
          current.localityId !== commerce.localityId || existing() + qty !== quantity) {
        setFailure('Your cart or delivery changed. Review your selection and try again.')
        return false
      }
      add(product,grams,cut,qty)
      const card = Array.from(document.querySelectorAll<HTMLElement>('[data-product-card]'))
        .find(el => el.dataset.productCard === product.id && el.getBoundingClientRect().bottom > 0 && el.getBoundingClientRect().top < window.innerHeight)
      if (card) requestAnimationFrame(() => requestAnimationFrame(() => flyProduct(card)))
      setChoice(undefined)
      return true
    } catch (error) {
      setFailure(error instanceof TypeError || (error instanceof DOMException && error.name === 'TimeoutError')
        ? 'Unable to connect. Please try again.'
        : 'Unable to verify this item right now. Please try again.')
      return false
    } finally {
      lock.current=false
      setPendingId(undefined)
    }
  }

  const sheet = choice && <Overlay sheet title="Choose options" onClose={()=>{if(!lock.current){setChoice(undefined);setFailure('')}}}>
        <ProductDetail product={choice.product} commerce={commerce} onArea={(grams,cut,qty)=>{resume.current={...choice,grams,cut,qty};setChoice(undefined);commerce.selectLocation()}}
          clearFailure={() => setFailure('')} add={submit} initial={choice} pending={pending} failure={failure}/>
      </Overlay>
  return {clearFailure: () => setFailure(''),open,submit,pending,pendingId,failure,choice,sheet}
}

const navigationIcons: Record<string, typeof Fish> = {
  '/shop?offers=1': Tags, '/account/support': LifeBuoy, '/#faq': LifeBuoy,
  '/': House, '/shop': Fish, '/#categories': LayoutGrid, '/#how': CircleHelp,
  '/#about': Info, '/account': UserRound, '/orders': PackageCheck,
  '/account/addresses': MapPin, '/account/wishlist': Heart, '/login': LogIn, '/register': UserPlus,
}

function Landing({
  tomorrow,
  refresh, pickerOpen,
  products,
  categories,

  content,

  loading,
  error,
  reload,
  add,

  commerce,
  onSupport,



}: {
  products: StorefrontProduct[]

  tomorrow:boolean
  pickerOpen:boolean
  refresh: ReturnType<typeof useStorefrontData>['reload']
  categories: ReturnType<typeof useStorefrontData>['data']['categories']

  content: WebsiteContentConfig

  loading: boolean
  error: string
  reload: () => void
  add: Add

  commerce: Commerce
  onSupport: (trigger: HTMLButtonElement) => void



}) {
  const { t, language } = useLanguage()
  const params = useSearchParams()
  const query = params.get('q') || ''
  const category = params.get('category') || ''
  const under = params.has('under200')
  const best = params.has('bestsellers')
  const [filters, setFilters] = useState(false)
  const {open,submit,pending,pendingId,failure,choice,sheet} = usePurchase(commerce,add,refresh,pickerOpen)
  function update(values: Record<string,string>) {
    const next = new URLSearchParams(params.toString())
    for (const [key,value] of Object.entries(values)) {
      if (value) next.set(key,value)
      else next.delete(key)
    }
    next.delete('all')
    window.history.replaceState(null,'',next.size ? '/?'+next : '/')
  }
  const clear = () => update({category:'',under200:'',bestsellers:'',q:''})
  const inventory = products.map(product => ({product, options: portions(product)})).filter(row => row.options.length)
  const belongs = (p:StorefrontProduct, slug:string) => categories.some(c => c.slug===slug &&
    (p.categorySlug===slug || p.categoryId===c.id || p.extraCategoryIds.includes(c.id)))
  const useful = categories.filter(c => inventory.some(({product}) => belongs(product,c.slug)))
  const cheap = inventory.some(row => row.options.some(o => o.price < 200))
  const hasBestsellers = inventory.some(({product}) => product.bestSeller)
  const matches = inventory.filter(({product}) => matchesFish(product,query) && (!category || belongs(product,category)) && (!best || product.bestSeller))
    .flatMap(({options}) => options.filter(o => !under || o.price < 200).slice(0,1))
  const shown = params.has('all') ? matches : matches.slice(0,6)
  const premium = matches.slice(shown.length).find(o => o.product.premium)
  const active = !!(query || category || under || best)


  const zone = commerce.zone
  const categoryButton = (c:typeof categories[number]) => <button key={c.id} aria-pressed={category===c.slug}
    onClick={()=>{update({category:category===c.slug?'':c.slug});setFilters(false)}}>{localized(language, { en: c.nameEn, hi: c.nameHi, bn: c.nameBn })}</button>
  return (<>
    <div className="wrap fish-counter">
      {!query && <>
        <HeroBanner tomorrow={tomorrow} />
      </>}
      <h2 className="category-heading">{t('Shop by Category')}</h2>
      <nav id="categories" className="counter-categories" aria-label="Fish categories">
        <button data-category="all" aria-pressed={!category} onClick={()=>update({category:''})}>
          <span className="counter-category-image"><FishImage id="all" src={inventory[0]?.product.imagePath || '/fish/market-basket.webp'} alt="" /></span>
          <span>{t('All Fish')}</span>
        </button>
        {loading ? <CategorySkeleton /> : useful.map(c => {
          const photo = inventory.find(({product}) => belongs(product,c.slug))?.product
          const isPrawnCategory = /prawn|shrimp|chingri/i.test(c.slug + ' ' + c.nameEn)
          return <button key={c.id} data-category={c.slug} aria-pressed={category===c.slug} onClick={()=>update({category:c.slug})}>
            <span className="counter-category-image"><FishImage id={isPrawnCategory ? 'prawns' : c.slug} src={c.imagePath || (isPrawnCategory ? '/fish/prawns.webp' : photo?.imagePath)} alt="" eager /></span>
            <span>{localized(language, { en: c.nameEn, bn: c.nameBn, hi: c.nameHi })}</span>
          </button>
        })}
      </nav>
      <div className="counter-filters" aria-label="Quick filters">
        <button aria-pressed={!category&&!under&&!best} onClick={clear}>{t('All Fish')}</button>
        {cheap && <button aria-pressed={under} onClick={()=>update({under200:under?'':'1'})}>Under ₹200</button>}
        {hasBestsellers && <button aria-pressed={best} onClick={()=>update({bestsellers:best?'':'1'})}><Sparkles size={16}/>{t('Bestsellers')}</button>}
        <button onClick={()=>setFilters(true)}><SlidersHorizontal size={17}/>{t('Filters')}</button>
      </div>
      {active && <div className="counter-status"><span role="status">{matches.length} {matches.length===1?'result':'results'} {useful.find(c=>c.slug===category)?.nameEn}</span><button onClick={clear}>{<LocalizedText>{"Clear"}</LocalizedText>}</button></div>}
      {filters && <Overlay sheet title="Filters" onClose={()=>setFilters(false)}>
        <div className="counter-filters">{useful.map(categoryButton)}
          {cheap && <button aria-pressed={under} onClick={()=>update({under200:under?'':'1'})}>Under ₹200</button>}
          <button onClick={()=>{clear();setFilters(false)}}>{<LocalizedText>{"Clear"}</LocalizedText>}</button>
          <button onClick={()=>setFilters(false)}>Show {matches.length} results</button>
        </div>
      </Overlay>}
      {failure && !choice && <p role="alert">{failure}</p>}
      <section id="catch" aria-label="Fresh fish">
        <div className="product-grid">
          {loading ? <ProductSkeleton /> : shown.map((o,i)=>{
            const p=o.product
            return <ProductCard key={p.id} index={i} product={p} commerce={commerce} add={submit} option={o}
              pending={pendingId === p.id} quick={() => open(o)}
              onOptions={() => open(o)} onChoose={() => open(o)} />
          })}
        </div>
        {!loading && (error ? <button onClick={reload}>Unable to load fish. Retry</button> : !matches.length ?
          <p role="status">{active?'No matching fish. Try another name or clear filters.':'No portions available right now.'}</p> : null)}
        {matches.length>shown.length && <Link className="counter-all" to="/shop" scroll={false}
          onNavigate={() => { openShopAtTop = true }}>View all fish →</Link>}
      </section>
      {premium && <Link className="again" to={'/product/'+premium.product.slug}><FishImage id={premium.product.slug} src={premium.product.imagePath} alt=""/>Premium · {premium.product.name} →</Link>}
      {sheet}
    </div>
      <HowItWorksSection />
      <FAQAccordion onSupport={onSupport} faqs={[
          {question:'How much is delivery?', answer: zone ? 'Standard delivery is '+money(zone.deliveryFeePaise/100)+(zone.freeDeliveryAbovePaise!=null?' and is free from '+money(zone.freeDeliveryAbovePaise/100):'')+'.' : 'Check your delivery area to see the fee and any free delivery threshold.'},
          {question:'Can I choose the cut?', answer:'Open a fish to see its available cuts. The portion total includes any preparation charge.'},
          {question:'What will my fish weigh after cleaning?', answer:'Check the weight label when choosing a portion. Pre-cleaning weight includes parts removed during cleaning. Cleaned weight is the final weight.'},
          ...content.faqs.filter(item=>!/cut|weight|fee|charge|cost/i.test(item.question))
        ]} />
    </>
  )
}

const sorting = [
  ['featured', 'Recommended'],
  ['low', 'Price: Low to High'],
  ['high', 'Price: High to Low'],
  ['popular', 'Most Popular'],
  ['new', 'New Arrivals'],
  ['discount', 'Highest Discount'],
  ['alpha', 'Name: A to Z'],
]

const filterKeys = ['category','under','min','max','weight','cut','availability','offers','premium','boneless','saved']
// Set only for an explicit forward navigation. History traversal keeps its
// browser-managed scroll position.
let openShopAtTop = false
function Shop({
  products,
  categories,
  loading,
  error,
  reload,
  owner, refresh, pickerOpen, onCart,
  add,
  commerce,
}: {
  products: StorefrontProduct[]
  categories: ReturnType<typeof useStorefrontData>['data']['categories']
  loading: boolean
  error: string
  reload: () => void
  onCart: () => void
  owner: string
  refresh: ReturnType<typeof useStorefrontData>['reload']
  pickerOpen: boolean
  add: Add
  commerce: Commerce
}) {
  const { t, language } = useLanguage()
  const params = useSearchParams()
  const router = useRouter()
  const searching = params.has('search')
  const [panel, setPanel] = useState<'filter'|'sort'>()
  const [draft,setDraft] = useState(new URLSearchParams())
  const [text,setText] = useState(params.get('q') ?? '')
  useLayoutEffect(() => {
    const legacyCategoryHash = window.location.hash === '#categories'
    if (!openShopAtTop && !legacyCategoryHash) return
    openShopAtTop = false
    window.scrollTo({ top: 0, behavior: 'instant' })
  }, [])
  useEffect(() => {
    let frame = 0
    const normalizeCategoryHash = () => {
      if (window.location.hash !== '#categories') return
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(() => {
        if (window.location.hash !== '#categories') return
        window.history.replaceState(null, '', '/shop' + window.location.search)
        window.scrollTo({ top: 0, behavior: 'instant' })
      })
    }
    normalizeCategoryHash()
    window.addEventListener('hashchange', normalizeCategoryHash)
    return () => {
      cancelAnimationFrame(frame)
      window.removeEventListener('hashchange', normalizeCategoryHash)
    }
  }, [])
  function visitProduct(){
    remember(query)
  }
  const [history,setHistory] = useState<string[]>([])
  const rail = useRef<HTMLDivElement>(null)
  const query = params.get('q') || ''
  const category = params.get('category') || ''
  const sort = params.get('sort') || 'featured'
  const {open,submit,pending,pendingId,failure,choice,sheet} = usePurchase(commerce,add,refresh,pickerOpen)
  const inventory = products.map(p=>({p,options:portions(p)}))
  const available = inventory.filter(row=>row.options.length)
  const discounted = (p:StorefrontProduct)=>p.effectivePricePaise>0 && p.sellingPricePaise>p.effectivePricePaise
  const belongs = (p:StorefrontProduct, c:typeof categories[number]) => p.categoryId===c.id || p.extraCategoryIds.includes(c.id) || p.categorySlug===c.slug
  const groups = categories.filter(c=>products.some(p=>belongs(p,c)))
  const selected = groups.find(c=>[c.slug,c.nameEn].some(n=>n.toLowerCase()===category.toLowerCase()))
  const options = available.flatMap(row=>row.options)
  const weights = [...new Set(options.map(o=>o.grams))].sort((a,b)=>a-b)
  const cuts = [...new Set(options.map(o=>o.cut))]
  const deals = available.some(({p})=>discounted(p))
  const budgets = [200,300,500].filter(limit=>options.some(o=>o.price<limit))
  const supported = [
    ['offers','Offers',deals],['boneless','Boneless',products.some(p=>p.bonelessAllowed)],
    ['premium','Premium',products.some(p=>p.premium)],['saved','Saved fish',commerce.wishlistEnabled]
  ] as const
  const sorts = sorting.filter(([key])=>key==='popular'?products.some(p=>p.bestSeller):key==='new'?products.some(p=>p.newArrival):key==='discount'?deals:true)
  const historyKey = 'rojfresh:searches:'+owner
  function remember(value:string) {
    const term=value.trim().slice(0,80)
    if (!term) return
    saveHistory([term,...history.filter(q=>q.toLowerCase()!==term.toLowerCase())].slice(0,6))
  }
  function saveHistory(items:string[]) {
    setHistory(items)
    try {localStorage.setItem(historyKey,JSON.stringify(items))} catch {}
  }
  useEffect(()=>{
    const frame=requestAnimationFrame(()=>{
      try {
        const saved=JSON.parse(localStorage.getItem(historyKey)||'[]')
        setHistory(Array.isArray(saved)?saved.filter(x=>typeof x==='string').slice(0,6):[])
      } catch {setHistory([])}
    })
    return ()=>cancelAnimationFrame(frame)
  },[historyKey])

  useEffect(()=>{
    const active=rail.current?.querySelector<HTMLElement>('[aria-pressed=true]')
    if(active && rail.current) rail.current.scrollLeft=active.offsetLeft-(rail.current.clientWidth-active.offsetWidth)/2
  },[category,groups.length])
  function apply(next:URLSearchParams) {
    window.history.replaceState(window.history.state?.fishSearch ? {fishSearch:true} : null,'', '/shop'+(next.size?'?'+next:''))
  }
  function update(key:string,value:string) {
    const next=new URLSearchParams(params)
    if(value) next.set(key,value)
    else next.delete(key)
    apply(next)
  }
  useEffect(()=>{
    if(!searching || query===text.trim())return
    const timer=setTimeout(()=>{
      const next=new URLSearchParams(window.location.search)
      if(!next.has('search'))return
      if(text.trim())next.set('q',text.trim())
      else next.delete('q')
      apply(next)
      window.scrollTo({top:0,behavior:'instant'})
    },250)
    return ()=>clearTimeout(timer)
  },[searching,text,query])
  function reset(){
    const next=new URLSearchParams(params)
    for(const key of filterKeys) next.delete(key)
    return next
  }
  function results(filters:URLSearchParams) {
    const slug=filters.get('category')?.toLowerCase()
    const c=groups.find(c=>c.slug.toLowerCase()===slug||c.nameEn.toLowerCase()===slug)
    const list=inventory.flatMap(({p,options})=>{
      if(slug && slug!=='all fish' && !(c&&belongs(p,c)) && p.category.toLowerCase()!==slug &&
        !(slug==='todays-offers'&&discounted(p)) && !(slug==='premium-fish'&&p.premium) &&
        !(slug==='best-sellers'&&p.bestSeller) && !(slug==='new-arrivals'&&p.newArrival) &&
        !(slug==='boneless-fish'&&p.bonelessAllowed)) return []
      if(!matchesFish(p,filters.get('q')||'') || (filters.has('saved')&&!commerce.saved.includes(p.id)) ||
        (filters.has('offers')&&!discounted(p)) || (filters.has('premium')&&!p.premium) ||
        (filters.has('boneless')&&!p.bonelessAllowed) ||
        (filters.has('availability')&&((filters.get('availability')==='in')!==!!options.length)) ||
        (filters.has('min')&&p.price<Number(filters.get('min'))) ||
        (filters.has('max')&&p.price>Number(filters.get('max'))))return []
      const portion=options.find(o=>(!filters.has('weight')||o.grams===Number(filters.get('weight'))) &&
        (!filters.has('cut')||o.cut===filters.get('cut')) &&
        (!filters.has('under')||o.price<Number(filters.get('under'))))
      if(!portion && ['weight','cut','under'].some(key=>filters.has(key)))return []
      return [{p,portion,options}]
    })
    return list.sort((a,b)=>{
      if(!!a.portion!==!!b.portion)return a.portion?-1:1
      const price=(a.portion?.price??0)-(b.portion?.price??0)
      switch(sort){
        case 'low':return price
        case 'high':return -price
        case 'alpha':return a.p.name.localeCompare(b.p.name)
        case 'popular':return Number(b.p.bestSeller)-Number(a.p.bestSeller)
        case 'new':return Number(b.p.newArrival)-Number(a.p.newArrival)
        case 'discount':return (b.p.sellingPricePaise-b.p.effectivePricePaise)/Math.max(1,b.p.sellingPricePaise)-(a.p.sellingPricePaise-a.p.effectivePricePaise)/Math.max(1,a.p.sellingPricePaise)
        default:return Number(b.p.featured)-Number(a.p.featured)
      }
    })
  }
  const rows=searching && !query && !filterKeys.some(k=>params.has(k))
    ? results(new URLSearchParams(params)).filter(row=>row.portion).slice(0,6)
    : results(new URLSearchParams(params))
  const chips=filterKeys.filter(k=>params.has(k))
  const labels:Record<string,string>={
    category:selected?.nameEn||category,availability:params.get('availability')==='in'?'In stock':'Sold out',
    under:'Under ₹'+params.get('under'),weight:weight(Number(params.get('weight'))),cut:params.get('cut')||'',
    min:'From ₹'+params.get('min')+'/kg',max:'To ₹'+params.get('max')+'/kg',...Object.fromEntries(supported.map(([k,v])=>[k,v]))
  }
  function toggle(key:string,value:string,label:string) {
    const active=draft.get(key)===value
    return <button key={key+value} aria-pressed={active} onClick={()=>{
      const next=new URLSearchParams(draft)
      if(active)next.delete(key)
      else next.set(key,value)
      setDraft(next)
    }}>{t(label)}</button>
  }
  const cartQuantity=commerce.lines.reduce((n,line)=>n+line.qty,0)
  function card({p,portion:o}:typeof rows[number], index:number) {
    if (!o) return <article key={p.id} className="catch-card"><div className="catch-photo"><FishImage id={p.slug} src={p.imagePath} alt=""/></div><div className="catch-info"><Link to={'/product/'+p.slug} onClick={visitProduct}>{p.name}</Link><strong>{<LocalizedText>{"Out of stock"}</LocalizedText>}</strong></div></article>
    return <ProductCard key={p.id} index={index} product={p} commerce={commerce} add={submit} option={o}
      pending={pendingId === p.id} onVisit={visitProduct}
      quick={() => open(o)} onOptions={() => open(o)}
      onChoose={() => open(o)} />
  }
  const suggestions=available.slice(0,6)
  if (loading && !searching) return <CategoryPageSkeleton />
  return <div className="wrap fish-shop" data-search={searching}>
    {searching?<div className="find-head">
      <button aria-label="Back" onClick={()=>{remember(text);if(window.history.state?.fishSearch)router.back();else router.replace('/shop')}}><ArrowLeft/></button>
      <FishSearch loading={loading} value={text} onChange={setText}
        suggestions={text.trim() ? results(new URLSearchParams({ ...Object.fromEntries(params), q: text })).map(row => row.p) : []}
        onSubmit={term => { remember(term); update('q', term) }}
        onBack={() => { if (window.history.state?.fishSearch) router.back(); else router.replace('/shop') }} />
      {cartQuantity>0&&<button className="search-bag" aria-label={'View cart, '+cartQuantity+' items'} onClick={onCart}><ShoppingBag size={21}/><b>{cartQuantity}</b></button>}
    </div> : null}
    {searching&&!text.trim()&&<div className="find-suggest">
      {history.length>0&&<><h2>Recent searches <button onClick={()=>saveHistory([])}>Clear history</button></h2>
        {history.map(term=><span key={term}><button onClick={()=>setText(term)}>{term}</button><button aria-label={'Remove '+term} onClick={()=>saveHistory(history.filter(t=>t!==term))}>×</button></span>)}</>}
      {suggestions.length>0&&<><h2>From our catalogue</h2>{suggestions.map(({p})=><button key={p.id} onClick={()=>setText(p.name)}>{p.name}</button>)}<h2>Recommended fish</h2></>}
    </div>}
    {!searching && loading && <CategorySkeleton />}
    {!searching&&!loading&&<nav aria-label="Fish categories" className="fish-rail" ref={rail}>
      <button aria-pressed={!category||category==='All Fish'} onClick={()=>update('category','')}><span><FishImage id="all" src="/fish/market-basket.webp" alt="" eager /></span>{t('All Fish')}</button>
      {groups.map(c=>{
        const isPrawnCategory = /prawn|shrimp|chingri/i.test(c.slug + ' ' + c.nameEn)
        return <button key={c.id} aria-pressed={selected===c} onClick={()=>update('category',c.slug)}>
          <span><FishImage id={isPrawnCategory ? 'prawns' : c.slug}
            src={c.imagePath|| (isPrawnCategory ? '/fish/prawns.webp' : products.find(p=>belongs(p,c))?.imagePath)} alt="" eager /></span>
          {localized(language, { en: c.nameEn, hi: c.nameHi, bn: c.nameBn })}
        </button>
      })}
    </nav>}
    {(!searching||query)&&<div className="fish-tools">
      <strong aria-live="polite">{rows.length} {rows.length===1?'variety':'varieties'}</strong>
      <button onClick={()=>{setDraft(new URLSearchParams(params));setPanel('filter')}}><svg width="18" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true"><path d="M2 6h4m4 0h8M2 14h8m4 0h4"/><circle cx="8" cy="6" r="2"/><circle cx="12" cy="14" r="2"/></svg>{<LocalizedText>{"Filters"}</LocalizedText>} {chips.length>0&&<b>{chips.length}</b>}</button>
      <button onClick={()=>setPanel('sort')}><ArrowDown size={16}/>{t('Sort')}</button>
    </div>}
    {chips.length>0&&<div className="fish-chips">{chips.map(k=><button key={k} onClick={()=>update(k,'')}>{labels[k]} ×</button>)}<button onClick={()=>apply(reset())}>Clear all</button></div>}
    {!searching&&<div className="fish-chips quick-budgets">{budgets.map(n=><button key={n} aria-pressed={params.get('under')===String(n)} onClick={()=>update('under',params.get('under')===String(n)?'':String(n))}>Under ₹{n}</button>)}</div>}
    {failure&&!choice&&<p role="alert">{failure}</p>}
    {loading?<div className="catch-grid">{<ProductSkeleton />}</div>:error?<button onClick={reload}>Unable to load fish. Retry</button>:
      rows.length?<div className="catch-grid">{rows.map(card)}</div>:<div className="find-empty">
        <h2>Couldn’t find that fish</h2><p>Check your spelling or try another fish name.</p>
        <button onClick={()=>router.replace('/shop')}>Browse all fish</button>
        {suggestions.map(({p})=><Link key={p.id} to={'/product/'+p.slug}>{p.name}</Link>)}
      </div>}
    {panel&&<Overlay sheet title={t(panel==='sort'?'Sort fish':'Filters')} onClose={()=>setPanel(undefined)}>
      {panel==='sort'?<div className="fish-sort">{sorts.map(([id,label])=><button aria-pressed={sort===id} key={id} onClick={()=>{update('sort',id);setPanel(undefined)}}>{t(label)}{sort===id&&' ✓'}</button>)}</div>:
        <div className="fish-filters">
          <h3>Portion price</h3>{budgets.map(n=>toggle('under',String(n),'Under ₹'+n))}
          <div className="range-fields">{['min','max'].map(k=><label key={k}>{k==='min'?'Min':'Max'} ₹/kg<input type="number" min="0" value={draft.get(k)||''} onChange={e=>{
            const next=new URLSearchParams(draft)
            if(e.target.value)next.set(k,e.target.value)
            else next.delete(k)
            setDraft(next)
          }}/></label>)}</div>
          <h3>Fish category</h3>{groups.map(c=>toggle('category',c.slug,c.nameEn))}
          <h3>Available weight</h3>{weights.map(g=>toggle('weight',String(g),weight(g)))}
          <h3>Cut &amp; preparation</h3>{cuts.map(c=>toggle('cut',c,c))}
          <h3>Availability &amp; preferences</h3>{toggle('availability','in','In stock')}
          {available.length<inventory.length&&toggle('availability','out','Sold out')}
          {supported.map(([key,label,show])=>show&&toggle(key,'1',label))}
          <footer><button onClick={()=>setDraft(reset())}>Reset all</button><button onClick={()=>{apply(draft);setPanel(undefined)}}>Show {results(draft).length} products</button></footer>
        </div>}
    </Overlay>}
    {sheet}
  </div>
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
        <h2>{<LocalizedText>{"Your cart is empty"}</LocalizedText>}</h2>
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
        <h2>{<LocalizedText>{"Order Summary"}</LocalizedText>}</h2>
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
            <dt>{<LocalizedText>{"Subtotal"}</LocalizedText>}</dt>
            <dd>{money(amount)}</dd>
          </div>
          <div>
            <dt>{<LocalizedText>{"Delivery"}</LocalizedText>}</dt>
            <dd>{zone ? (fee ? money(fee) : 'Free') : 'Select location'}</dd>
          </div>
          {savings > 0 && (
            <div>
              <dt>{<LocalizedText>{"Free delivery savings"}</LocalizedText>}</dt>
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
        {commerce.date && !minimumRemaining && !commerce.unavailableLines.size ? (
          <Link className="btn primary full" to="/checkout" onClick={close}>
            Proceed to Checkout <ArrowRight size={17} />
          </Link>
        ) : !commerce.date ? (
          <button className="btn primary full" onClick={select}>
            {<LocalizedText>{"Select Delivery Address"}</LocalizedText>}
          </button>
        ) : (
          <Link className="btn secondary full" to="/shop" onClick={close}>
            {<LocalizedText>{"Continue Shopping"}</LocalizedText>}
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
          <Link to="/shop">{<LocalizedText>{"Shop the catch"}</LocalizedText>}</Link>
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
  const { t } = useLanguage()
  const live = useStorefrontData()
  const [lines, setLines] = useStored<Line[]>('cart', [])
  const [selection, setSelection] = useStored<LocationChoice>('delivery-location', null)
  const [saved, setSaved] = useStored<string[]>('wishlist', [])
  const [time, setTime] = useState<Date | null>(null)
  const [drawer, setDrawer] = useState(false)
  const [quick, setQuick] = useState<StorefrontProduct>()
  const [menuPath, setMenuPath] = useState<string | null>(null)
  const [account, setAccount] = useState(false)
  const [authMode, setAuthMode] = useState<'signin' | 'signup'>('signin')
  const [authStep, setAuthStep] = useState<'entry' | 'complete_profile'>('entry')
  const [authNext, setAuthNext] = useState('/')
  const [authError, setAuthError] = useState('')

  const openLoginModal = (
    mode: 'signin' | 'signup' = 'signin',
    next = '/',
    step: 'entry' | 'complete_profile' = 'entry',
    error = ''
  ) => {
    setAuthMode(mode)
    setAuthNext(next)
    setAuthStep(step)
    setAuthError(error)
    setAccount(true)
  }
  const [locationPicker, setLocationPicker] = useState(false)
  const [showLocationSuccess, setShowLocationSuccess] = useState(false)
  const supportAction = useRef<((trigger: HTMLButtonElement) => void) | null>(null)
  const openSupport = (trigger: HTMLButtonElement) => supportAction.current?.(trigger)
  const aboutAction = useRef<((trigger: HTMLButtonElement) => void) | null>(null)
  const openAbout = (trigger: HTMLButtonElement) => aboutAction.current?.(trigger)
  const [mega, setMega] = useState(false)
  const [toast, setToast] = useState<{ message: string; id: number }>()

  // Customer Supabase Auth state
  const hydrated = useSyncExternalStore(subscribeToHydration, getClientHydration, getServerHydration)
  const [sessionUser, setCustomerUser] = useState<{ id: string; email: string } | null>(null)
  const customerUser = hydrated ? sessionUser : null
  const [customerProfile, setCustomerProfile] = useState({ fullName: '', mobile: '' })
  const [customerAccountData, setCustomerAccountData] = useState<CustomerAccountData | null>(null)

  const [customerOrders, setCustomerOrders] = useState<CustomerAccountOrder[]>([])
  const [ordersLoading, setOrdersLoading] = useState(false)
  const [ordersError, setOrdersError] = useState('')
  const [customerNotifications, setCustomerNotifications] = useState<
    Array<{ id: string; payload?: { title?: string; message?: string }; read_at?: string | null; created_at: string }>
  >([])
  const [accountMenuPath, setAccountMenuPath] = useState<string | null>(null)
  const [accountSheet, setAccountSheet] = useState(false)
  const accountTrigger = useRef<HTMLButtonElement>(null)
  const accountPanel = useRef<HTMLElement>(null)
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
  const [sessionReady, setAuthReady] = useState(false)
  const authReady = hydrated && sessionReady
  const [syncAttempt, retrySync] = useState(0)
  const [syncFailure, setSyncFailure] = useState<string | null>(null)
  const syncOwner = customerUser?.id
  useEffect(() => {
    if (!syncOwner) return
    const controller = new AbortController()
    const { signal } = controller
    const key = 'rojfresh:cart-sync:' + syncOwner
    const synchronize = async () => {
      signal.throwIfAborted()
      const saved = JSON.parse(localStorage.getItem(key) ?? 'null')
      const current = linesRef.current.map(l => ({
        productId: (l.product as StorefrontProduct).uuid || l.product.id,
        grams: l.grams, preparationLabel: l.cut, quantity: l.qty,
      }))
      const pending = prepareMerge(saved, current)
      if (!pending) return
      const snapshot = saved && !saved.confirmed ? saved.snapshot : current
      localStorage.setItem(key, JSON.stringify({ ...pending, snapshot }))
      setSyncFailure(null)
      await retryMerge(async () => {
        const session = (await supabaseBrowser()?.auth.getSession())?.data.session
        if (session?.user.id !== syncOwner) throw Error('Session changed')
        return timedFetch('/api/customer/cart', {
          method: 'POST', signal,
          headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + session.access_token },
          body: JSON.stringify({ mode: 'merge', requestId: pending.requestId, items: pending.items }),
        })
      }, pending.requestId, signal)
      signal.throwIfAborted()
      localStorage.setItem(key, JSON.stringify({ confirmed: true, requestId: pending.requestId, items: snapshot }))
      setToast(previous => ({ message: 'Guest cart synced to your account.', id: (previous?.id ?? 0) + 1 }))
    }
    const task = navigator.locks ? navigator.locks.request(key, { signal }, synchronize) : synchronize()
    void task.catch(() => { if (!signal.aborted) setSyncFailure(syncOwner) })
    return () => controller.abort()
  }, [syncOwner, syncAttempt])
  const accountMenuOpen = authReady && !!customerUser && accountMenuPath === pathname
  const searchParams = useSearchParams()

  useEffect(() => {
    const authParam = searchParams.get('auth')
    if (!authParam) return
    if (authParam === 'login' || authParam === 'register' || authParam === 'complete') {
      const next = searchParams.get('next') || pathname || '/'
      const err = searchParams.get('error') || ''
      const timer = setTimeout(() => openLoginModal(
        authParam === 'register' ? 'signup' : 'signin',
        next,
        authParam === 'complete' ? 'complete_profile' : 'entry',
        err
      ), 0)
      return () => clearTimeout(timer)
    }
  }, [searchParams, pathname])
  const isAccount = pathname === '/account' || pathname.startsWith('/account/')
  const section = accountSection(pathname, searchParams.get('tab'))
  const fromMenu = useRef(false)
  const menuScroll = useRef<number | null>(null)
  useLayoutEffect(() => {
    if (!isAccount || !authReady) return
    const menu = section === 'overview'
    const y = menu ? menuScroll.current ?? 0 : 0
    window.scrollTo({top: y, behavior: 'instant'})
    if (!menu) return
    fromMenu.current = true
    const remember = () => { menuScroll.current = window.scrollY }
    window.addEventListener('scroll', remember, { passive: true })
    return () => window.removeEventListener('scroll', remember)
  }, [isAccount, section, authReady])
  const headerVisibility = { ...getHeaderVisibility(pathname, searchParams.get('complete') === '1') }
  if (isAccount) headerVisibility.title = accountTitles[section]
  const menu = menuPath === pathname
  if (menuPath && !menu) setMenuPath(null)
  const home = pathname === '/'
  const shop = pathname === '/shop'
  const search = shop && searchParams.has('search')
  function openSearch() {
    if (shop) {
      const next=new URLSearchParams(searchParams)
      next.set('search','1')
      window.history.pushState({fishSearch:true},'', '/shop?'+next)
      window.scrollTo({top:0,behavior:'instant'})
      return
    }
    if (!home) return router.push('/shop?search=1')
    window.scrollTo({top:0,behavior:'instant'})
    document.getElementById('fish-query')?.focus({preventScroll:true})
  }
  const headerRef = useRef<HTMLElement>(null)
  const desktopHeaderSlot = useRef<HTMLDivElement>(null)
  const menuTrigger = useRef<HTMLElement | null>(null)
  function openMenu(event: React.MouseEvent<HTMLButtonElement>) {
    menuTrigger.current = event.currentTarget
    setMenuPath(pathname)
  }
  useEffect(() => {
    const desktop = window.matchMedia('(min-width: 768px)')
    function closeNavigation() {
      setMenuPath(null)
      setMega(false)
      setAccountMenuPath(null)
    }
    desktop.addEventListener('change', closeNavigation)
    window.addEventListener('popstate', closeNavigation)
    return () => {
      desktop.removeEventListener('change', closeNavigation)
      window.removeEventListener('popstate', closeNavigation)
    }
  }, [])
  useEffect(() => {
    if (!mega && !accountMenuOpen) return
    function dismiss(event: Event) {
      const target = event.target as Element
      if (!accountSheet && !target.closest('.market-account')) setAccountMenuPath(null)
      if (!target.closest('.market-categories')) setMega(false)
    }
    function escape(event: KeyboardEvent) {
      if (event.key !== 'Escape' || accountSheet) return
      headerRef.current?.querySelector<HTMLButtonElement>(mega ? '.market-categories > button' : '.market-account > button')?.focus()
      setMega(false)
      setAccountMenuPath(null)
    }
    document.addEventListener('pointerdown', dismiss)
    document.addEventListener('focusin', dismiss)
    document.addEventListener('keydown', escape)
    return () => {
      document.removeEventListener('pointerdown', dismiss)
      document.removeEventListener('focusin', dismiss)
      document.removeEventListener('keydown', escape)
    }
  }, [mega, accountMenuOpen, accountSheet])
  useLayoutEffect(() => {
    if (accountMenuOpen && !accountSheet) {
      accountPanel.current?.querySelector<HTMLElement>('button, a[href]')?.focus({ preventScroll: true })
    }
  }, [accountMenuOpen, accountSheet])
  const mainRef = useRef<HTMLElement>(null)
  const router = useRouter()

  const loadCustomerSessionData = useCallback(async () => {
    try {
      const supabase = supabaseBrowser()
      if (!supabase) return
      const {
        data: { session },
      } = await supabase.auth.getSession()
      if (!session?.user) {
        setCustomerUser(null)
        setAccountMenuPath(null)
        setCustomerAccountData(null)
        setCustomerOrders([])
        setCustomerNotifications([])
        mergedForUserRef.current = null
        setAuthReady(true)
        return
      }
      setCustomerUser({ id: session.user.id, email: session.user.email ?? '' })
      setOrdersLoading(true)
      const [acctRes, ordersRes] = await Promise.all([
        timedFetch('/api/customer/account', {
          headers: { Authorization: `Bearer ${session.access_token}` },
          cache: 'no-store',
        }),
        timedFetch('/api/orders', {
          headers: { Authorization: `Bearer ${session.access_token}` },
          cache: 'no-store',
        }),
      ])
      if (acctRes.status === 423) {
        setCustomerUser(null); setCustomerAccountData(null); setCustomerOrders([]); setCustomerNotifications([])
        window.location.replace('/account/recover')
        return
      }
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

      // Merge guest wishlist once per authenticated session
      if (mergedForUserRef.current !== session.user.id) {
        mergedForUserRef.current = session.user.id
        if (savedRef.current.length > 0) {
          const wishRes = await timedFetch('/api/customer/wishlist', {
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
    const slot = desktopHeaderSlot.current
    const header = headerRef.current
    if (!slot || !header || pathname === '/checkout' || pathname.startsWith('/checkout/')) return
    const desktop = window.matchMedia('(min-width: 1024px)')
    slot.setAttribute('data-interactive', '')
    const update = () => {
      slot.toggleAttribute('data-compact', desktop.matches && window.scrollY > 64)
    }
    const measure = () => {
      const compact = slot.hasAttribute('data-compact')
      slot.removeAttribute('data-compact')
      slot.style.setProperty('--desktop-header-height', `${header.offsetHeight}px`)
      if (compact) slot.setAttribute('data-compact', '')
      update()
    }
    measure()
    const observer = new ResizeObserver(() => {
      if (!slot.hasAttribute('data-compact')) {
        slot.style.setProperty('--desktop-header-height', `${header.offsetHeight}px`)
      }
    })
    observer.observe(header)
    window.addEventListener('scroll', update, { passive: true })
    window.addEventListener('resize', measure)
    return () => {
      observer.disconnect()
      window.removeEventListener('scroll', update)
      window.removeEventListener('resize', measure)
      slot.removeAttribute('data-compact')
      slot.removeAttribute('data-interactive')
      slot.style.removeProperty('--desktop-header-height')
    }
  }, [pathname])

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
    if (!toast) return
    const timer = setTimeout(() => setToast(undefined), 2700)
    return () => clearTimeout(timer)
  }, [toast])

  useEffect(() => {
    const hash = window.location.hash
    if (!hash || (pathname === '/shop' && hash === '#categories')) return
    const frame = requestAnimationFrame(() => document.getElementById(hash.slice(1))?.scrollIntoView())
    return () => cancelAnimationFrame(frame)
  }, [pathname, searchParams])

  const notify = (message: string) => setToast(previous => ({ message, id: (previous?.id ?? 0) + 1 }))
  const deliveryCtx: LiveDeliveryContext = live.data.delivery
  const resolved = resolveLiveDestination(deliveryCtx, selection)
  const scheduleState = time ? computeLiveSchedule(deliveryCtx, time, resolved) : null
  const nextDate = scheduleState?.dates[0] ?? ''

  useEffect(() => {
    if (!showLocationSuccess) return
    const timer = setTimeout(() => setShowLocationSuccess(false), 2700)
    return () => clearTimeout(timer)
  }, [showLocationSuccess])

  const selectLocation = () => {
    setDrawer(false)
    setQuick(undefined)
    setLocationPicker(true)
  }
  const dismissLocation = () => {
    setLocationPicker(false)
  }

  const allProducts = live.products
  // Keep cart line prices synced with live database products
  const cartLines = lines.map(line => ({
    ...line,
    product: allProducts.find(p => p.id === line.product.id || p.uuid === (line.product as StorefrontProduct).uuid) ?? line.product,
  }))
  const count = lines.reduce((sum, line) => sum + line.qty, 0)
  const cartSubtotal = cartLines.reduce((sum, line) => sum + lineTotal(line), 0)
  const unavailableLines = new Set(lines.filter(line => {
    const product = allProducts.find(p => p.id === line.product.id)
    const variant = product?.variants.find(v => v.active && v.grams === line.grams)
    const reserved = lines.filter(l => l.product.id === line.product.id && l.grams === line.grams)
      .reduce((sum, l) => sum + l.qty * l.grams, 0)
    return !product || !productCuts(product).includes(line.cut) || !variant ||
      (nextDate && variant.availableFrom && variant.availableFrom > nextDate) || variant.availableQuantityGrams < reserved
  }).map(line => line.id))

  const add: Add = (product, grams, cut, qty) => {
    if ((resolved && !nextDate) || !product.inStock) return
    const id =
      lines.find(line => line.product.id === product.id && line.grams === grams && line.cut === cut)?.id ??
      [product.id, product.price, grams, cut].join('|')
    setLines(previous =>
      previous.some(line => line.id === id)
        ? previous.map(line => (line.id === id ? { ...line, product, qty: Math.min(99, line.qty + qty) } : line))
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
        if (!token) throw new Error()
        const response = await timedFetch('/api/customer/wishlist', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
          body: JSON.stringify({ action: 'toggle', productId: id }),
        })
        if (!response.ok) throw new Error()
      })().catch(() => notify('Wishlist saved on this device. Account sync failed.'))
    }
  }

  const handleReorder = (order: CustomerAccountOrder) => {
    let addedCount = 0
    for (const item of order.items) {
      const prod = allProducts.find(
        p => p.uuid === item.productId || p.id === item.product?.id || p.slug === item.product?.slug
      )
      if (!prod || !prod.inStock) continue
      const grams = item.grossGrams
      const cut = item.preparation?.label
      const qty = item.quantity
      if (!grams || !cut || !qty || qty < 1 || qty > 99 || !Number.isInteger(qty) ||
          !productWeights(prod).includes(grams) || !productCuts(prod).includes(cut) || prod.effectivePricePaise <= 0) continue
      const id = [prod.id, prod.price, grams, cut].join('|')
      setLines(prev =>
        prev.some(l => l.id === id)
          ? prev.map(l => (l.id === id ? { ...l, qty: Math.min(99, l.qty + qty) } : l))
          : [...prev, { id, product: prod, grams, cut, qty }]
      )
      addedCount += 1
    }
    if (addedCount > 0) {
      notify(`${addedCount} of ${order.items.length} lines matched. Review current prices and quantities.`)
      setDrawer(true)
    } else {
      notify('No matching portions available. Choose fresh options in Shop.')
    }
  }

  const handleCustomerLogout = async () => {
    await supabaseBrowser()?.auth.signOut()
    setCustomerUser(null)
    setCustomerAccountData(null)
    setAccountMenuPath(null)
    setAccount(false)
    notify('Signed out safely')
  }

  const commerce: Commerce = {
    unavailableLines,
    date: nextDate,
    window: scheduleState?.window ?? '',
    canAdd: !resolved || !!nextDate,
    reason: scheduleState?.reason ?? 'Checking delivery schedule…',
    selectLocation,
    localityId: resolved?.locality?.id,
    zone: resolved?.zone,
    saved,
    save: toggleSavedWishlist,
    lines: cartLines,
    change,
    wishlistEnabled: live.data.featureFlags.wishlistEnabled,
  }

  const purchase = usePurchase(commerce, add, live.reload, locationPicker)
  const firstName = customerProfile.fullName?.trim().split(/\s+/)[0] || customerUser?.email?.split('@')[0] || 'Customer'
  const categories = live.data.categories.filter(c => allProducts.some(p => belongsTo(p, c)))
  const offers = allProducts.some(p => p.effectivePricePaise > 0 && p.effectivePricePaise < p.sellingPricePaise && portions(p).length)
  const categoryLinks = Array.from(new Map(categories.map(c => [c.slug, c])).values()).map(c => <Link key={c.slug} to={'/shop?category=' + encodeURIComponent(c.slug)}>
    <Fish size={17} aria-hidden="true"/><span>{c.nameEn}</span>
  </Link>)
  const zone = commerce.zone
  const deliveryFee = zone && (cartSubtotal ? computeLiveCharge(cartSubtotal, zone).fee : zone.deliveryFeePaise / 100)
  const deliveryGap = zone?.freeDeliveryAbovePaise == null ? 0 : zone.freeDeliveryAbovePaise / 100 - cartSubtotal
  const unreadNotifCount = customerNotifications.filter(n => !n.read_at).length

  const deliveryBanner = selection && live.error ? <div className="delivery-banner" role="status">
    <span>{t('Unable to check delivery availability.')}</span>
    <button className="text-link" onClick={() => void live.reload()}>{t('Retry')}</button>
  </div> : selection && live.loading ? <div className="delivery-banner" role="status">
    {t('Checking delivery availability...')}
  </div> : !live.error && time && selection && (
    !resolved ? <DeliveryStatusBar onSelectLocation={selectLocation} /> :
      !nextDate ? <div className="delivery-banner" role="status">
        <span>{scheduleState?.reason}</span>
        <button className="text-link" onClick={selectLocation}>{<LocalizedText>{"Change Location"}</LocalizedText>}</button>
      </div> : showLocationSuccess ? <DeliveryStatusBar available onSelectLocation={selectLocation} /> : null
  )

  const maintenance = live.data.featureFlags.maintenanceMode
  const content = live.data.websiteContent
  const isCheckout = pathname === '/checkout' || pathname.startsWith('/checkout/')

  return (
    <>
      <a href="#main" className="skip">
        Skip to content
      </a>
      {syncFailure && syncFailure === syncOwner && <div role="alert" className="delivery-banner">
        Cart sync failed. Your cart is still on this device.
        <button className="text-link" onClick={() => retrySync(n => n + 1)}>Retry sync</button>
      </div>}
      {headerVisibility.variant !== 'full' && (
        <MobileRouteHeader onBack={isAccount && section !== 'overview' ? () => {
          if (fromMenu.current) router.back()
          else router.replace('/account', { scroll: false })
        } : undefined} onSupport={pathname === '/orders' ? openSupport : undefined} config={headerVisibility} checkout={isCheckout} count={count} onCart={() => setDrawer(true)} />
      )}
      {headerVisibility.variant === 'full' && !search && (
        <ShoppingScrollBar key={pathname} headerRef={headerRef} count={count}
          onMenu={openMenu} onSearch={openSearch} onCart={() => setDrawer(true)} />
      )}
      <div ref={desktopHeaderSlot} className="desktop-header-slot">
      {isCheckout ? (
        <header ref={headerRef} className="site-head checkout-head" data-mobile-variant={headerVisibility.variant}>
          <div className="wrap checkout-head-inner">
            <Link to="/cart" className="checkout-back-link" aria-label="Back to cart">
              <ArrowLeft size={20} aria-hidden="true" />
              <span className="checkout-back-text">{<LocalizedText>{"Cart"}</LocalizedText>}</span>
            </Link>
            <Brand />
            <div className="checkout-secure-badge" aria-label="Secure Checkout">
              <ShieldCheck size={16} aria-hidden="true" />
              <span>Secure Checkout</span>
            </div>
          </div>
        </header>
      ) : (
      <header ref={headerRef} className="site-head store-header" data-mobile-variant={headerVisibility.variant}>
        <div className="market-row">
          <button className="menu-toggle" aria-label="Open navigation" aria-expanded={menu} onClick={openMenu}><Menu/></button>
          <Brand />
          {(home || shop) && !search && <button className="compact-location" onClick={selectLocation}
            aria-label={'Change delivery location' + (resolved?.area ? ', ' + resolved.area : '')}>
            <MapPin size={19} aria-hidden="true" /><span>{resolved?.area || selection?.pin || t('Select location')}</span>
            <ChevronDown size={14} aria-hidden="true" />
          </button>}
          {!search && <HeaderSearch key={pathname} products={allProducts} categories={categories}
            loading={live.loading} owner={customerUser?.id || 'guest'} />}
          <LanguageSelector />
          {commerce.wishlistEnabled && <Link className="market-wishlist" to="/account/wishlist" aria-label={t('Wishlist')}
            onClick={event => {
              if (!authReady || customerUser || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
              event.preventDefault()
              openLoginModal('signin', '/account/wishlist')
            }}><Heart size={22} aria-hidden="true"/></Link>}
          <div className="market-account">
            <button ref={accountTrigger} type="button" disabled={!authReady}
              aria-expanded={customerUser ? accountMenuOpen : undefined} aria-controls={accountMenuOpen ? 'rojfresh-account-panel' : undefined}
              aria-label={unreadNotifCount > 0 && customerUser ? `${t('Account')}, ${unreadNotifCount} unread notifications` : t('Account')} className="account-trigger"
              onClick={() => {
                if (!customerUser) {
                  setAccountMenuPath(null)
                  setMega(false)
                  openLoginModal('signin', pathname || '/')
                  return
                }
                if (accountMenuOpen) { setAccountMenuPath(null); return }
                setAccountSheet(window.matchMedia('(max-width: 767px)').matches)
                setAccountMenuPath(pathname)
                setMega(false)
              }}>
              <span className="account-avatar" aria-hidden="true">
                {customerAccountData?.profile.avatar_url && customerUser ?
                  <StoreImage src={customerAccountData.profile.avatar_url} alt="" width={26} height={26}/> : <UserRound size={21}/>}
                {unreadNotifCount > 0 && customerUser && <i className="account-unread-dot"/>}
              </span>
              <span className="account-label"><small>{customerUser ? firstName : t('Hello, sign in')}</small>
                <strong>{t(customerUser ? 'My Account' : 'Account')}</strong></span>
              {customerUser && <ChevronDown className="account-chevron" size={14} aria-hidden="true" />}
            </button>
            {accountMenuOpen && (() => {
              const content = (
                <nav className="account-user-options" aria-label={t('Account options')} onClick={() => setAccountMenuPath(null)}>
                  <Link to="/account">{t('My Account')}</Link>
                  <Link to="/account/profile">{t('My Profile')}</Link>
                  {(() => {
                    const roles = customerAccountData?.user.id === customerUser?.id
                      ? customerAccountData?.roles ?? [] : []
                    const hasWorkspaceSwitch = roles.some(r => ['admin', 'super_admin', 'delivery_staff'].includes(r))
                    return hasWorkspaceSwitch ? <Link to="/workspaces">Switch Workspace</Link> : null
                  })()}
                  <Link to="/orders">{t('My Orders')} ({customerOrders.length})</Link>
                  <Link to="/account/addresses">{t('Saved Addresses')}</Link>
                  <Link to="/account/wishlist">{t('Wishlist')} ({saved.length})</Link>
                  <Link to="/account/notifications"><Bell size={16}/> {t('Notifications')}
                    {unreadNotifCount > 0 && <span className="account-notification-count">{unreadNotifCount}</span>}
                  </Link>
                  <Link to="/account/privacy">{t('Privacy & Data')}</Link>
                  <Link to="/account#account-settings">{t('Account Settings')}</Link>
                  <button type="button" onClick={() => void handleCustomerLogout()}><LogOut size={16}/> {t('Logout')}</button>
                </nav>
              )
              return accountSheet ? (
                <Dialog.Root open onOpenChange={open => { if (!open) setAccountMenuPath(null) }}>
                  <Dialog.Portal>
                    <Dialog.Overlay className="account-sheet-backdrop" />
                    <Dialog.Content id="rojfresh-account-panel" className="account-sheet account-panel" aria-describedby={undefined}
                      onCloseAutoFocus={event => {
                        event.preventDefault()
                        accountTrigger.current?.focus({ preventScroll: true })
                      }}>
                      <div className="account-sheet-handle" aria-hidden="true" />
                      <Dialog.Title className="account-sheet-title">{t('Account')}</Dialog.Title>
                      <Dialog.Close className="account-sheet-close" aria-label={t('Close')}><X size={19} aria-hidden="true"/></Dialog.Close>
                      {content}
                    </Dialog.Content>
                  </Dialog.Portal>
                </Dialog.Root>
              ) : (
                <section ref={accountPanel} id="rojfresh-account-panel" className="account-panel account-dropdown"
                  aria-label={t('Account options')} onBlur={event => {
                    if (!event.currentTarget.contains(event.relatedTarget) && event.relatedTarget !== accountTrigger.current) setAccountMenuPath(null)
                  }}>
                  {content}
                </section>
              )
            })()}
          </div>
          <Link className="market-orders" to="/orders"><PackageCheck size={21} strokeWidth={1.7} aria-hidden="true"/>{<LocalizedText>{"My Orders"}</LocalizedText>}</Link>
          <button className="market-cart" data-cart-trigger aria-label={'Open cart, ' + count + ' items'} onClick={() => setDrawer(true)}>
            <ShoppingCart size={23} aria-hidden="true"/><b className="rolling-number">{count}</b><span>{<LocalizedText>{"Cart"}</LocalizedText>}</span>
          </button>
        </div>
        <nav aria-label="Main navigation" className="market-nav">
          <button className="market-all" aria-label={t('All Categories')} aria-expanded={menu} onClick={openMenu}><Menu size={18} aria-hidden="true"/> {t('All')}</button>
          <NavLink end to="/">{t('Home')}</NavLink>
          <NavLink to="/shop">{t('Shop Fish')}</NavLink>
          <div className="market-categories">
            <button aria-expanded={mega} onClick={() => setMega(!mega)}>{t('Categories')} <ChevronDown size={15}/></button>
            {mega && <div className="market-pop" onClick={() => setMega(false)}>
              {categories.length ? categoryLinks : <span>{t(live.loading ? 'Loading categories' : 'No categories available')}</span>}
            </div>}
          </div>
          {offers && <Link to="/shop?offers=1">Today’s Offers</Link>}
          <Link to="/#how">{t('How It Works')}</Link>
          <button type="button" aria-haspopup="dialog" onClick={e => openAbout(e.currentTarget)}>{t('About Us')}</button>
          <div className="nav-appearance"><AppearanceSelector /></div>
        </nav>
        {(home || shop) && !search && resolved && nextDate && !live.loading && !live.error && !maintenance &&
          <div className="desktop-delivery-status" role="status">
            <Check size={16} aria-hidden="true" />
            <span>{t('Delivery available at your location.')} · {dateLabel(nextDate)} · {commerce.window}</span>
          </div>}
        {(home || shop) && !search && <div className="market-fulfillment">
          <button className="market-location" onClick={selectLocation}>
            <MapPin size={21} aria-hidden="true"/><span>{resolved && <small>{<LocalizedText>{"Delivering to"}</LocalizedText>} </small>}
                <strong>{resolved?.area || t(selection ? 'Change location' : 'Select your delivery location')}</strong></span>
            <ChevronDown size={16} aria-hidden="true"/>
          </button>
          <div className="market-delivery" aria-label="Delivery schedule">
            <Truck size={22} aria-hidden="true"/><span><strong>{t('Morning Delivery')}</strong>
              <small>{commerce.date ? dateLabel(commerce.date) + ' · ' + commerce.window +
                (zone && deliveryFee === 0 ? ' · ' + t('Free delivery') : '') : t('Select location for availability')}</small>
              {zone && !!deliveryFee && deliveryGap > 0 && <small>Add {money(deliveryGap)} more for free delivery</small>}
            </span>
          </div>
        </div>}
      </header>
      )}
      </div>
      {!isCheckout && !isAccount && (!(pathname === '/orders' && !customerUser) || showLocationSuccess) && !((home || shop) && zone && !showLocationSuccess) && deliveryBanner}
      {maintenance && (
        <div className="delivery-banner" role="status">
          <strong>Store Notice:</strong> {live.data.featureFlags.maintenanceMessage}
        </div>
      )}
      <main id="main" ref={mainRef} data-account={isAccount || undefined}>
        <motion.div
          key={pathname}
          initial={home || isAccount ? false : { opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ duration: 0.22 }}
        >
          <Suspense
            fallback={<PageLoader />}
          >
            {(pathname === '/cart' || pathname === '/checkout') && live.error ? (
              <section className="wrap page"><p role="alert">Unable to check availability.</p><button className="btn secondary" onClick={() => void live.reload()}>{<LocalizedText>{"Retry"}</LocalizedText>}</button></section>
            ) : pathname === '/cart' && live.loading ? <CartLoader />
              : pathname === '/checkout' && (live.loading || !authReady) ? <CheckoutLoader />
              : !authReady && (isAccount || pathname === '/orders') ? <DashboardSkeleton orders />
              : home ? (
              <Landing tomorrow={!!resolved && !maintenance && !!scheduleState &&
                Date.parse(nextDate) - Date.parse(scheduleState.today) === 86_400_000} pickerOpen={locationPicker} refresh={live.reload}
                products={allProducts}
                categories={live.data.categories}

                content={content}

                loading={live.loading}
                error={live.error}
                reload={() => void live.reload(false)}
                add={add}

                commerce={commerce}
                onSupport={openSupport}



              />
            ) : pathname === '/shop' ? (
              <Shop key={search ? 'search' : 'browse'} onCart={()=>setDrawer(true)} owner={customerUser?.id || 'guest'} refresh={live.reload} pickerOpen={locationPicker}
                products={allProducts}
                categories={live.data.categories}
                loading={live.loading}
                error={live.error}
                reload={() => void live.reload(false)}
                add={add}

                commerce={commerce}
              />
            ) : pathname.startsWith('/product/') ? (
              <ProductPage purchase={purchase}
                products={allProducts}
                loading={live.loading}
                error={live.error}
                commerce={commerce}
                add={purchase.submit}
                quick={p => { purchase.clearFailure(); setQuick(p) }}
                reload={() => void live.reload(false)}
              />
            ) : pathname === '/cart' ? (
              <section className="wrap page">
                <Link to="/shop" className="text-link back">
                  <ArrowLeft size={17} /> {<LocalizedText>{"Continue shopping"}</LocalizedText>}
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
                paymentSettings={live.data.paymentSettings}
                couponsEnabled={live.data.featureFlags.couponsEnabled}
                time={time ?? new Date(0)}
                onOrderPlaced={() => {
                  setLines([])
                  void loadCustomerSessionData()
                  void live.reload(true)
                }}
                customerUser={customerUser}
                authReady={authReady}
                customerProfile={customerProfile}
                savedAddresses={customerAccountData?.addresses ?? []}
                openAuth={() => openLoginModal('signin', '/checkout')}
              />
            ) : isAccount ? (
              <CustomerAccountDashboard key={section} tab={section} ordersError={ordersError}
                accountData={customerAccountData}
                orders={customerOrders}
                products={allProducts}
                deliveryCtx={deliveryCtx}
                savedWishlistIds={saved}
                onToggleWishlist={toggleSavedWishlist}
                onReorder={handleReorder}
                onReload={loadCustomerSessionData}
                onLogout={handleCustomerLogout}
                openAuth={openLoginModal}
              />
            ) : pathname === '/orders' && !authReady ? (
              <DashboardSkeleton orders />
            ) : pathname === '/orders' ? (
              <OrderHistory
                onReorder={ref => {
                  const matching = customerOrders.find(order => order.reference === ref)
                  if (matching?.items?.length) handleReorder(matching)
                  else notify('Original portions are unavailable. Choose fresh options in Shop.')
                }}
                orders={customerOrders as unknown as CustomerOrderSummary[]}
                signedIn={!!customerUser}
                loading={ordersLoading && !customerOrders.length}
                error={ordersError}
                onSignIn={() => openLoginModal('signin', '/orders')}
                onSignUp={() => openLoginModal('signup', '/orders')}
                onSelectLocation={selectLocation}
                onSupport={openSupport}
                locationUnavailable={!live.loading && !live.error && !!selection && !resolved}
              />
            ) : pathname.startsWith('/order/') ? (
              <Confirmation key={pathname} customerUser={customerUser} authReady={authReady} openAuth={() => router.push('/login?next=' + encodeURIComponent(pathname))} />
            ) : (
              <section className="wrap page">
                <h1>Page not found</h1>
                <Link className="btn primary" to="/">
                  Back to RojFresh
                </Link>
              </section>
            )}
          </Suspense>
        </motion.div>
      </main>
      {!(shop && live.loading) && <OceanFreshFooter
        compact={pathname === '/orders'}
        supportActionRef={supportAction}
        aboutActionRef={aboutAction}
        businessName={currentBrandText(live.data.delivery.operating.businessName || BRAND.name)}
        tagline={content.contact.footerTagline || 'Order Today. Fresh Tomorrow.'}
        email={content.contact.email}
        phone={content.contact.phone}
        address={content.contact.location}
        instagramUrl={content.contact.instagramUrl}
        whatsappUrl={content.contact.whatsappUrl}
        selectedLocation={selection ? (resolved?.area ?? selection.pin) : undefined}
        customer={customerUser ? { name: customerProfile.fullName, phone: customerProfile.mobile, email: customerUser.email } : undefined}
        faqs={content.faqs}
        deliveryAreas={[...new Set(deliveryCtx.zones.filter(z => z.active && !z.archived).map(z => z.name))]}
        legalDeliveryAreas={deliveryCtx.zones.filter(z => z.active && !z.archived)}
        legalSchedule={deliveryCtx.operating}
        areasLoading={live.loading}
        areasError={!!live.error}
        onSelectLocation={selectLocation}
      />}
      {!isAccount && pathname !== '/checkout' && count > 0 && (
        <button type="button" className="mobile-cart-summary" onClick={() => setDrawer(true)} aria-label={`View cart: ${count} items, ${money(cartSubtotal)} subtotal`}>
          <span>{count} {count === 1 ? 'item' : 'items'} · {money(cartSubtotal)}</span>
          <strong>View Cart <ArrowRight size={17} aria-hidden="true" /></strong>
        </button>
      )}
      <Suspense fallback={null}>
        <CartCheckoutDrawer
          open={drawer}
          hasPopularPicks={allProducts.some(product => product.bestSeller)}
          onClose={() => {
            setDrawer(false)
            requestAnimationFrame(() => Array.from(document.querySelectorAll<HTMLButtonElement>('[data-cart-trigger]'))
              .find(button => button.getClientRects().length > 0 && !button.closest('[inert]'))?.focus())
          }}
          lines={cartLines}
          changeQty={change}
          deliveryCtx={deliveryCtx}
          destination={selection}
          nextDate={nextDate}
          deliveryWindow={commerce.window}
          deliveryOpen={!!nextDate}
          unavailableLines={unavailableLines}
          couponsEnabled={live.data.featureFlags.couponsEnabled}
          customerUser={customerUser}
          customerProfile={customerProfile}
          savedAddresses={customerAccountData?.addresses ?? []}
          onAddressesUpdated={() => void loadCustomerSessionData()}
          onSelectLocation={selectLocation}
          onOrderPlaced={() => {
            setLines([])
            void loadCustomerSessionData()
            void live.reload(true)
          }}
          openAuth={() => openLoginModal('signin', '/checkout')}
        />
      </Suspense>
      {quick && (
        <Overlay sheet title="Choose options" onClose={() => setQuick(undefined)}>
          <ProductDetail pending={purchase.pending} failure={purchase.failure} clearFailure={purchase.clearFailure} product={allProducts.find(p => p.uuid === quick.uuid) ?? quick} commerce={commerce} add={purchase.submit} />
        </Overlay>
      )}
      <Overlay title="RojFresh" side open={menu} variant="navigation" returnFocus={menuTrigger} onClose={() => setMenuPath(null)}>
          <nav className="mobile-menu" id="mobile-site-menu" aria-label="Site navigation" onClick={event => {
            if ((event.target as HTMLElement).closest('a')) setMenuPath(null)
          }}>
            {customerUser && <strong className="mobile-menu-greeting">Hello, {firstName}</strong>}
            <div className="mobile-menu-group">
              <h3 className="mobile-menu-heading">Explore RojFresh</h3>
              {[
                ['/', 'Home'],
                ['/shop', 'Shop Fish'],
                ...(offers ? [['/shop?offers=1', 'Today’s Offers']] : []),
                ['/orders', 'My Orders'],
                ['/#how', 'How It Works'],
                ['/#about', 'About Us'],
                [customerUser ? '/account/support' : '/#faq', 'Help & Support'],
              ].map(([path, label]) => {
                const Icon = navigationIcons[path]
                if (path === '/#about') return (
                  <button type="button" key={path} aria-haspopup="dialog" className="mobile-menu-item" onClick={e => {
                    setMenuPath(null)
                    openAbout(e.currentTarget)
                  }}>
                    <Icon size={18} strokeWidth={1.9} aria-hidden="true" />
                    <span>{label}</span>
                    <ChevronRight size={15} className="mobile-menu-chevron" aria-hidden="true" />
                  </button>
                )
                return (
                  <NavLink end key={path} to={path} className="mobile-menu-item">
                    <Icon size={18} strokeWidth={1.9} aria-hidden="true" />
                    <span>{label}</span>
                    <ChevronRight size={15} className="mobile-menu-chevron" aria-hidden="true" />
                  </NavLink>
                )
              })}
            </div>
            {categories.length > 0 && (
              <section className="mobile-menu-section">
                <h3>Browse Categories</h3>
                <div className="mobile-menu-categories">{categoryLinks}</div>
              </section>
            )}
            <div className="mobile-menu-divider" role="separator" aria-hidden="true" />
            <div className="mobile-menu-appearance">
              <span>Appearance</span>
              <AppearanceSelector />
            </div>
            <div className="mobile-menu-auth">
              {!authReady ? null : customerUser ? (
                <>
                  {[
                    ['/account', 'My Account'],
                    ['/account/addresses', 'Saved Addresses'],
                    ['/account/wishlist', `Wishlist (${saved.length})`],
                  ].map(([path, label]) => {
                    const Icon = navigationIcons[path]
                if (path === '/#about') return (
                  <button type="button" key={path} aria-haspopup="dialog" className="mobile-menu-item" onClick={e => {
                    setMenuPath(null)
                    openAbout(e.currentTarget)
                  }}>
                    <Icon size={18} strokeWidth={1.9} aria-hidden="true" />
                    <span>{label}</span>
                    <ChevronRight size={15} className="mobile-menu-chevron" aria-hidden="true" />
                  </button>
                )
                    return (
                      <NavLink end key={path} to={path} className="mobile-menu-item">
                        <Icon size={18} strokeWidth={1.9} aria-hidden="true" />
                        <span>{label}</span>
                        <ChevronRight size={15} className="mobile-menu-chevron" aria-hidden="true" />
                      </NavLink>
                    )
                  })}
                  <button
                    type="button"
                    className="mobile-menu-item mobile-menu-logout"
                    onClick={() => {
                      setMenuPath(null)
                      void handleCustomerLogout()
                    }}
                  >
                    <LogOut size={18} strokeWidth={1.9} aria-hidden="true" />
                    <span>Logout</span>
                  </button>
                </>
              ) : (
                <>
                  <button
                    type="button"
                    className="mobile-menu-item"
                    onClick={() => {
                      setMenuPath(null)
                      openLoginModal('signin', pathname || '/')
                    }}
                  >
                    <LogIn size={18} strokeWidth={1.9} aria-hidden="true" />
                    <span>Login</span>
                    <ChevronRight size={15} className="mobile-menu-chevron" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    className="mobile-menu-item mobile-menu-signup"
                    onClick={() => {
                      setMenuPath(null)
                      openLoginModal('signup', pathname || '/')
                    }}
                  >
                    <UserPlus size={18} strokeWidth={1.9} aria-hidden="true" />
                    <span>{<LocalizedText>{"Create Account"}</LocalizedText>}</span>
                    <ChevronRight size={15} className="mobile-menu-chevron" aria-hidden="true" />
                  </button>
                </>
              )}
            </div>
          </nav>
      </Overlay>
      {account && customerUser && authStep !== 'complete_profile' && (
        <Overlay title="Your Account" onClose={() => setAccount(false)}>
          <div>
            <p>
              Signed in as <strong>{customerProfile.fullName || customerUser.email}</strong>
            </p>
            <div className="form-actions">
              <Link to="/account" className="btn primary" onClick={() => setAccount(false)}>
                <UserRound size={17} /> {<LocalizedText>{"My Account"}</LocalizedText>}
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
        </Overlay>
      )}
      <LoginModal
        open={account && (!customerUser || authStep === 'complete_profile')}
        initialMode={authMode}
        initialStep={authStep}
        initialError={authError}
        nextPath={authNext}
        onClose={() => {
          setAccount(false)
          setAuthStep('entry')
          setAuthError('')
          if (searchParams.get('auth')) {
            const params = new URLSearchParams(searchParams.toString())
            params.delete('auth')
            params.delete('error')
            params.delete('complete')
            const qs = params.toString()
            router.replace((pathname || '/') + (qs ? '?' + qs : ''), { scroll: false })
          }
        }}
        onAuthenticated={async () => {
          await loadCustomerSessionData()
        }}
      />
      {locationPicker && (
        <LocationSelectionModal
          open
          zones={deliveryCtx.zones}
          localities={deliveryCtx.localities}
          initialLocation={selection && 'confirmed' in selection ? {...selection, latitude: selection.latitude ?? null, longitude: selection.longitude ?? null} : null}
          onClose={dismissLocation}
          onConfirm={choice => {
            const confirmed = resolveLiveDestination(deliveryCtx, choice)
            setShowLocationSuccess(Boolean(!live.loading && !live.error && confirmed && time &&
              computeLiveSchedule(deliveryCtx, time, confirmed).dates.length))
            setSelection(choice)
            dismissLocation()
          }}
        />
      )}
      {!isCheckout && headerVisibility.variant !== 'minimal' && (
        <MobileBottomNavigation
          activePath={pathname || '/'}
          searching={search || ((home || pathname === '/shop') && !!searchParams.get('q')?.trim())}
          cartCount={isAccount || pathname === '/cart' ? 0 : count}
          cartTotal={cartSubtotal}
          images={cartLines.slice(0,3).map(l=>(l.product as StorefrontProduct).imagePath).filter((src):src is string=>!!src)}
          onNavigate={path => {
            if (path === '/account') {
              if (!authReady) return
              if (!customerUser) { openLoginModal('signin', pathname || '/'); return }
            }
            router.push(path)
          }}
          onOpenCart={() => setDrawer(true)}
          onOpenSearch={openSearch}
        />
      )}
      {toast && (
        <motion.div className="toast" role="status" key={toast.id} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}>
          <PackageCheck size={20} />
          {toast.message}
          {home && toast.message.includes('added to your cart') && <button onClick={()=>setDrawer(true)}>View cart →</button>}
        </motion.div>
      )}
    </>
  )
}

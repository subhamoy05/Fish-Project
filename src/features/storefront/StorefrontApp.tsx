import { TideSearch } from '@/components/storefront/SeaIcons'
import { buyAgain } from '@/lib/portion'
import LocationSelectionModal from '@/components/map/LocationSelectionModal'
import { PREP_LABEL_MAP } from '@/lib/preparation-labels'
import {

  HeaderLocationSelector,
  computeLiveCharge,
  computeLiveSchedule,
  resolveLiveDestination,
  type LiveDeliveryContext,
  type LocationChoice,
  type ResolvedArea,
} from '@/features/delivery/components/DeliveryLocationModal'
import { lazy, Suspense, useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { useStorefrontData, type StorefrontProduct } from '@/features/products/hooks/useStorefrontData'
import { supabaseBrowser } from '@/lib/supabase-browser'
import type { HomepageBanner, WebsiteContentConfig } from '@/lib/platform-types'
import { Link, NavLink } from '@/components/shared/Link'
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
import { money, weight, lineTotal, dateLabel, useStored, defaultWindow } from '@/store'
import type { Line } from '@/store'
import { Overlay } from '@/components/ui/Overlay'
import { CategoryLinks, CutArt, FishImage, Journey, OrderHistory, Reviews, type CustomerOrderSummary } from '@/features/home/components/StorefrontExperience'
import { CustomerAuthFlow } from '@/components/auth/CustomerAuthFlow'
import { matchesFish } from '@/lib/fish-search'
import { MobileRouteHeader, ShoppingScrollBar } from '@/components/layout/MobileHeader'
import { StorefrontBrand as Brand } from '@/components/layout/StorefrontBrand'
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

const Checkout = lazy(() => import('@/features/checkout/components/CheckoutView').then(module => ({ default: module.Checkout })))
const Confirmation = lazy(() => import('@/features/checkout/components/CheckoutView').then(module => ({ default: module.Confirmation })))
const AdminAccess = lazy(() => import('@/features/admin/components/AdminAccess').then(module => ({ default: module.AdminAccess })))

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
  const grams = fallbackGrams
  const availableCuts = productCuts(product)
  const cut = availableCuts.includes(preferredCut) ? preferredCut : availableCuts[0]
  const available = product.inStock && product.effectivePricePaise > 0
  const line = commerce.lines.find(
    item => item.product.id === product.id && item.product.price === product.price && item.grams === grams && item.cut === cut
  )
  const customisable = availableWeights.length > 1 || availableCuts.length > 1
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
        {hasDiscount && available && <span className="fresh">{formatOfferBadge(product)}</span>}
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
        </div>
      </div>
      <div className="product-body">
        <div className="product-name">
          <Link to={'/product/' + product.slug}>{product.name}</Link>
          {product.bn && <span lang="bn">{product.bn}</span>}
        </div>
        <small className="card-portion">{weight(grams)}{cut ? ' · ' + cut : ''}</small>
        <div className="card-buy-row">
          <div className="price">
            {money(lineTotal({ id: '', product, grams, cut, qty: 1 }))}
            <small>{money(product.price)}/kg</small>
          </div>
          {!available ? <span className="card-unavailable">Out of stock</span>
            : !commerce.open ? <button className="btn secondary" onClick={commerce.selectLocation}>Location</button>
            : line ? <Counter value={line.qty} set={n => commerce.change(line.id, n)} name={product.name + ' quantity'} />
            : <button className="card-add" onClick={() => customisable ? quick() : add(product, grams, cut, 1)} aria-label={(customisable ? 'Choose options for ' : 'Add ') + product.name}>
                {customisable ? 'Choose options' : <><Plus size={16} /> ADD</>}
              </button>}
        </div>
        {line && available && commerce.open && customisable &&
          <button className="card-customise" onClick={quick}>Customise cut &amp; weight</button>}
      </div>
    </motion.article>
  )
}

function ProductDetail({
  initial, pending, failure, onArea,
  product,
  commerce,
  add,
}: {
  onArea?:(grams:number,cut:string,qty:number)=>void
  initial?:Portion; pending?:boolean; failure?:string
  product: StorefrontProduct
  commerce: Commerce
  add: Add
}) {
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
        {initial && <p className="counter-total">{weight(grams)} × {qty} · {money(totalRupees)} {preparationCharge>0 ? 'including '+money(preparationCharge)+' preparation' : 'including preparation'}</p>}
        <div className="purchase-action" style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          {failure && <p role="alert" style={{width:"100%"}}>{failure}</p>}
          {available && !commerce.open ? (
            <button className="btn primary full" onClick={() => initial && onArea ? onArea(grams,cut,qty) : commerce.selectLocation()}>
              <MapPin size={17} /> Choose Delivery Location
            </button>
          ) : (
            <>
              <button
                className="btn primary"
                style={{ flex: 1 }}
                disabled={pending || !commerce.open || !available}
                onClick={() => add(product, grams, cut, qty)}
              >
                <ShoppingBag size={18} />{' '}
                {pending ? 'Checking…' : available && commerce.open ? 'Add to Cart · ' + money(totalRupees) : 'Out of stock'}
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

type Portion = {qty?:number;product:StorefrontProduct; grams:number; cut:string; price:number; stock:number}
function portions(product:StorefrontProduct): Portion[] {
  if (!product.inStock || product.price<=0) return []
  return product.variants.filter(v=>v.active && v.grams>0 && v.availableQuantityGrams>=v.grams)
    .sort((a,b)=>Number(b.grams===500)-Number(a.grams===500))
    .flatMap(v=>productCuts(product).map(cut=>({
      product,grams:v.grams,cut,stock:v.availableQuantityGrams,
      price:lineTotal({id:'',product,grams:v.grams,cut,qty:1})
    })))
}

function usePurchase(commerce:Commerce, add:Add, refresh:ReturnType<typeof useStorefrontData>['reload'], pickerOpen:boolean) {
  const [choice, setChoice] = useState<Portion>()
  const [pending, setPending] = useState(false)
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
    if(lock.current) return
    lock.current=true
    setPending(true)
    setFailure('')
    try {
      const data = await refresh(true)
      if (!data) throw new Error()
      const fresh = data.products.find(p => p.uuid===product.uuid)
      const variant = fresh && portions(fresh).find(o => o.grams===grams && o.cut===cut)
      const inCart = latest.current.lines.filter(l => l.product.id===product.id && l.grams===grams).reduce((n,l)=>n+l.qty,0)
      if(!fresh || !variant || variant.stock < (qty+inCart)*grams || qty+inCart>99) {
        setFailure('This quantity is unavailable. Try another portion or quantity.')
        return
      }
      if(variant.price!==lineTotal({id:'',product,grams,cut,qty:1})) {
        setChoice(variant)
        setFailure('Price changed. Check the updated total before adding.')
        return
      }
      if(!latest.current.open || latest.current.date !== commerce.date || latest.current.zone?.id !== commerce.zone?.id) {
        setFailure('Delivery changed. Review the new window and try again.')
        return
      }
      add(fresh,grams,cut,qty)
      setChoice(undefined)
    } catch {
      setFailure('Could not verify the price and stock. Please try again.')
    } finally {
      lock.current=false
      setPending(false)
    }
  }

  const sheet = choice && <Overlay sheet title="Choose options" onClose={()=>{if(!lock.current){setChoice(undefined);setFailure('')}}}>
        <ProductDetail product={choice.product} commerce={commerce} onArea={(grams,cut,qty)=>{resume.current={...choice,grams,cut,qty};setChoice(undefined);commerce.selectLocation()}}
          add={submit} initial={choice} pending={pending} failure={failure}/>
      </Overlay>
  return {open,submit,pending,failure,choice,sheet}
}

function Landing({
  tomorrow,
  orders, subtotal, refresh, pickerOpen,
  products,
  categories,

  content,
  reviews,
  loading,
  error,
  reload,
  add,

  commerce,


  reviewsEnabled,
}: {
  products: StorefrontProduct[]
  orders: CustomerAccountOrder[]
  tomorrow:boolean
  pickerOpen:boolean
  subtotal:number
  refresh: ReturnType<typeof useStorefrontData>['reload']
  categories: ReturnType<typeof useStorefrontData>['data']['categories']

  content: WebsiteContentConfig
  reviews: ReturnType<typeof useStorefrontData>['data']['reviews']
  loading: boolean
  error: string
  reload: () => void
  add: Add

  commerce: Commerce


  reviewsEnabled: boolean
}) {
  const params = useSearchParams()
  const query = params.get('q') || ''
  const category = params.get('category') || ''
  const under = params.has('under200')
  const [filters, setFilters] = useState(false)
  const {open,submit,pending,failure,choice,sheet} = usePurchase(commerce,add,refresh,pickerOpen)
  function update(values: Record<string,string>) {
    const next = new URLSearchParams(params.toString())
    for (const [key,value] of Object.entries(values)) {
      if (value) next.set(key,value)
      else next.delete(key)
    }
    next.delete('all')
    window.history.replaceState(null,'',next.size ? '/?'+next : '/')
  }
  const clear = () => update({category:'',under200:'',q:''})
  const inventory = products.map(product => ({product, options: portions(product)})).filter(row => row.options.length)
  const belongs = (p:StorefrontProduct, slug:string) => categories.some(c => c.slug===slug &&
    (p.categorySlug===slug || p.categoryId===c.id || p.extraCategoryIds.includes(c.id)))
  const useful = categories.filter(c => inventory.some(({product}) => belongs(product,c.slug)))
  const cheap = inventory.some(row => row.options.some(o => o.price < 200))
  const shortcuts = useful.slice(0,cheap ? 1 : 2)
  const matches = inventory.filter(({product}) => matchesFish(product,query) && (!category || belongs(product,category)))
    .flatMap(({options}) => options.filter(o => !under || o.price < 200).slice(0,1))
  const shown = params.has('all') ? matches : matches.slice(0,6)
  const premium = matches.slice(shown.length).find(o => o.product.premium)
  const active = !!(query || category || under)
  const previous = buyAgain(orders,inventory)
  const repeat = previous?.repeat
  const zone = commerce.zone
  const fee = zone && (subtotal ? computeLiveCharge(subtotal,zone).fee : zone.deliveryFeePaise/100)
  const gap = zone?.freeDeliveryAbovePaise == null ? 0 : zone.freeDeliveryAbovePaise/100-subtotal
  const categoryButton = (c:typeof categories[number]) => <button key={c.id} aria-pressed={category===c.slug}
    onClick={()=>{update({category:category===c.slug?'':c.slug});setFilters(false)}}>{c.nameEn}</button>
  return (<>
    <div className="wrap fish-counter">
      <label className="counter-search"><Search size={19}/>
        <input id="fish-query" type="search" aria-label="Search fish by name" placeholder="Search fish by name" value={query}
          onChange={e=>update({q:e.target.value})}/>
      </label>
      {zone && <button className="counter-window" onClick={commerce.selectLocation}>
        <Truck size={18}/><span>{commerce.open ? <>
          {dateLabel(commerce.date)} · {commerce.window} · {fee===0 && subtotal>0 && gap<=0 && zone.freeDeliveryAbovePaise!=null ? 'Free delivery' : money(fee ?? 0)+' delivery'}
          {fee && gap>0 ? <strong>Add {money(gap)} more for free delivery</strong> : null}
        </> : commerce.reason}</span></button>}
      {!active && (previous?.row ? <section className="again">
        <FishImage eager id={previous.row.product.slug} src={previous.row.product.imagePath} alt=""/>
        <div><b>Buy again · {previous.row.product.name}</b>
          {repeat ? <p>{weight(repeat.grams)} · {repeat.cut} · {money(repeat.price)}
            {previous.changed && ' · Price changed'}</p>
            : <p>Previous option unavailable. Choose another.</p>}</div>
        <button onClick={()=>open(repeat ?? previous.row.options[0])}>{repeat?'Review & add':'Choose options'}</button>
      </section> : <HeroBanner tomorrow={tomorrow} />)}
      <div id="categories" className="counter-filters">
        <button aria-pressed={!category&&!under} onClick={()=>update({category:'',under200:''})}>All fish</button>
        {cheap && <button aria-pressed={under} onClick={()=>update({under200:under?'':'1'})}>Under ₹200</button>}
        {shortcuts.map(categoryButton)}
        <button onClick={()=>setFilters(true)}>Filters</button>
      </div>
      {active && <div className="counter-status"><span role="status">{matches.length} {matches.length===1?'result':'results'} {useful.find(c=>c.slug===category)?.nameEn}</span><button onClick={clear}>Clear</button></div>}
      {filters && <Overlay sheet title="Filters" onClose={()=>setFilters(false)}>
        <div className="counter-filters">{useful.map(categoryButton)}
          {cheap && <button aria-pressed={under} onClick={()=>update({under200:under?'':'1'})}>Under ₹200</button>}
          <button onClick={()=>{clear();setFilters(false)}}>Clear</button>
          <button onClick={()=>setFilters(false)}>Show {matches.length} results</button>
        </div>
      </Overlay>}
      {failure && !choice && <p role="alert">{failure}</p>}
      <section id="catch" aria-label="Fresh fish">
        <div className="product-grid">
          {loading ? [1,2,3,4].map(i=><div key={i} className="skeleton"/>) : shown.map((o,i)=>{
            const p=o.product
            const fixed=portions(p).length===1
            const saved=commerce.saved.includes(p.id)
            return <article className="counter-card product-card" key={p.id}>
              <div className="counter-photo">
                <Link to={'/product/'+p.slug} aria-label={p.name+' details'}><FishImage id={p.slug} src={p.imagePath} eager={i<4} alt={p.name}/></Link>
                {commerce.wishlistEnabled && <button aria-label={'Save '+p.name} aria-pressed={saved} onClick={()=>commerce.save(p.id)}><Heart size={17} fill={saved?'currentColor':'none'}/></button>}
              </div>
              <div className="counter-copy">
                <Link to={'/product/'+p.slug}>{p.name} {p.bn && <span lang="bn">· {p.bn}</span>}</Link>
                <div><b>{money(o.price)}</b> for {weight(o.grams)}</div>
                <small>{money(p.price)}/kg</small>
                <button disabled={pending} onClick={()=>fixed && commerce.open ? void submit(p,o.grams,o.cut,1) : open(o)}>
                  {fixed ? commerce.open?'Add':'Review portion' : productCuts(p).length>1?'Choose cut':'Choose weight'}
                </button>
              </div>
            </article>
          })}
        </div>
        {!loading && (error ? <button onClick={reload}>Unable to load fish. Retry</button> : !matches.length ?
          <p role="status">{active?'No matching fish. Try another name or clear filters.':'No portions available right now.'}</p> : null)}
        {matches.length>shown.length && <Link className="counter-all" to={'/?'+new URLSearchParams([...params.entries(),['all','1']]).toString()+'#catch'}>View all fish →</Link>}
      </section>
      {premium && <Link className="again" to={'/product/'+premium.product.slug}><FishImage id={premium.product.slug} src={premium.product.imagePath} alt=""/>Premium · {premium.product.name} →</Link>}
      {sheet}
    </div>
    <section id="how" className="wrap counter-how">
      <h2>How RojFresh works</h2>
      <p>Choose a fish, portion and cut. We source and prepare your order for the morning window confirmed at checkout.</p>
    </section>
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
      {reviewsEnabled && reviews.length > 0 && <Reviews reviews={reviews} />}
      <section id="faq" className="wrap section faq centered">
        <span className="eyebrow">{content.faqEyebrow}</span>
        <h2>{content.faqTitle}</h2>
        {[
          {question:'How much is delivery?', answer: zone ? 'Standard delivery is '+money(zone.deliveryFeePaise/100)+(zone.freeDeliveryAbovePaise!=null?' and is free from '+money(zone.freeDeliveryAbovePaise/100):'')+'.' : 'Check your delivery area to see the fee and any free delivery threshold.'},
          {question:'Can I choose the cut?', answer:'Open a fish to see its available cuts. The portion total includes any preparation charge.'},
          {question:'What will my fish weigh after cleaning?', answer:'Check the weight label when choosing a portion. Pre-cleaning weight includes parts removed during cleaning. Cleaned weight is the final weight.'},
          ...content.faqs.filter(item=>!/cut|weight|fee|charge|cost/i.test(item.question))
        ].map(item => (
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
  ['popular', 'Most Popular'],
  ['new', 'New Arrivals'],
  ['discount', 'Highest Discount'],
  ['alpha', 'Name: A to Z'],
]

const searchHints = ['Search for Rohu','Search for রুই মাছ','Search for Hilsa','Search for ইলিশ মাছ','Search for Tiger Prawn','Search for কাতলা মাছ']
const filterKeys = ['category','under','min','max','weight','cut','availability','offers','premium','boneless','saved']
function Shop({
  products,
  categories,
  loading,
  error,
  reload,
  onSearch, owner, refresh, pickerOpen, onCart,
  add,
  commerce,
}: {
  products: StorefrontProduct[]
  categories: ReturnType<typeof useStorefrontData>['data']['categories']
  loading: boolean
  error: string
  reload: () => void
  onCart: () => void
  onSearch: () => void
  owner: string
  refresh: ReturnType<typeof useStorefrontData>['reload']
  pickerOpen: boolean
  add: Add
  commerce: Commerce
}) {
  const params = useSearchParams()
  const router = useRouter()
  const searching = params.has('search')
  const [panel, setPanel] = useState<'filter'|'sort'>()
  const [draft,setDraft] = useState(new URLSearchParams())
  const [variants,setVariants] = useState<StorefrontProduct>()
  const [hint,setHint] = useState(0)
  const [text,setText] = useState(params.get('q') ?? '')
  const scrollKey = '/shop?'+params.toString()
  useLayoutEffect(() => {
    if (loading) return
    let position: number | undefined
    try {
      const saved = sessionStorage.getItem('rojfresh:shop-return')
      const browse = sessionStorage.getItem('rojfresh:browse-y')
      if (saved) {
        const [key, y] = JSON.parse(saved)
        if (key === scrollKey) position = y
      } else if (!searching && browse) {
        position = Number(browse)
      }
    } catch { return }
    if (position === undefined || !Number.isFinite(position)) return
    // Restore once the route and its sticky header have completed layout.
    let frame = requestAnimationFrame(() => {
      frame = requestAnimationFrame(() => {
        window.scrollTo({top:position,behavior:'instant'})
        sessionStorage.removeItem('rojfresh:shop-return')
        if (!searching) sessionStorage.removeItem('rojfresh:browse-y')
      })
    })
    return () => cancelAnimationFrame(frame)
  }, [loading,scrollKey,searching])
  function visitProduct(){
    remember(query)
    try { sessionStorage.setItem('rojfresh:shop-return',JSON.stringify([scrollKey,window.scrollY])) } catch {}
  }
  const [hintFocused,setHintFocused] = useState(false)
  const [history,setHistory] = useState<string[]>([])
  const input = useRef<HTMLInputElement>(null)
  const rail = useRef<HTMLDivElement>(null)
  const query = params.get('q') || ''
  const category = params.get('category') || ''
  const sort = params.get('sort') || 'featured'
  const {open,submit,pending,failure,choice,sheet} = usePurchase(commerce,add,refresh,pickerOpen)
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
    if(searching||query||hintFocused||matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const timer=setInterval(()=>setHint(i=>(i+1)%searchHints.length),3000)
    return ()=>clearInterval(timer)
  },[searching,query,hintFocused])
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
    }}>{label}</button>
  }
  const cartQuantity=commerce.lines.reduce((n,line)=>n+line.qty,0)
  const cartVariants=commerce.lines.filter(l=>l.product.id===variants?.id)
  function card({p,portion:o,options}:typeof rows[number],i:number) {
    const saved=commerce.saved.includes(p.id)
    const lines=commerce.lines.filter(l=>l.product.id===p.id)
    const count=lines.reduce((n,l)=>n+l.qty,0)
    const details='/product/'+p.slug
    return <article key={p.id} className="catch-card">
      <div className="catch-photo">
        <Link to={details} aria-label={p.name+' details'} onClick={visitProduct}>
          <FishImage id={p.slug} src={p.imagePath} alt={p.name} eager={i<4}/>
        </Link>
        {o&&discounted(p)&&<small>{Math.floor(100*(p.sellingPricePaise-p.effectivePricePaise)/p.sellingPricePaise)||''}{p.sellingPricePaise-p.effectivePricePaise>=p.sellingPricePaise/100?'% off':'Offer'}</small>}
        {commerce.wishlistEnabled&&<button aria-label={'Save '+p.name} aria-pressed={saved} onClick={()=>commerce.save(p.id)}><Heart size={18} fill={saved?'currentColor':'none'}/></button>}
      </div>
      <div className="catch-info">
        <Link to={details} onClick={visitProduct}>{p.name}<span lang="bn">{p.bn}</span></Link>
        {o?<><small>{weight(o.grams)} · {o.cut}</small>
        <div className="catch-buy">
          <div><b data-deal={discounted(p)}>{money(o.price)}</b><small>{money(p.price)}/kg</small></div>
          {count?<div className="catch-quantity" data-many={lines.length>1}>
            <button aria-label={'Decrease '+p.name} onClick={()=>lines.length>1?setVariants(p):commerce.change(lines[0].id,count-1)}>−</button>
            <button aria-label={'Manage '+p.name+' quantities'} onClick={()=>setVariants(p)}>{count}</button>
            <button aria-label={'Increase '+p.name} disabled={pending} onClick={()=>options.length>1||!commerce.open?setVariants(p):void submit(p,o.grams,o.cut,1)}>+</button>
          </div>:
            <button disabled={pending} aria-label={'Add '+p.name} onClick={()=>{
              remember(query)
              if(options.length===1&&commerce.open)void submit(p,o.grams,o.cut,1)
              else open(o)
            }}>ADD <Plus size={15}/></button>}
        </div></>:<strong>Out of stock</strong>}
      </div>
    </article>
  }
  const suggestions=available.slice(0,6)
  const selectedLines = variants && inventory.find(row=>row.p.id===variants.id)?.options
  return <div className="wrap fish-shop" data-search={searching}>
    {searching?<div className="find-head">
      <button aria-label="Back" onClick={()=>{remember(text);if(window.history.state?.fishSearch)router.back();else router.replace('/shop')}}><ArrowLeft/></button>
      <label className="find-field"><TideSearch active={false}/>
        <input autoFocus ref={input} type="search" value={text} placeholder="Search fish by name" aria-label="Search fish"
          onChange={e=>setText(e.target.value)} onKeyDown={e=>{
            if(e.key==='Enter'){remember(text);input.current?.blur()}
            if(e.key==='Escape') { if(window.history.state?.fishSearch)router.back();else router.replace('/shop') }
            if(e.key==='ArrowDown')document.querySelector<HTMLElement>('.catch-photo a')?.focus()
          }}/>
        {text&&<button aria-label="Clear search" onClick={()=>{setText('');input.current?.focus()}}>×</button>}
      </label>
      {cartQuantity>0&&<button className="search-bag" aria-label={'View cart, '+cartQuantity+' items'} onClick={onCart}><ShoppingBag size={21}/><b>{cartQuantity}</b></button>}
    </div>:<button className="find-field" aria-label="Search fish" onFocus={()=>setHintFocused(true)} onBlur={()=>setHintFocused(false)} onClick={onSearch}><TideSearch active={false}/><span key={hint}>{query||searchHints[hint]}</span></button>}
    {searching&&!text.trim()&&<div className="find-suggest">
      {history.length>0&&<><h2>Recent searches <button onClick={()=>saveHistory([])}>Clear history</button></h2>
        {history.map(term=><span key={term}><button onClick={()=>setText(term)}>{term}</button><button aria-label={'Remove '+term} onClick={()=>saveHistory(history.filter(t=>t!==term))}>×</button></span>)}</>}
      {suggestions.length>0&&<><h2>From our catalogue</h2>{suggestions.map(({p})=><button key={p.id} onClick={()=>setText(p.name)}>{p.name}</button>)}<h2>Recommended fish</h2></>}
    </div>}
    {!searching&&<nav aria-label="Fish categories" className="fish-rail" ref={rail}>
      <button aria-pressed={!category||category==='All Fish'} onClick={()=>update('category','')}><span><svg viewBox="0 0 48 48" width="42" fill="#0077cc" aria-hidden="true"><path d="M5 8l8 5Q28 0 41 16 28 30 13 19l-8 5 2-8Z"/><path fill="#00a99d" d="M42 25l-7 4Q20 19 9 33q12 12 26 4l7 4-2-8Z"/><circle fill="white" cx="32" cy="14" r="2"/><circle fill="white" cx="17" cy="32" r="2"/></svg></span>All fish</button>
      {groups.map(c=><button key={c.id} aria-pressed={selected===c} onClick={()=>update('category',c.slug)}><span><FishImage id={c.slug} src={c.imagePath||products.find(p=>belongs(p,c))?.imagePath} alt=""/></span>{c.nameEn}</button>)}
    </nav>}
    {(!searching||query)&&<div className="fish-tools">
      <strong aria-live="polite">{rows.length} {rows.length===1?'variety':'varieties'}</strong>
      <button onClick={()=>{setDraft(new URLSearchParams(params));setPanel('filter')}}><svg width="18" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true"><path d="M2 6h4m4 0h8M2 14h8m4 0h4"/><circle cx="8" cy="6" r="2"/><circle cx="12" cy="14" r="2"/></svg>Filters {chips.length>0&&<b>{chips.length}</b>}</button>
      <button onClick={()=>setPanel('sort')}><ArrowDown size={16}/>Sort</button>
    </div>}
    {chips.length>0&&<div className="fish-chips">{chips.map(k=><button key={k} onClick={()=>update(k,'')}>{labels[k]} ×</button>)}<button onClick={()=>apply(reset())}>Clear all</button></div>}
    {!searching&&<div className="fish-chips quick-budgets">{budgets.map(n=><button key={n} aria-pressed={params.get('under')===String(n)} onClick={()=>update('under',params.get('under')===String(n)?'':String(n))}>Under ₹{n}</button>)}</div>}
    {failure&&!choice&&<p role="alert">{failure}</p>}
    {loading?<div className="catch-grid">{[1,2,3,4].map(i=><div className="skeleton" key={i}/>)}</div>:error?<button onClick={reload}>Unable to load fish. Retry</button>:
      rows.length?<div className="catch-grid">{rows.map(card)}</div>:<div className="find-empty">
        <h2>Couldn’t find that fish</h2><p>Check your spelling or try another fish name.</p>
        <button onClick={()=>router.replace('/shop')}>Browse all fish</button>
        {suggestions.map(({p})=><Link key={p.id} to={'/product/'+p.slug}>{p.name}</Link>)}
      </div>}
    {panel&&<Overlay sheet title={panel==='sort'?'Sort fish':'Filters'} onClose={()=>setPanel(undefined)}>
      {panel==='sort'?<div className="fish-sort">{sorts.map(([id,label])=><button aria-pressed={sort===id} key={id} onClick={()=>{update('sort',id);setPanel(undefined)}}>{label}{sort===id&&' ✓'}</button>)}</div>:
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
    {variants&&!choice&&<Overlay sheet title={variants.name} onClose={()=>setVariants(undefined)}>
      {cartVariants.map(line=><div className="variant-row" key={line.id}><span>{weight(line.grams)} · {line.cut}<br/>{money(lineTotal(line))}</span>
        <button aria-label={'Decrease '+line.cut} onClick={()=>{commerce.change(line.id,line.qty-1);if(line.qty===1&&cartVariants.length===1)setVariants(undefined)}}>−</button>{line.qty}
        <button disabled={pending} aria-label={'Increase '+line.cut} onClick={()=>{if(!commerce.open){setVariants(undefined);commerce.selectLocation()}else void submit(variants,line.grams,line.cut,1)}}>+</button></div>)}
      {failure&&<p role="alert">{failure}</p>}
      {selectedLines?.length ? <button className="btn primary full" onClick={()=>{setVariants(undefined);open(selectedLines[0])}}>Add another portion</button> : <p>Out of stock</p>}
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
  const [orderOwner,setOrderOwner] = useState('')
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
  const headerVisibility = getHeaderVisibility(pathname, searchParams.get('complete') === '1')
  const home = pathname === '/'
  const shop = pathname === '/shop'
  const search = shop && searchParams.has('search')
  function openSearch() {
    if (shop) {
      try {sessionStorage.setItem('rojfresh:browse-y',String(window.scrollY))} catch {}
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
  useEffect(()=>{
    if(!shop || search) return
    const header = headerRef.current
    if(!header)return
    let last=window.scrollY
    const scroll=()=>{
      const y=window.scrollY
      if(y>110 && Math.abs(y-last)<10)return
      header.toggleAttribute('data-small',y>110 && y>last)
      header.toggleAttribute('data-away',y>110)
      last=y
    }
    window.addEventListener('scroll',scroll,{passive:true})
    return ()=>{
      window.removeEventListener('scroll',scroll)
      header.removeAttribute('data-small')
      header.removeAttribute('data-away')
    }
  },[shop,search])
  const mainRef = useRef<HTMLElement>(null)
  const router = useRouter()

  const loadCustomerSessionData = useCallback(async () => {
    const supabase = supabaseBrowser()
    if (!supabase) return
    const {
      data: { session },
    } = await supabase.auth.getSession()
    if (!session?.user) {
      setOrderOwner(''); setCustomerUser(null)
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
        setOrderOwner(session.user.id)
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
    if (!toast) return
    const timer = setTimeout(() => setToast(undefined), 2700)
    return () => clearTimeout(timer)
  }, [toast])

  useEffect(() => {
    if (window.location.hash)
      requestAnimationFrame(() => document.getElementById(window.location.hash.slice(1))?.scrollIntoView())
    
  }, [pathname, searchParams])

  const notify = (message: string) => setToast({ message, id: Date.now() })
  const deliveryCtx: LiveDeliveryContext = live.data.delivery
  const resolved = resolveLiveDestination(deliveryCtx, selection)
  const scheduleState = time ? computeLiveSchedule(deliveryCtx, time, resolved) : null
  const nextDate = scheduleState?.dates[0] ?? ''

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
  const cartSubtotal = cartLines.reduce((sum, line) => sum + lineTotal(line), 0)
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
    setOrderOwner(''); setCustomerUser(null)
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
      {headerVisibility.variant !== 'full' && !admin && (
        <MobileRouteHeader config={headerVisibility} checkout={isCheckout} count={count} onCart={() => setDrawer(true)} />
      )}
      {headerVisibility.variant === 'full' && !shop && (
        <ShoppingScrollBar key={pathname} headerRef={headerRef} count={count}
          onMenu={() => setMenu(true)} onSearch={openSearch} onCart={() => setDrawer(true)} />
      )}
      {isCheckout ? (
        <header ref={headerRef} className="site-head checkout-head" data-mobile-variant={headerVisibility.variant}>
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
      <header ref={headerRef} className="site-head" data-shop={shop} data-counter={home} data-mobile-variant={headerVisibility.variant}>

        <div className="wrap navigation">
          <button className="icon menu-toggle shrink-0" aria-label="Open navigation" aria-expanded={menu} aria-controls="mobile-site-menu" onClick={() => setMenu(true)}>
            <span className="hamburger-lines" aria-hidden="true"><span /><span /><span /></span>
          </button>
          <Brand />
          {shop && <button className="shop-lens" aria-label="Open fish search" onClick={openSearch}><TideSearch active={false}/></button>}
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
            {home ? <button className="counter-area" onClick={selectLocation}><MapPin size={16}/>{resolved ? resolved.area : selection ? 'Outside coverage · Change area' : 'Check delivery area'}</button> : shop ? <button className="shop-area" onClick={selectLocation}><MapPin size={18}/><span>{resolved?'Delivering to '+resolved.area:'Check delivery area'}{commerce.open&&<small>{dateLabel(commerce.date)} · {commerce.window}</small>}</span><ChevronDown size={16}/></button> : <HeaderLocationSelector selection={selection} resolved={resolved} open={selectLocation} />}

            <button className="header-search desktop-tool" aria-label="Search fish" onClick={openSearch}>
              <Search size={20} />
              <span>Search fish</span>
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
                      <strong>{customerProfile.fullName || 'RojFresh Customer'}</strong>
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
              data-cart-trigger
              aria-label={'Open cart, ' + count + ' items'}
              onClick={() => setDrawer(true)}
            >
              <ShoppingBag size={19} />
              {count > 0 && <span>{money(cartSubtotal)}</span>}
              {count > 0 && <b key={count} aria-hidden="true">{count}</b>}
            </button>
          </div>
          <button className="mobile-header-search" type="button" onClick={openSearch}>
            <Search size={19} aria-hidden="true" />
            <span>Search fish</span>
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
              <Landing tomorrow={!!resolved && !maintenance && !!scheduleState &&
                Date.parse(nextDate) - Date.parse(scheduleState.today) === 86_400_000} pickerOpen={locationPicker} refresh={live.reload} orders={customerUser?.id===orderOwner ? customerOrders : []} subtotal={cartSubtotal}
                products={allProducts}
                categories={live.data.categories}

                content={content}
                reviews={live.data.reviews}
                loading={live.loading}
                error={live.error}
                reload={() => void live.reload(false)}
                add={add}

                commerce={commerce}


                reviewsEnabled={live.data.featureFlags.reviewsEnabled}
              />
            ) : pathname === '/shop' ? (
              <Shop key={search ? 'search' : 'browse'} onSearch={openSearch} onCart={()=>setDrawer(true)} owner={customerUser?.id || 'guest'} refresh={live.reload} pickerOpen={locationPicker}
                products={allProducts}
                categories={live.data.categories}
                loading={live.loading}
                error={live.error}
                reload={() => void live.reload(false)}
                add={add}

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
                onReorder={ref => {
                  const matching = customerOrders.find(order => order.reference === ref)
                  if (matching?.items?.length) handleReorder(matching)
                  else notify('Original portions are unavailable. Choose fresh options in Shop.')
                }}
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
                  Back to RojFresh
                </Link>
              </section>
            )}
          </Suspense>
        </motion.div>
      </main>
      <OceanFreshFooter
        businessName={currentBrandText(live.data.delivery.operating.businessName || BRAND.name)}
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
      <Overlay
        title="Your Cart"
        side
        open={drawer}
        onClose={() => {
          setDrawer(false)
          requestAnimationFrame(() => Array.from(document.querySelectorAll<HTMLButtonElement>('[data-cart-trigger]'))
            .find(button => button.getClientRects().length > 0 && !button.closest('[inert]'))?.focus())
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
        <Overlay sheet title="Choose options" onClose={() => setQuick(undefined)}>
          <ProductDetail product={quick} commerce={commerce} add={add} />
        </Overlay>
      )}
      {menu && (
        <Overlay title="RojFresh" side onClose={() => setMenu(false)}>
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
      {!admin && (locationPicker || (!home && !shop && !selection && !dismissed)) && (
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
      {!admin && !isCheckout && !search && headerVisibility.variant !== 'minimal' && (
        <MobileBottomNavigation
          activePath={pathname || '/'}
          searching={search || ((home || pathname === '/shop') && !!searchParams.get('q')?.trim())}
          cartCount={home || pathname === '/cart' ? 0 : count}
          cartTotal={cartSubtotal}
          images={shop ? cartLines.slice(0,3).map(l=>(l.product as StorefrontProduct).imagePath).filter((src):src is string=>!!src) : []}
          onNavigate={path => router.push(path)}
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

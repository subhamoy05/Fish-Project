import { DeliveryLocationModal, HeaderLocationSelector } from './delivery-location'
import type { LocationChoice } from './delivery-location'
import { charge, defaults, resolveDestination, schedule, seedDelivery, zoneSettings } from './delivery'
import { useDemo, submitDemoOrder, updateDemoOrder } from './delivery-demo'
import type { OrderRequest, Zone } from './delivery'
import { lazy, Suspense, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { AdminAccess } from './admin-access'
import { Link, NavLink } from './components/shared/Link'
import { useParams, usePathname, useRouter, useSearchParams } from 'next/navigation'
import { motion, useReducedMotion } from 'framer-motion'
import { ArrowDown, ArrowLeft, ArrowRight, BadgeCheck, Camera, Check, ChevronRight, Clock3, Fish, Home, Leaf, Mail, MapPin, Minus, PackageCheck, Plus, Search, ShoppingBag, Star, Trash2, Truck, Waves } from 'lucide-react'
import { catalog, weights, cuts, money, weight, lineTotal, dateLabel, useStored, sampleOrders, statuses, defaultWindow } from './store'
import type { Line, Order, Product, Settings } from './store'
import { Overlay } from './ui'
import { groups, inGroup, shopLink } from './catalog'
import { CategoryLinks, CutArt, FishImage, Journey, OrderHistory, Reviews } from './experience'
import { Bookmark, ChevronDown, Heart, Menu, ShieldCheck, Scissors, UserRound } from 'lucide-react'
import { InteractiveWaterBackground } from './pond'
const Checkout = lazy(() => import('./checkout').then(module => ({ default: module.Checkout })))
const Confirmation = lazy(() => import('./checkout').then(module => ({ default: module.Confirmation })))
const Admin = lazy(() => import('./admin').then(module => ({ default: module.Admin })))

function Brand() {
  return <Link to="/" className="brand"><img src="/tazamachh.png" width={2172} height={724} alt="TazaMachh home. Order Today. Fresh Tomorrow."/></Link>
}
function DeliveryNote({ date, window = defaultWindow }: { date: string; window?: string }) {
  return <div className="delivery-note"><Truck size={19}/><div><strong>{dateLabel(date)}</strong><small>{window}</small></div></div>
}
function Counter({ value, set, name = 'Quantity' }: { value: number; set: (n: number) => void; name?: string }) {
  return <div className="counter"><button aria-label={'Decrease ' + name} disabled={value <= 1} onClick={() => set(value - 1)}><Minus size={14}/></button><output>{value}</output><button aria-label={'Increase ' + name} disabled={value >= 99} onClick={() => set(value + 1)}><Plus size={14}/></button></div>
}
type Add = (product: Product, grams: number, cut: string, qty: number) => void
type Commerce = { date: string; window: string; open: boolean; selectLocation: () => void; reason: string; zone?: Zone; saved: string[]; save: (id: string) => void; lines: Line[]; change: (id: string, qty: number) => void }
function ProductCard({ product, add, quick, commerce, available = true, initialGrams = 500, preferredCut = '' }: { product: Product; add: Add; quick: () => void; commerce: Commerce; available?: boolean; initialGrams?: number; preferredCut?: string }) {
  const [selection, setSelection] = useState<{ grams: number; defaultGrams: number }>()
  const grams = selection?.defaultGrams === initialGrams ? selection.grams : initialGrams
  const cut = preferredCut || cuts[0]
  const line = commerce.lines.find(item => item.product.id === product.id && item.product.price === product.price && item.grams === grams && item.cut === cut)
  const wished = commerce.saved.includes(product.id)
  return <motion.article className="product-card" layout="position" initial={{ opacity: 0, y: 8 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true }} transition={{ duration: .22 }}>
    <div className="product-photo"><Link to={'/product/' + product.id} aria-label={product.name + ' details'}><FishImage id={product.id} alt={product.name + ' on ice'}/></Link><span className="fresh"><Leaf size={12}/>{available ? 'Market fresh' : 'Sold out'}</span><div className="photo-actions"><button className="icon quick" aria-pressed={wished} onClick={() => commerce.save(product.id)} aria-label={'Save ' + product.name}><Heart size={17} fill={wished ? 'currentColor' : 'none'}/></button><button className="icon quick" onClick={quick} aria-label={'Quick view ' + product.name}><Search size={17}/></button></div></div>
    <div className="product-body"><div className="product-name"><Link to={'/product/' + product.id}>{product.name}</Link><span lang="bn">{product.bn}</span></div>
      <div className="price">{money(product.price)} <small>/ kg · Demo</small></div>
      <span className="card-delivery"><Truck size={14}/>{available && commerce.open ? dateLabel(commerce.date) : 'Ordering unavailable'}</span>
      <div className="card-action"><select aria-label={product.name + ' weight'} value={grams} onChange={e => setSelection({ grams: +e.target.value, defaultGrams: initialGrams })}>{weights.map(g => <option key={g} value={g}>{weight(g)}</option>)}</select>
      {!commerce.open && available ? <button className="btn secondary" onClick={commerce.selectLocation}>Choose Location</button> : line ? <Counter value={line.qty} set={n => commerce.change(line.id, n)} name={product.name + ' quantity'}/> : <button className="btn primary" disabled={!commerce.open || !available} onClick={() => add(product, grams, cut, 1)}><Plus size={15}/> Add to Cart</button>}</div>
      <small className="portion-price">{money(lineTotal({ id: '', product, grams, cut, qty: line?.qty ?? 1 }))}{line ? ' in cart' : ' per portion'}{preferredCut ? ' · ' + cut : ''}</small>
    </div>
  </motion.article>
}
function ProductDetail({ product, commerce, available, add }: { product: Product; commerce: Commerce; available: boolean; add: Add }) {
  const [grams, setGrams] = useState(500)
  const [cut, setCut] = useState(cuts[0])
  const [qty, setQty] = useState(1)
  const [detail, setDetail] = useState(false)
  const [zoom, setZoom] = useState(false)
  return <div className="product-detail"><div className="product-gallery"><button className={'gallery-main' + (zoom ? ' zoomed' : '')} aria-label={zoom ? 'Zoom out' : 'Zoom in'} aria-pressed={zoom} onClick={() => setZoom(!zoom)}><FishImage key={String(detail)} id={product.id} detail={detail} alt={product.name + (detail ? ' close-up' : ' on ice')} eager/><span><Search size={18}/></span></button><div className="gallery-thumbs">{[false,true].map(close => <button key={String(close)} aria-label={close ? 'Close-up' : 'Full view'} aria-pressed={close === detail} onClick={() => {setDetail(close); setZoom(false)}}><FishImage id={product.id} detail={close} alt=""/></button>)}</div></div><div className="detail-copy"><span className="eyebrow">{product.category} · {available ? 'Market fresh' : 'Sold out'}</span><h2>{product.name} <small lang="bn">{product.bn}</small></h2><p>{product.note}</p><div className="price">{money(product.price)} <small>/ kg · Demo price</small></div>
  <fieldset className="field"><legend>Weight before cleaning</legend><div className="pills">{weights.map(g => <button className={grams === g ? 'selected' : ''} aria-pressed={grams === g} key={g} onClick={() => setGrams(g)}>{weight(g)}</button>)}</div></fieldset>
  <fieldset className="field"><legend>Preparation</legend><div className="cut-options">{cuts.map(c => <button key={c} aria-pressed={c === cut} onClick={() => setCut(c)}><CutArt cut={c}/>{c}</button>)}</div></fieldset>
  <div className="field"><span>Quantity</span><Counter value={qty} set={setQty}/></div>
  {commerce.date ? <DeliveryNote date={commerce.date} window={commerce.window}/> : <p className="notice">{commerce.reason}</p>}
  <div className="purchase-action">{available && !commerce.open ? <button className="btn primary full" onClick={commerce.selectLocation}><MapPin size={17}/> Choose Delivery Location</button> : <button className="btn primary full" disabled={!commerce.open || !available} onClick={() => add(product, grams, cut, qty)}><ShoppingBag size={18}/> {available && commerce.open ? 'Add to Cart · ' + money(lineTotal({ id: '', product, grams, cut, qty })) : available ? 'Store temporarily closed' : 'Sold out'}</button>}</div>
  </div></div>
}
function ProductPage({ products, commerce, unavailable, add, quick }: { products: Product[]; commerce: Commerce; unavailable: Record<string,boolean>; add: Add; quick: (p: Product) => void }) {
  const { id } = useParams<{ id: string }>()
  const product = products.find(p => p.id === id)
  const related = products.filter(p => p.id !== id).sort((a,b) => Number(b.category === product?.category) - Number(a.category === product?.category)).slice(0,4)
  return <section className="wrap page product-page"><Link className="text-link back" to="/shop"><ArrowLeft size={17}/> Back to the catch</Link>{product ? <><h1 className="sr-only">{product.name}</h1><ProductDetail key={id} product={product} commerce={commerce} available={unavailable[product.id] !== false} add={add}/><section className="section"><h2>You might also like</h2><div className="product-grid">{related.map(p => <ProductCard key={p.id} product={p} commerce={commerce} available={unavailable[p.id] !== false} add={add} quick={() => quick(p)}/>)}</div></section></> : <h1>Fish unavailable</h1>}</section>
}
function Countdown({ remaining, cutoff }: { remaining: number; cutoff: string }) {
  const units = [[Math.floor(remaining / 3600), 'HRS'], [Math.floor(remaining / 60) % 60, 'MIN'], [remaining % 60, 'SEC']] as const
  const [h, m] = cutoff.split(':').map(Number)
  const cutoffLabel = (h % 12 || 12) + (m ? ':' + String(m).padStart(2,'0') : '') + (h < 12 ? ' AM' : ' PM')
  return <div className="countdown"><div className="count-label"><span><Clock3 size={19}/></span><div><strong>Time left to order</strong><small>Daily cutoff {cutoffLabel} IST</small></div></div><div className="digits" aria-label="Order cutoff countdown">{units.map(([number, label]) => <div key={label}><b>{String(number).padStart(2, '0')}</b><small>{label}</small></div>)}</div></div>
}
const faqs = [
  ['When will my order arrive?', 'Order before the daily cutoff for the next morning. At or after close of ordering, delivery moves two calendar days out. Your exact date is shown at checkout.'],
  ['Can I choose how my fish is cut?', 'Yes. Choose Whole Fish, Curry Cut, Cleaned Fish or Fry Cut in the product details.'],
  ['How much does delivery cost?', 'The delivery fee is shown in your cart. Orders of ₹999 or more qualify for free delivery in this demo.'],
  ['How do I pay?', 'Choose Cash on Delivery or simulated UPI at checkout. All orders and payments on this site are for demonstration.'],
]
function Landing({ products, add, quick, commerce, settings, remaining }: { products: Product[]; add: Add; quick: (p: Product) => void; commerce: Commerce; settings: Settings; remaining: number }) {
  const reduce = useReducedMotion()
  return <>
    <InteractiveWaterBackground>
    <section className="hero wrap">
      <motion.div className="hero-copy" initial={reduce ? false : { opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: .5 }}>
        <div className="hero-kicker"><span/> MARKET FRESH · KOLKATA</div>
        <h1>Today&apos;s Order.<br/><em>Tomorrow&apos;s Freshness.</em></h1>
        <p>Discover premium fresh fish, carefully cleaned, expertly prepared and delivered to your doorstep the next morning.</p>
        <div className="hero-actions"><Link className="btn primary" to="/shop">Shop Today&apos;s Catch <ArrowRight size={18}/></Link><Link className="btn secondary" to="/#categories">Explore Fish <ArrowDown size={16}/></Link></div>
        <div className="hero-window"><Truck size={19}/><span>Next delivery <strong>{commerce.date ? dateLabel(commerce.date) : 'Choose location'}</strong><small>{commerce.window}</small></span></div>
      </motion.div>
      <Link className="pond-scroll" to="/#categories" aria-label="Scroll to fish categories"><ChevronDown size={22} aria-hidden="true"/></Link>
    </section>
    </InteractiveWaterBackground>
    <section className="trust" aria-label="What to expect"><div className="wrap trust-grid">{[[Fish,'Freshly Sourced'],[BadgeCheck,'Hygienically Cleaned'],[Scissors,'Custom Cutting'],[Truck,'Morning Delivery'],[ShieldCheck,'Demo Checkout']].map(([Icon,label]) => { const Symbol = Icon as typeof Fish; return <div key={String(label)}><Symbol size={19}/><b>{String(label)}</b></div> })}</div></section>
    <section id="categories" className="wrap section"><div className="section-head"><div><span className="eyebrow"><Waves size={17}/> The fish counter</span><h2>Find your favorite</h2></div><Link className="text-link" to="/shop">Shop all fish <ArrowRight size={17}/></Link></div><CategoryLinks/></section>
    <section id="cutoff" className="wrap"><div className="cutoff-band"><div><span className="eyebrow"><Clock3 size={16}/>{commerce.open ? 'Orders open' : 'Check delivery availability'}</span><h2>Plan your morning catch.</h2><p>{commerce.date ? 'Next available delivery · ' + dateLabel(commerce.date) + ' · ' + commerce.window : commerce.reason}</p></div><Countdown remaining={remaining} cutoff={settings.cutoff}/><Link className="btn light" to="/shop">{commerce.open ? 'Order Now' : 'Browse fish'} <ArrowRight size={17}/></Link></div></section>
    <section id="catch" className="wrap section"><div className="section-head"><div><span className="eyebrow"><Fish size={17}/> The market edit</span><h2>Today&apos;s Catch</h2><p>Fresh favorites for your next meal.</p></div><Link className="text-link" to="/shop">View all fish <ArrowRight size={17}/></Link></div><div className="product-grid">{products.slice(0,4).map(p => <ProductCard key={p.id} product={p} add={add} quick={() => quick(p)} commerce={commerce}/>)}</div></section>
    <Journey/>
    <section className="wrap section premium-section"><div><span className="eyebrow">Premium Selection</span><h2>The fish worth planning a meal around.</h2><p>Discover rich Hilsa, delicate Bhetki and silver Pomfret. Choose the cut that suits your recipe.</p><Link className="btn light" to={shopLink('Premium Fish')}>Explore premium fish <ArrowRight size={17}/></Link></div><FishImage id="hilsa" alt="Whole silver Hilsa on ice"/></section>
    <section className="wrap"><div className="offer"><div><span className="eyebrow">Demo Offer</span><h2>{commerce.zone?.fee === 0 ? 'Free delivery in ' + commerce.zone.name : commerce.zone?.freeAt != null ? 'Free delivery on orders ' + money(commerce.zone.freeAt) + '+' : 'See delivery offers for your area'}</h2><p>Delivery charges are visible before you place your order.</p></div><Link to="/shop" className="btn primary">Shop the catch <ArrowRight size={17}/></Link></div></section>
    <section id="about" className="wrap section why"><span className="eyebrow">Why TazaMachh</span><h2>Good fish starts at the market.</h2><p>TazaMachh brings the rhythm of the Bengali fish market to your kitchen. Order the amount you need, pick your preparation, and see exactly when your fish is due to arrive.</p><div className="why-points"><span><Leaf size={19}/> Daily market sourcing</span><span><Scissors size={19}/> Prepared to order</span><span><Truck size={19}/> Clear delivery windows</span></div></section>
    <Reviews/>
    <section id="faq" className="wrap section faq centered"><span className="eyebrow">Customer Help</span><h2>Frequently Asked Questions</h2>{faqs.map(([q,a],i) => <details key={q}><summary>{q}<Plus size={17}/></summary><p>{i === 2 ? 'Delivery fees, minimum order amounts and free delivery thresholds depend on your selected zone. Your cart shows the charge before checkout.' : a}</p></details>)}</section>
  </>
}

const sorting = [['featured','Recommended'],['low','Price low to high'],['high','Price high to low'],['popular','Popularity']]
function Shop({ products, quick, add, commerce, unavailable }: { products: Product[]; quick: (p: Product) => void; add: Add; commerce: Commerce; unavailable: Record<string,boolean> }) {
  const params = useSearchParams()
  const router = useRouter()
  const pathname = usePathname()
  const [panel, setPanel] = useState<'filter'|'sort'>()
  const category = params.get('category') || 'All Fish'
  const query = params.get('q') || ''
  const sort = params.get('sort') || 'featured'
  const rawWeight = Number(params.get('weight'))
  const selectedWeight = weights.includes(rawWeight) ? rawWeight : 500
  const rawCut = params.get('cut') || ''
  const selectedCut = cuts.includes(rawCut) ? rawCut : category === 'Ready-to-Cook' ? 'Curry Cut' : ''
  const update = (key: string, value: string) => {
    const next = new URLSearchParams(params.toString())
    if (value) next.set(key,value); else next.delete(key)
    router.replace(pathname + (next.toString() ? '?' + next.toString() : ''))
  }
  const reset = () => router.replace(pathname)
  const filtered = products.filter(p => inGroup(p,category) &&
    (p.name + ' ' + p.bn).toLowerCase().includes(query.trim().toLowerCase()) &&
    (!params.get('min') || p.price >= Number(params.get('min'))) &&
    (!params.get('max') || p.price <= Number(params.get('max'))) &&
    (!params.get('availability') || (params.get('availability') === 'in') === (unavailable[p.id] !== false)) &&
    (!params.has('saved') || commerce.saved.includes(p.id)))
  const popularity = ['hilsa','rohu','prawns','bhetki','katla','pomfret','tangra','pabda']
  if (sort !== 'featured') filtered.sort((a,b) => sort === 'low' ? a.price-b.price : sort === 'high' ? b.price-a.price : popularity.indexOf(a.id)-popularity.indexOf(b.id))
  const filters = () => <>
    <div className="range-fields"><label className="field">Min ₹/kg<input type="number" min="0" value={params.get('min') ?? ''} placeholder="0" onChange={e => update('min',e.target.value)}/></label><label className="field">Max ₹/kg<input type="number" min="0" value={params.get('max') ?? ''} placeholder="Any" onChange={e => update('max',e.target.value)}/></label></div>
    <label className="field">Availability<select value={params.get('availability') ?? ''} onChange={e => update('availability',e.target.value)}><option value="">All products</option><option value="in">In stock</option><option value="out">Sold out</option></select></label>
    <label className="field">Preferred weight<select value={params.get('weight') ?? ''} onChange={e => update('weight',e.target.value)}><option value="">Any weight</option>{weights.map(g => <option key={g} value={g}>{weight(g)}</option>)}</select></label>
    <label className="field">Cutting preference<select value={selectedCut} onChange={e => update('cut',e.target.value)}><option value="">Any preparation</option>{cuts.map(cut => <option key={cut}>{cut}</option>)}</select></label>
    <label className="toggle"><input type="checkbox" checked={params.has('saved')} onChange={e => update('saved',e.target.checked ? '1' : '')}/>Saved fish only</label>
  </>
  const sortControl = () => <select aria-label="Sort fish" value={sort} onChange={e => update('sort',e.target.value)}>{sorting.map(([id,label]) => <option key={id} value={id}>{label}</option>)}</select>
  const chips = [['category',category],['min','From ₹' + params.get('min')],['max','Up to ₹' + params.get('max')],['availability',params.get('availability') === 'in' ? 'In stock' : 'Sold out'],['weight',weight(selectedWeight)],['cut',selectedCut],['saved','Saved fish']].filter(([key]) => params.has(key))
  return <div className="shop-page"><div className="shop-mast"><section className="wrap"><nav className="breadcrumb" aria-label="Breadcrumb"><Link to="/">Home</Link><ChevronRight size={14}/><span>Shop Fish</span></nav><span className="eyebrow"><Fish size={16}/> The fresh fish counter</span><h1>{category === 'All Fish' ? "Shop Today's Catch" : category}</h1><p>Choose your fish, portion and preparation. Prices shown are demo prices.</p></section></div>
    <section className="wrap shop-content"><div className="shop-sticky"><div className="pills category-pills">{['All Fish',...groups.map(g => g.name)].map(name => <button className={category === name ? 'selected' : ''} aria-pressed={category === name} onClick={() => update('category',name === 'All Fish' ? '' : name)} key={name}>{name}</button>)}</div>
    <div className="shop-search"><label><Search size={17}/><input type="search" aria-label="Search fish" placeholder="Search fish in English or Bengali" value={query} onChange={e => update('q',e.target.value)}/></label><div className="desktop-sort">{sortControl()}</div><div className="mobile-filters"><button className="btn secondary" onClick={() => setPanel('filter')}>Filters</button><button className="btn secondary" onClick={() => setPanel('sort')}>Sort</button></div></div></div>
    <div className="shop-layout"><aside className="summary shop-filters"><h2>Filters</h2>{filters()}<button className="text-link" onClick={reset}>Reset filters</button></aside><div className="shop-results"><div className="result-bar"><p role="status">{filtered.length + (filtered.length === 1 ? ' fish variety' : ' fish varieties')}</p><div className="pills">{chips.map(([key,label]) => <button key={key} onClick={() => update(key,'')} aria-label={'Remove ' + label + ' filter'}>{label} ×</button>)}</div></div>
    {filtered.length ? <div className="product-grid">{filtered.map(p => <ProductCard key={p.id} product={p} add={add} quick={() => quick(p)} commerce={commerce} available={unavailable[p.id] !== false} initialGrams={selectedWeight} preferredCut={selectedCut}/>)}</div> : <div className="empty"><Fish/><h2>No fish found</h2><p>Try another name or reset your filters.</p><button className="btn secondary" onClick={reset}>Reset filters</button></div>}</div></div>
    {panel && <Overlay title={panel === 'filter' ? 'Filter fish' : 'Sort fish'} onClose={() => setPanel(undefined)} sheet>{panel === 'filter' ? filters() : sortControl()}<button className="btn primary full" onClick={() => setPanel(undefined)}>Show {filtered.length} {filtered.length === 1 ? 'result' : 'results'}</button></Overlay>}
  </section></div>
}

function CartContents({ lines, commerce, zone, change, close, drawer }: { lines: Line[]; commerce: Commerce; zone?: Zone; change: (id: string, qty: number) => void; close?: () => void; drawer?: boolean }) {
  const {amount,fee,total,minimumRemaining,savings} = charge(lines,zone)
  const threshold = zone?.fee ? zone.freeAt : null
  const select = () => {close?.();commerce.selectLocation()}
  if (!lines.length) return <div className="empty"><ShoppingBag/><h2>Your cart is empty</h2><p>Find something fresh for your next meal.</p><Link className="btn primary" to="/shop" onClick={close}>Shop today’s catch</Link></div>
  return <div className={drawer ? 'cart-layout in-drawer' : 'cart-layout'}><div className="cart-lines">{lines.map(line => <article key={line.id}><FishImage id={line.product.id} alt=""/><div className="cart-info"><Link to={'/product/' + line.product.id} onClick={close}><strong>{line.product.name}</strong></Link><small>{weight(line.grams)} · {line.cut}</small><Counter value={line.qty} set={n => change(line.id, n)} name={line.product.name + ' quantity'}/></div><div className="line-price"><motion.strong key={line.qty} initial={{ opacity: .65 }} animate={{ opacity: 1 }}>{money(lineTotal(line))}</motion.strong><button className="icon" aria-label={'Remove ' + line.product.name} onClick={() => change(line.id,0)}><Trash2 size={17}/></button></div></article>)}</div>
    <aside className="summary"><h2>Order Summary</h2>{commerce.date ? <DeliveryNote date={commerce.date} window={commerce.window}/> : <p className="notice">{commerce.reason}</p>}{threshold && <div className="free-delivery-progress"><p>{amount >= threshold ? 'Free delivery unlocked' : 'Add ' + money(threshold - amount) + ' more to unlock free delivery.'}</p><progress value={Math.min(amount,threshold)} max={threshold} aria-label="Free delivery progress"/></div>}<dl><div><dt>Subtotal</dt><dd>{money(amount)}</dd></div><div><dt>Delivery</dt><dd>{zone ? fee ? money(fee) : 'Free' : 'Select location'}</dd></div>{savings > 0 && <div><dt>Free delivery savings</dt><dd>{money(savings)}</dd></div>}<div className="grand"><dt>{zone ? 'Grand total' : 'Subtotal before delivery'}</dt><dd>{money(total)}</dd></div></dl>{minimumRemaining > 0 && <p className="notice">Add {money(minimumRemaining)} to reach the minimum order.</p>}{commerce.open && !minimumRemaining ? <Link className="btn primary full" to="/checkout" onClick={close}>Proceed to Checkout <ArrowRight size={17}/></Link> : !commerce.open ? <button className="btn primary full" onClick={select}>Choose Delivery Location</button> : <Link className="btn secondary full" to="/shop" onClick={close}>Continue Shopping</Link>}{drawer && <Link className="btn secondary full" to="/cart" onClick={close}>View full cart</Link>}</aside></div>
}

function Footer() {
  return <footer><div className="wrap footer-grid"><div><Brand/><p>Market-fresh fish, prepared with care and delivered by morning.</p></div><div><h3>Explore</h3><Link to="/shop">Shop the catch</Link><Link to="/#how">How it works</Link><Link to="/#about">About TazaMachh</Link><Link to="/#cutoff">Delivery information</Link><Link to="/#faq">Delivery & payment FAQ</Link></div><div><h3>Contact</h3><a href="mailto:hello@freshcatch.example"><Mail size={17}/> hello@freshcatch.example</a><span><MapPin size={17}/> Kolkata, West Bengal</span><a href="https://www.instagram.com/" target="_blank" rel="noreferrer"><Camera size={17}/> Instagram</a></div><div><h3>Demo</h3><Link to="/admin">Admin dashboard <ChevronRight size={15}/></Link><small>Sample prices and orders. Simulated payments.</small></div></div><div className="wrap copyright">© {new Date().getFullYear()} TazaMachh</div></footer>
}
export function App() {
  const [lines, setLines] = useStored<Line[]>('cart', [])
  const [initialOrders] = useState(sampleOrders)
  const [orders] = useDemo<Order[]>('orders', initialOrders)
  const [settings, setSettings] = useDemo<Settings>('settings', defaults)
  const [prices, setPrices] = useDemo<Record<string, number>>('prices', {})
  const [availability, setAvailability] = useDemo<Record<string, boolean>>('availability', {})
  const [time, setTime] = useState(() => new Date(0))
  const [drawer, setDrawer] = useState(false)
  const [quick, setQuick] = useState<Product>()
  const [search, setSearch] = useState(false)
  const [menu, setMenu] = useState(false)
  const [account, setAccount] = useState(false)
  const [locationPicker, setLocationPicker] = useState(false)
  const [seed] = useState(seedDelivery)
  const [config,setConfig] = useDemo('delivery-config',seed)
  const [selection,setSelection] = useDemo<LocationChoice>('delivery-location',null)
  const [dismissed,setDismissed] = useState(false)
  const [saved, setSaved] = useStored<string[]>('wishlist', [])
  const [mega, setMega] = useState(false)
  const [toast, setToast] = useState<{ message: string; id: number }>()
  const pathname = usePathname()
  const searchParams = useSearchParams()
  const home = pathname === '/'
  const headerRef = useRef<HTMLElement>(null)
  const mainRef = useRef<HTMLElement>(null)
  const router = useRouter()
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
    // eslint-disable-next-line react-hooks/set-state-in-effect -- browser-only session state is loaded after hydration.
    setDismissed(window.sessionStorage.getItem('freshcatch:location-dismissed') === 'yes')
    setTime(new Date())
    const timer = setInterval(() => setTime(new Date()), 1000)
    return () => clearInterval(timer)
  }, [])
  useEffect(() => {
    if (!toast) return
    const timer = setTimeout(() => setToast(undefined), 2700)
    return () => clearTimeout(timer)
  }, [toast])
  useEffect(() => {
    if (window.location.hash) requestAnimationFrame(() => document.getElementById(window.location.hash.slice(1))?.scrollIntoView())
    else globalThis.window.scrollTo(0, 0)
  }, [pathname, searchParams])
  const notify = (message: string) => setToast({ message, id: Date.now() })
  const destination = selection && 'zoneId' in selection ? selection : null
  const resolved = resolveDestination(config,destination)
  const date = schedule(config,settings,orders,time,resolved)
  const nextDate = date.dates[0] ?? ''
  const isTomorrow = Date.parse(nextDate) - Date.parse(date.today) === 86_400_000
  const selectLocation = () => {setDrawer(false);setQuick(undefined);setLocationPicker(true)}
  const dismissLocation = () => {setLocationPicker(false);setDismissed(true);window.sessionStorage.setItem('freshcatch:location-dismissed','yes')}
  const allProducts = catalog.map(product => ({ ...product, price: prices[product.id] ?? product.price }))
  const products = allProducts.filter(product => availability[product.id] !== false)
  const cartLines = lines.map(line => ({ ...line,product:allProducts.find(product => product.id === line.product.id) ?? line.product }))
  const count = lines.reduce((sum, line) => sum + line.qty, 0)
  const add: Add = (product, grams, cut, qty) => {
    if (!nextDate || availability[product.id] === false) return
    const id = lines.find(line => line.product.id === product.id && line.grams === grams && line.cut === cut)?.id ?? [product.id, product.price, grams, cut].join('|')
    setLines(previous => previous.some(line => line.id === id) ? previous.map(line => line.id === id ? { ...line, qty: Math.min(99, line.qty + qty) } : line) : [...previous, { id, product, grams, cut, qty }])
    notify(product.name + ' added to your cart')
    if (quick) setQuick(undefined)
  }
  const change = (id: string, qty: number) => setLines(previous => qty > 0 ? previous.map(line => line.id === id ? { ...line, qty } : line) : previous.filter(line => line.id !== id))
  const commerce: Commerce = { date: nextDate, window: date.window, open: !!nextDate, reason: date.reason, selectLocation, zone:resolved?.zone, saved, save: id => setSaved(previous => previous.includes(id) ? previous.filter(item => item !== id) : [...previous,id]), lines:cartLines, change }
  const admin = pathname === '/admin'
  const deliveryBanner = !admin && selection && (!resolved || !nextDate) && <div className="delivery-banner"><span>{resolved ? date.reason : 'Delivery is currently unavailable at your selected location.'}</span><button className="text-link" onClick={selectLocation}>Change Location</button></div>
  return <>
    <a href="#main" className="skip">Skip to content</a>
    <header ref={headerRef} className={home ? "site-head immersive-head" : "site-head"}><div className="announcement"><Truck size={15}/><span>Order Today <b>•</b> {isTomorrow ? 'Fresh Delivery Tomorrow Morning' : 'Next Available Morning Delivery'}</span><Link className="announcement-status" to="/#cutoff"><span/>{nextDate ? dateLabel(nextDate) : settings.open ? 'Check availability' : 'Store closed'}</Link><span className="announcement-timer" aria-label="Time until cutoff">{[Math.floor(date.remaining / 3600), Math.floor(date.remaining / 60) % 60, date.remaining % 60].map(n => String(n).padStart(2,'0')).join(':')}</span></div>
    <div className="wrap navigation"><button className="icon menu-toggle" aria-label="Open navigation" onClick={() => setMenu(true)}><Menu size={22}/></button><Brand/>
    <nav aria-label="Main navigation"><NavLink end to="/">Home</NavLink><NavLink to="/shop">Shop Fish</NavLink><button onClick={() => setMega(!mega)} aria-expanded={mega} aria-controls={mega ? 'category-menu' : undefined}>Categories <ChevronDown size={14}/></button><Link to="/#how">How It Works</Link><Link to="/#about">About Us</Link></nav>
    <div className="header-tools"><HeaderLocationSelector selection={selection} resolved={resolved} open={selectLocation}/><button className="icon desktop-tool" aria-label="Search" onClick={() => setSearch(true)}><Search size={20}/></button><button className="icon desktop-tool" aria-label="Account" onClick={() => setAccount(true)}><UserRound size={20}/></button><button className="cart-button" aria-label={'Open cart, ' + count + ' items'} onClick={() => setDrawer(true)}><ShoppingBag size={19}/><b>{count}</b></button></div></div>
    {mega && <div className="mega-menu" id="category-menu" onKeyDown={e => { if (e.key === 'Escape') { setMega(false); document.querySelector<HTMLElement>('.navigation nav button')?.focus() } }} onClick={() => setMega(false)}><div className="wrap"><CategoryLinks menu/></div></div>}{home && deliveryBanner}</header>
    {!home && deliveryBanner}
    <main id="main" ref={mainRef} className={home ? "immersive-main" : undefined}><motion.div key={pathname} initial={home ? false : { opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: .22 }}><Suspense fallback={<div className="wrap page" role="status"><div className="skeleton"/>Loading…</div>}>{home ? <Landing products={products} add={add} quick={setQuick} commerce={commerce} settings={zoneSettings(settings,resolved?.zone)} remaining={date.remaining}/> : pathname === '/shop' ? <Shop products={allProducts} add={add} quick={setQuick} commerce={commerce} unavailable={availability}/> : pathname.startsWith('/product/') ? <ProductPage products={allProducts} commerce={commerce} unavailable={availability} add={add} quick={setQuick}/> : pathname === '/cart' ? <section className="wrap page"><Link to="/shop" className="text-link back"><ArrowLeft size={17}/> Continue shopping</Link><h1>Your Cart</h1><CartContents lines={cartLines} commerce={commerce} zone={resolved?.zone} change={change}/></section> : pathname === '/checkout' ? <Checkout lines={cartLines} config={config} settings={settings} orders={orders} destination={destination} time={time} changeLocation={selectLocation} place={async (request: OrderRequest) => { const result = await submitDemoOrder(request); if ('order' in result) {setLines([]);router.push('/order/' + result.order.ref);return undefined} return result.error }}/> : pathname === '/orders' ? <OrderHistory orders={orders.filter(order => !order.sample)}/> : pathname.startsWith('/order/') ? <Confirmation orders={orders}/> : pathname === '/admin' ? <Admin products={allProducts} orders={orders} settings={settings} setting={setSettings} availability={availability} toggle={id => setAvailability(previous => ({ ...previous, [id]: previous[id] === false }))} reprice={(id, price) => { setPrices(previous => ({ ...previous, [id]: price })); notify('Demo price saved') }} updateOrder={(ref, status) => { if (!statuses.includes(status)) return; if (status === 'Cancelled') {const reason = globalThis.window.prompt('Enter a cancellation reason'); if (!reason?.trim()) return; void updateDemoOrder(ref,status,reason.trim());return} void updateDemoOrder(ref,status) }} time={time} notify={notify} deliveryConfig={config} setDeliveryConfig={setConfig}/> : <section className="wrap page"><h1>Page not found</h1><Link className="btn primary" to="/">Back to TazaMachh</Link></section>}</Suspense></motion.div></main>
    <Footer/>
    {!admin && <nav className="mobile-nav" aria-label="Mobile navigation"><NavLink end to="/"><Home size={19}/>Home</NavLink><NavLink to="/shop"><Fish size={19}/>Shop</NavLink><button onClick={() => setSearch(true)}><Search size={19}/>Search</button><NavLink to="/orders"><PackageCheck size={19}/>Orders</NavLink><NavLink to="/cart"><ShoppingBag size={19}/>Cart ({count})</NavLink></nav>}
    <Overlay title="Your Cart" side open={drawer} onClose={() => {setDrawer(false); requestAnimationFrame(() => document.querySelector<HTMLButtonElement>('.cart-button')?.focus()) }}><CartContents lines={cartLines} commerce={commerce} zone={resolved?.zone} change={change} close={() => setDrawer(false)} drawer/></Overlay>
    {quick && <Overlay title="Quick View" onClose={() => setQuick(undefined)}><ProductDetail product={quick} commerce={commerce} available={availability[quick.id] !== false} add={add}/></Overlay>}
    {search && <Overlay title="Find your fish" onClose={() => setSearch(false)}><form className="search-form" onSubmit={e => { e.preventDefault(); const q = new FormData(e.currentTarget).get('q'); setSearch(false); router.push('/shop?q=' + encodeURIComponent(String(q))) }}><label className="field">Search by English or Bengali name<input type="search" name="q" placeholder="Try Rohu or রুই" autoFocus/></label><button className="btn primary"><Search size={18}/> Search</button></form></Overlay>}
    {menu && <Overlay title="TazaMachh" side onClose={() => setMenu(false)}><nav className="mobile-menu" aria-label="Site navigation">{[['/','Home'],['/shop','Shop Fish'],['/#categories','Categories'],['/#how','How It Works'],['/#about','About Us'],['/orders','Orders'],['/shop?saved=1','Saved fish']].map(([path,label]) => <Link key={path} to={path} onClick={() => setMenu(false)}>{label}<ArrowRight size={16}/></Link>)}</nav></Overlay>}
    {account && <Overlay title="Your TazaMachh" onClose={() => setAccount(false)}><p>Your orders and saved fish are available in this browser.</p><div className="form-actions"><Link to="/orders" className="btn primary" onClick={() => setAccount(false)}><PackageCheck size={17}/> Orders</Link><Link to="/shop?saved=1" className="btn secondary" onClick={() => setAccount(false)}><Bookmark size={17}/> Saved fish</Link></div></Overlay>}
    {!admin && (locationPicker || (!selection && !dismissed)) && <DeliveryLocationModal open close={dismissLocation} selection={selection} confirm={choice => {setSelection(choice);dismissLocation()}} config={config} settings={settings} orders={orders} time={time}/>}
    {toast && <motion.div className="toast" role="status" key={toast.id} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}><PackageCheck size={20}/>{toast.message}</motion.div>}
  </>
}

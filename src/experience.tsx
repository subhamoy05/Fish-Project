import { useState } from 'react'
import { Link } from './components/shared/Link'
import { AnimatePresence, motion } from 'framer-motion'
import { ArrowLeft, ArrowRight, Fish, Leaf, PackageCheck, Scissors, ShoppingBag, Snowflake, Star, Truck, Waves } from 'lucide-react'
import { groups, photo, shopLink } from './catalog'
import { dateLabel, money } from './store'
import type { Order } from './store'

export function FishImage({ id, alt, detail = false, eager = false }: { id: string; alt: string; detail?: boolean; eager?: boolean }) {
  const [failed, setFailed] = useState(false)
  if (failed) return <span className="image-unavailable" role={alt ? 'img' : undefined} aria-label={alt ? alt + ' (image unavailable)' : undefined}><Fish aria-hidden="true"/></span>
  return <img className="fish-image" src={photo(id, detail)} alt={alt} loading={eager ? 'eager' : 'lazy'} decoding="async" onError={() => setFailed(true)}/>
}

export function CategoryLinks({ active, menu = false }: { active?: string; menu?: boolean }) {
  return <div className={menu ? 'mega-grid' : 'category-editorial'}>{groups.map(group => (
    <Link to={shopLink(group.name)} key={group.name} aria-current={active === group.name ? 'page' : undefined}>
      <FishImage id={group.photo} alt=""/>
      <span>{group.name}</span><ArrowRight aria-hidden="true" size={15}/>
    </Link>
  ))}</div>
}

const journey = [
  [ShoppingBag, 'Order Today', 'Choose your fish, weight and preferred cut.'],
  [Fish, 'Freshly Sourced', 'We select your fish at the market.'],
  [Snowflake, 'Cleaned and Packed', 'Your order is prepared to your preference and packed chilled.'],
  [Truck, 'Delivered Tomorrow Morning', 'Find your confirmed delivery date and window at checkout.'],
] as const
export function Journey() {
  return <section id="how" className="wrap section journey"><div className="journey-photo"><FishImage id="market" alt="Fresh fish arranged on crushed ice at the market"/></div><div>
    <span className="eyebrow"><Waves size={16}/> The Freshness Journey</span><h2>From the Market<br/>to Your Morning.</h2>
    <ol>{journey.map(([Icon,title,copy], index) => <motion.li key={title} initial={{ opacity: 0, y: 12 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true }} transition={{ duration: .45, delay: index * .06 }}><span className="feature-icon"><Icon size={19}/></span><div><h3>{title}</h3><p>{copy}</p></div></motion.li>)}</ol>
  </div></section>
}

const reviews = [
  ['Ananya D.', 'The curry cut was ready for the pan, and my order arrived before breakfast.'],
  ['Arjun S.', 'I like being able to choose the exact amount. The prawns were a family favorite.'],
  ['Mita R.', 'I could see the delivery window before I added anything to my cart.'],
]
export function Reviews() {
  const [index, setIndex] = useState(0)
  const [start, setStart] = useState(0)
  const change = (step: number) => setIndex(previous => (previous + step + reviews.length) % reviews.length)
  return <section className="reviews"><div className="wrap review-inner" onTouchStart={e => setStart(e.touches[0].clientX)} onTouchEnd={e => {
    const distance = e.changedTouches[0].clientX - start
    if (Math.abs(distance) > 55) change(distance < 0 ? 1 : -1)
  }}>
    <span className="eyebrow">Sample Customer Reviews</span>
    <div className="stars" aria-label="Five stars">{[1,2,3,4,5].map(star => <Star key={star} size={16} fill="currentColor"/>)}</div>
    <div className="review-quote" aria-live="polite"><AnimatePresence mode="wait" initial={false}><motion.blockquote key={index} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: .18 }}>“{reviews[index][1]}”<cite>{reviews[index][0]}</cite></motion.blockquote></AnimatePresence></div>
    <div className="review-controls"><button className="icon" aria-label="Previous review" onClick={() => change(-1)}><ArrowLeft size={18}/></button><small>{index + 1} of {reviews.length}</small><button className="icon" aria-label="Next review" onClick={() => change(1)}><ArrowRight size={18}/></button></div>
  </div></section>
}

export function OrderHistory({ orders }: { orders: Order[] }) {
  return <section className="wrap page history"><span className="eyebrow"><PackageCheck size={17}/> Demo order tracking</span><h1>Your orders</h1><p>Orders placed in this browser appear here.</p>
    {orders.length ? orders.map(order => <article className="summary history-card" key={order.ref}><div><strong>{order.ref}</strong><p>{dateLabel(order.date)} · {order.status} · {money(order.total)}</p><small>{order.lines.map(line => line.product.name).join(', ')}</small></div><Link className="btn secondary" to={'/order/' + order.ref}>View order <ArrowRight size={16}/></Link></article>) : <div className="empty"><ShoppingBag/><h2>No orders yet</h2><Link className="btn primary" to="/shop">Explore the catch</Link></div>}
  </section>
}

export function CutArt({ cut }: { cut: string }) {
  const Icon = cut === 'Whole Fish' ? Fish : cut === 'Cleaned Fish' ? Leaf : Scissors
  return <svg viewBox="0 0 54 30" width="54" height="30" aria-hidden="true">
    <rect width="54" height="30" rx="7" fill="var(--color-secondary-surface)"/>
    <Icon x="16" y="4" width="22" height="22" strokeWidth="1.5"/>
    {cut === 'Fry Cut' && <path d="M6 12h6m30 6h6" stroke="currentColor" strokeWidth="1.5"/>}
  </svg>
}

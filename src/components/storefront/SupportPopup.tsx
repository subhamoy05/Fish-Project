'use client'
import { Text as LocalizedText } from '@/lib/i18n'

import { useRef, useState, type RefObject } from 'react'
import { Package, Truck, CreditCard, RotateCcw, Fish, LifeBuoy, Headset, Phone, Mail, MessageCircle, ChevronDown } from 'lucide-react'
import { Overlay } from '@/components/ui/Overlay'
import { StoreImage } from '@/components/shared/StoreImage'
import { Link } from '@/components/shared/Link'
import { supabaseBrowser } from '@/lib/supabase-browser'
import { timedFetch } from '@/lib/timed-fetch'

const categories = [
  ['Order Support', 'Order details, missing items and order status.', Package, 'Order Related'],
  ['Delivery Help', 'Delivery delays, address issues and availability.', Truck, 'Delivery Issue'],
  ['Payment Issues', 'Available payment methods and payment problems.', CreditCard, 'Payment Issue'],
  ['Refund & Cancellation', 'Cancellation eligibility and refund status.', RotateCcw, 'Refund and Cancellation'],
  ['Product Quality', 'Fish freshness, cleaning, packaging and complaints.', Fish, 'Product Quality'],
  ['Other Help', 'Account issues and general enquiries.', LifeBuoy, 'General Enquiry'],
] as const

const questions = [
  'How can I place an order?',
  'When will my order be delivered?',
  'How can I cancel my order?',
  'What payment methods are available?',
  'What if I receive a damaged or incorrect product?',
  'Which areas do you deliver to?',
  'How can I change my delivery address?',
]

export default function SupportPopup({ close, trigger, customer, phone, email, whatsapp, areas, faqs, openContact }: {
  close: () => void
  trigger: RefObject<HTMLElement | null>
  customer?: { name: string; phone: string; email: string }
  phone?: string
  email?: string
  whatsapp?: string
  areas: string[]
  faqs: { question: string; answer: string }[]
  openContact: (subject: string, order: string) => void
}) {
  const [open, setOpen] = useState(true)
  const [category, setCategory] = useState<number | null>(null)
  const [orders, setOrders] = useState<{ id: string; reference: string }[] | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [order, setOrder] = useState('')
  const next = useRef<{ subject: string; order: string } | null>(null)
  const fetching = useRef(false)

  async function loadOrders() {
    if (fetching.current || orders) return
    fetching.current = true
    setLoading(true)
    setError('')
    try {
      const token = (await supabaseBrowser()?.auth.getSession())?.data.session?.access_token
      if (!token) throw new Error('Sign in to view your orders.')
      const res = await timedFetch('/api/orders', { headers: { Authorization: 'Bearer ' + token }, cache: 'no-store' })
      const data = await res.json()
      if (!res.ok) throw new Error('Unable to load your orders.')
      setOrders((data.orders ?? []).slice(0, 20))
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load your orders.')
    } finally {
      fetching.current = false
      setLoading(false)
    }
  }
  function handoff(subject: string, id = '') {
    next.current = { subject, order: id }
    setOpen(false)
  }
  const answers = [
    'Browse Fresh Fish, choose your preparation preferences and add items to your cart. Continue to checkout to place your order.',
    faqs.find(f => /deliver.*arrive|when.*deliver/i.test(f.question))?.answer ?? 'Your available delivery date is shown at checkout.',
    'Open My Orders to check whether cancellation is available for your order. See the cancellation policy for details.',
    'The payment methods currently available to you are shown at checkout.',
    'Contact support with your order reference and a description of the issue. You can submit an enquiry below.',
    areas.length ? 'Current delivery areas include ' + areas.join(', ') + '. Check your address to confirm coverage.' : 'No delivery areas are currently available.',
    'Use the location selector to choose your delivery address before checkout. For an existing order, contact support for help.',
  ]
  return <Overlay title="Help & Support" variant="support" open={open} onClose={() => setOpen(false)} returnFocus={trigger}
    onAfterClose={() => { if (next.current) openContact(next.current.subject, next.current.order); else close() }}>
    <div className="support-scroll">
      <div className="contact-banner">
        <StoreImage src="/rojfresh.svg" width={112} height={36} alt="RojFresh" />
        <div aria-hidden="true">{<LocalizedText>{"Help & Support"}</LocalizedText>}</div>
        <p>How can we help you today?</p>
        <Headset size={60} aria-hidden="true" />
      </div>
      <div className="support-body">
        <div className="support-categories">
          {categories.map(([title, , Icon], i) => <button key={title} type="button" aria-pressed={category === i}
            style={{ animationDelay: i * 45 + 'ms' }} onClick={() => { setCategory(i); setOrder('') }}>
            <Icon size={25} aria-hidden="true" /><span>{title}</span>
          </button>)}
        </div>
        {category !== null && <section className="support-detail">
          <h3>{categories[category][0]}</h3>
          <p>{categories[category][1]}</p>
          {category === 0 && <p><Link to="/orders">View My Orders</Link> to check order details and available actions.</p>}
          {category === 1 && <p>Check your delivery date in My Orders. Available areas are {areas.length ? areas.join(', ') : 'shown in the location selector when available'}.</p>}
          {category === 2 && <p>Checkout shows the payment methods available for your order. Contact us if you need help with a payment.</p>}
          {category === 3 && <p>Check your order in <Link to="/orders">{<LocalizedText>{"My Orders"}</LocalizedText>}</Link> for cancellation eligibility.</p>}
          {category === 4 && <p>Include your order reference and describe the fish, preparation or packaging issue when contacting us.</p>}
          {category === 5 && <p>For account access or profile help, contact our support team below.</p>}
          {category === 0 && <>
            {customer ? <button type="button" onClick={loadOrders} disabled={loading || !!orders}>
              {loading ? 'Loading orders…' : 'Get Help With an Order'}</button> :
              <Link to="/account">{<LocalizedText>{"Sign in to view your orders"}</LocalizedText>}</Link>}
            {error && <p role="alert">{error}</p>}
            {orders && <label>Recent orders<select value={order} onChange={e => setOrder(e.target.value)}>
              <option value="">{orders.length ? 'Select an order' : 'No orders found'}</option>
              {orders.map(o => <option key={o.id} value={o.id}>{o.reference}</option>)}
            </select></label>}
            {order && <button type="button" onClick={() => handoff('Order Related', order)}>Describe Order Issue</button>}
          </>}
          {category === 3 && <p><Link to="/policies/cancellation">Cancellation policy</Link> · <Link to="/policies/refund">Refund policy</Link></p>}
          <button type="button" onClick={() => handoff(categories[category][3])}>Contact Us</button>
        </section>}
        <h3>Popular help topics</h3>
        <div className="support-faq">
          {questions.map((q, i) => <details key={q}><summary>{q}<ChevronDown size={18} aria-hidden="true" /></summary><p>{answers[i]}</p></details>)}
        </div>
        <div className="support-actions">
          {phone && <a href={'tel:' + phone.replace(/[^+\d]/g, '')}><Phone size={17} />Call Us</a>}
          {whatsapp && /^https:\/\//i.test(whatsapp) && <a href={whatsapp} target="_blank" rel="noopener noreferrer"><MessageCircle size={17} />Chat on WhatsApp</a>}
          {email && <a href={'mailto:' + email}><Mail size={17} />Email Us</a>}
          <button type="button" onClick={() => handoff(category === null ? 'General Enquiry' : categories[category][3])}>Contact Us</button>
        </div>
      </div>
    </div>
  </Overlay>
}

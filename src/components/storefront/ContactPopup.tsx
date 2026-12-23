'use client'
import { Text as LocalizedText } from '@/lib/i18n'

import { useRef, useState, type RefObject, type FormEvent } from 'react'
import { Phone, Mail, MessageCircle, MapPin, Headset } from 'lucide-react'
import { Overlay } from '@/components/ui/Overlay'
import { StoreImage } from '@/components/shared/StoreImage'
import { supabaseBrowser } from '@/lib/supabase-browser'
import { timedFetch } from '@/lib/timed-fetch'

const subjects = ['Order Related', 'Delivery Issue', 'Product Quality', 'Payment Issue', 'Refund and Cancellation', 'General Enquiry', 'Other']
let lastSent = 0

export default function ContactPopup({ close, trigger, phone, email, whatsapp, location, customer, initialSubject = '', initialOrder = '' }: {
  close: () => void
  trigger: RefObject<HTMLElement | null>
  phone?: string
  email?: string
  whatsapp?: string
  location?: string
  customer?: { name: string; phone: string; email: string }
  initialSubject?: string
  initialOrder?: string
}) {
  const [name, setName] = useState(customer?.name ?? '')
  const [number, setNumber] = useState(customer?.phone ?? '')
  const [mail, setMail] = useState(customer?.email ?? '')
  const [subject, setSubject] = useState(initialSubject)
  const [order, setOrder] = useState(initialOrder)
  const [message, setMessage] = useState('')
  const [state, setState] = useState<'idle' | 'loading' | 'success' | 'error'>('idle')
  const [error, setError] = useState('')
  const busy = useRef(false)
  const orderRelated = ['Order Related', 'Delivery Issue', 'Product Quality', 'Payment Issue', 'Refund and Cancellation'].includes(subject)
  const body = [message.trim(), 'Name: ' + name.trim(), 'Phone: ' + number.trim(), mail && 'Email: ' + mail.trim(), orderRelated && order && 'Order: ' + order.trim()].filter(Boolean).join('\n')
  const emailAction = email ? 'mailto:' + encodeURIComponent(email) + '?subject=' + encodeURIComponent(subject) + '&body=' + encodeURIComponent(body) : ''

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy.current || state === 'success') return
    if (!name.trim() || number.replace(/\D/g, '').length < 7 || !message.trim()) {
      setError('Enter your name, a valid phone number and a message.')
      setState('error')
      return
    }
    if (Date.now() - lastSent < 30000) {
      setError('Please wait before sending another message.')
      setState('error')
      return
    }
    if (!customer) {
      if (emailAction) window.location.href = emailAction
      return
    }
    busy.current = true
    setState('loading')
    try {
      const client = supabaseBrowser()
      const token = (await client?.auth.getSession())?.data.session?.access_token
      if (!token) throw new Error('Please sign in again or contact us by email.')
      const category = subject === 'Product Quality' ? 'quality' : ['Payment Issue', 'Refund and Cancellation'].includes(subject) ? 'payment' : 'order'
      const res = await timedFetch('/api/customer/account', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
        body: JSON.stringify({ type: 'ticket', subject, category, description: body,
          orderId: initialOrder && order === initialOrder ? initialOrder : undefined }),
      })
      const data = await res.json()
      if (!res.ok || !data.ticket) throw new Error(data.error || 'Unable to send your message.')
      lastSent = Date.now()
      setState('success')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to send your message.')
      setState('error')
    } finally {
      busy.current = false
    }
  }

  return <Overlay title="Contact Us" variant="contact" onClose={close} returnFocus={trigger}>
    <div className="contact-scroll">
      <div className="contact-banner">
        <StoreImage src="/rojfresh.svg" width={112} height={36} alt="RojFresh" />
        <div aria-hidden="true">Contact Us</div>
        <p>We&apos;re here to help!</p>
        <Headset size={60} aria-hidden="true" />
      </div>
      <div className="contact-columns">
        <div className="contact-options">
          {phone && <a href={'tel:' + phone.replace(/[^+\d]/g, '')}><Phone /> <span>Call Us<small>{phone}</small></span></a>}
          {whatsapp && /^https:\/\//i.test(whatsapp) && <a href={whatsapp} target="_blank" rel="noopener noreferrer"><MessageCircle /> <span>WhatsApp<small>Chat with our support team</small></span></a>}
          {email && <a href={'mailto:' + email}><Mail /> <span>Email Us<small>{email}</small></span></a>}
          {location && <div><MapPin /> <span>Location<small>{location}</small></span></div>}
        </div>
        <form onSubmit={submit} className="contact-form">
          <label>{<LocalizedText>{"Full Name"}</LocalizedText>}<input required maxLength={100} autoComplete="name" value={name} onChange={e => setName(e.target.value)} /></label>
          <label>Phone Number<input required type="tel" autoComplete="tel" maxLength={20} value={number} onChange={e => setNumber(e.target.value)} /></label>
          <label>Email Address (optional)<input type="email" autoComplete="email" maxLength={254} value={mail} onChange={e => setMail(e.target.value)} /></label>
          <label>Select Subject<select required value={subject} onChange={e => setSubject(e.target.value)}>
            <option value="">Select a subject</option>{subjects.map(s => <option key={s}>{s}</option>)}
          </select></label>
          {orderRelated && <label>Order ID (optional)<input maxLength={100} value={order} onChange={e => setOrder(e.target.value)} /></label>}
          <label>Your Message<textarea required minLength={10} maxLength={4000} rows={4} value={message} onChange={e => setMessage(e.target.value)} /></label>
          {state === 'success' ? <p role="status">Your message has been submitted.</p> :
            <button type="submit" disabled={state === 'loading' || (!customer && !email)}>
              {state === 'loading' ? 'Sending…' : customer ? 'Send Message' : 'Open Email to Send'}
            </button>}
          {!customer && <small>Your email app will open with your message ready to send.</small>}
          {state === 'error' && <p role="alert">{error}</p>}
        </form>
      </div>
    </div>
  </Overlay>
}

'use client'
import { Text as LocalizedText } from '@/lib/i18n'


import { StoreImage } from '@/components/shared/StoreImage'
import { Overlay } from '@/components/ui/Overlay'
import { lazy, Suspense, useEffect, useImperativeHandle, useRef, useState, type CSSProperties, type Ref } from 'react'
import { motion, useReducedMotion } from 'framer-motion'
import {
  ArrowRight,
  ShoppingBag,
  Scissors,
  PackageCheck,
  Sunrise,
  Plus,
  Clock3,
  Fish,
  Mail,
  MapPin,


  Phone,
  ShieldCheck,
  Sparkles,
} from 'lucide-react'
import { Link } from '../shared/Link'
import { policyLinks, type PolicySlug } from '@/lib/legal-policies'
import type { LegalDeliveryArea, LegalSchedule } from './LegalPolicy'
const LegalPopup = lazy(() => import('./LegalPopup'))
const ContactPopup = lazy(() => import('./ContactPopup'))
const SupportPopup = lazy(() => import('./SupportPopup'))
const AboutPopup = lazy(() => import('./AboutPopup'))
type FooterPopup = 'about' | 'process' | 'areas' | 'contact' | 'support'


export interface FooterProps {
  compact?: boolean
  supportActionRef?: Ref<(trigger: HTMLButtonElement) => void>
  aboutActionRef?: Ref<(trigger: HTMLButtonElement) => void>
  businessName?: string
  tagline?: string
  email?: string
  phone?: string
  address?: string
  instagramUrl?: string
  whatsappUrl?: string
  facebookUrl?: string
  youtubeUrl?: string
  xUrl?: string
  selectedLocation?: string
  deliveryAreas?: string[]
  legalDeliveryAreas?: LegalDeliveryArea[]
  legalSchedule?: LegalSchedule
  areasLoading: boolean
  areasError: boolean
  customer?: { name: string; phone: string; email: string }
  faqs: { question: string; answer: string }[]
  onSelectLocation: () => void
}

const SHOP_LINKS = [
  { label: 'All Fish', to: '/shop' },
  { label: 'Freshwater Fish', to: '/shop?category=freshwater' },
  { label: 'Sea Fish', to: '/shop?category=sea' },
  { label: 'Prawns', to: '/shop?category=prawns' },
  { label: 'Premium Fish', to: '/shop?category=premium' },
  { label: 'Family Combos', to: '/shop?category=combos' },
  { label: 'Offers', to: '/shop?offers=true' },
]

const USEFUL_LINKS = [
  { label: 'About Us', popup: 'about' },
  { label: 'Our Process', popup: 'process' },
  { label: 'My Orders', to: '/orders' },
  { label: 'Delivery Areas', popup: 'areas' },
] as const

const SUPPORT_LINKS = [
  { label: 'Contact Us', to: '/#faq' },
  { label: 'Frequently Asked Questions', to: '/#faq' },
  { label: 'Help and Support', to: '/#faq' },
  { label: 'Refund and Cancellation Policy', to: '/#faq' },
  { label: 'Shipping and Delivery Policy', to: '/#delivery-areas' },
]

const LEGAL_LINKS = policyLinks.map(p => ({ ...p, label: p.title, to: '/policies/' + p.slug }))

const TRUST_ITEMS = [
  { label: 'Fresh Fish', Icon: Fish },
  { label: 'Morning Delivery', Icon: Clock3 },
  { label: 'Hygienic Packaging', Icon: Sparkles },
  { label: 'Secure Shopping', Icon: ShieldCheck },
]

function XMark({ size = 19 }: { size?: number }) {
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
    <path d="M4 4h4.5L20 20h-4.5L4 4Zm16 0L4 20" />
  </svg>
}

function InstagramMark({ size = 19 }: { size?: number }) {
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
    <rect x="3" y="3" width="18" height="18" rx="5" />
    <circle cx="12" cy="12" r="4" />
    <circle cx="17.5" cy="6.7" r="1" fill="currentColor" stroke="none" />
  </svg>
}

function FacebookMark({ size = 19 }: { size?: number }) {
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round" aria-hidden="true">
    <path d="M14 22v-9h3l.5-3H14V8c0-1 .3-2 2-2h2V3c-.8-.1-1.7-.2-2.6-.2C12.7 2.8 11 4.5 11 7.5V10H8v3h3v9Z" />
  </svg>
}

function YoutubeMark({ size = 19 }: { size?: number }) {
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" aria-hidden="true">
    <rect x="2" y="5" width="20" height="14" rx="4" />
    <path d="m10 9 6 3-6 3Z" fill="currentColor" stroke="none" />
  </svg>
}

function WhatsappMark({ size = 19 }: { size?: number }) {
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M20.5 11.7a8.5 8.5 0 0 1-12.6 7.5L3 20.5l1.3-4.7a8.5 8.5 0 1 1 16.2-4.1Z" />
    <path d="M8.5 8c.5-.5 1.2-.4 1.5.2l1 2-1 1.1c.7 1.4 1.6 2.2 3 2.9l1.1-1 2 1c.6.3.7 1 .2 1.5-.7.8-1.6 1-2.5.7-3.4-1-6-3.6-7-7-.2-.6.2-1.1.7-1.4Z" />
  </svg>
}

function moveSocialIcon(event: React.PointerEvent<HTMLAnchorElement>) {
  if (event.pointerType !== 'mouse' || !window.matchMedia('(hover: hover) and (pointer: fine)').matches) return
  const rect = event.currentTarget.getBoundingClientRect()
  event.currentTarget.style.setProperty('--mag-x', `${(event.clientX - rect.left - rect.width / 2) * .18}px`)
  event.currentTarget.style.setProperty('--mag-y', `${(event.clientY - rect.top - rect.height / 2) * .18}px`)
}

function resetSocialIcon(event: React.PointerEvent<HTMLAnchorElement>) {
  event.currentTarget.style.removeProperty('--mag-x')
  event.currentTarget.style.removeProperty('--mag-y')
}

type SocialIcon = React.ComponentType<{ size?: number; 'aria-hidden'?: React.AriaAttributes['aria-hidden'] }>

function OceanWaves() {
  return <div className="living-waves lg:hidden" aria-hidden="true">
    <svg className="living-wave-back" viewBox="0 0 1200 34" preserveAspectRatio="none">
      <path fill="#91bdbb" d="M0 15 Q150 3 300 15 T600 15 T900 15 T1200 15 V34 H0Z" />
    </svg>
    <svg className="living-wave-front" viewBox="0 0 1200 34" preserveAspectRatio="none">
      <path fill="#0b303d" d="M0 21 Q150 10 300 21 T600 21 T900 21 T1200 21 V34 H0Z" />
    </svg>
  </div>
}

function SwimmingFish() {
  return <div className="living-fish-divider lg:hidden" aria-hidden="true">
    <svg className="living-fish" viewBox="0 0 48 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
      <path d="M13 12c8-11 21-11 31 0-10 11-23 11-31 0Z" />
      <path className="living-fish-tail" d="M13 12 3 5v14l10-7Z" />
      <circle cx="35" cy="10" r="1" fill="currentColor" stroke="none" />
    </svg>
  </div>
}

function MobileSocial({ links }: { links: { label: string; href: string; Icon: SocialIcon }[] }) {
  return <div className="living-social mt-4 flex items-center justify-center gap-2"
    style={{ '--ripple-cycle': `${Math.max(links.length, 1) * 3}s` } as CSSProperties}>
    {links.map(({ label, href, Icon }, index) => <a key={label} href={href} target="_blank"
      rel="noopener noreferrer" aria-label={label} data-platform={label.toLowerCase()}
      className="living-social-link" style={{ '--index': index } as CSSProperties}
      onPointerMove={moveSocialIcon} onPointerLeave={resetSocialIcon}>
      <span className="living-social-icon"><Icon size={21} aria-hidden="true" /></span>
      <span className="living-social-label">{label}</span>
    </a>)}
  </div>
}

function MobileSection({ title, children }: { title: string; children: React.ReactNode }) {
  const [open, setOpen] = useState(false)
  const id = `footer-section-${title.toLowerCase().replaceAll(' ', '-')}`
  return <div className="living-section">
    <h3><button type="button" aria-expanded={open} aria-controls={id} onClick={() => setOpen(!open)}>
      {title}<Plus size={18} className={open ? 'living-plus is-open' : 'living-plus'} aria-hidden="true" />
    </button></h3>
    <div id={id} className="living-section-content" data-open={open} aria-hidden={!open} inert={!open}>
      <div><div className="living-section-inner">{children}</div></div>
    </div>
  </div>
}

const PROCESS = [
  ['Order Today', 'Choose your favourite fish and place your order.', ShoppingBag, 'pomfret'],
  ['Fresh Sourcing', 'We carefully source fresh fish for your order.', Fish, 'market'],
  ['Clean & Prepare', 'Fish is cleaned and cut according to your selected preferences.', Scissors, 'banner-cuts'],
  ['Hygienic Packaging', 'Your order is carefully packed for delivery.', PackageCheck],
  ['Morning Delivery', 'Receive your fresh fish at your doorstep the next morning, subject to the available delivery schedule.', Sunrise],
] as const

function ProcessDetails({ close }: { close: () => void }) {
  const reduced = useReducedMotion()
  return <div className="process-scroll">
    <div className="process-hero">
      <StoreImage src="/fish/editorial-hero.webp" width={760} height={260} alt="" />
      <StoreImage src="/rojfresh.svg" width={105} height={32} alt="RojFresh" />
      <div aria-hidden="true">{<LocalizedText>{"Our Process"}</LocalizedText>}</div>
      <p>From the market to your kitchen — fresh, safe, and delivered with care.</p>
    </div>
    <ol>
      {PROCESS.map(([name, description, Icon, photo], i) => (
        <motion.li key={name} initial={reduced ? false : { opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }} transition={{ duration: .26, delay: .08 + i * .065 }}>
          <span aria-hidden="true">0{i + 1}</span>
          <div>
            <h3><Icon size={19} aria-hidden="true" />{name}</h3>
            <p>{description}</p>
          </div>
          {photo && <StoreImage src={`/fish/${photo}.webp`} width={240} height={148} alt="" />}
        </motion.li>
      ))}
    </ol>
    <div className="process-trust">
      {[TRUST_ITEMS[0], TRUST_ITEMS[2], TRUST_ITEMS[1]].map(({ label, Icon }) =>
        <span key={label}><Icon size={19} aria-hidden="true" />{label}</span>)}
    </div>
    <Link className="process-shop" to="/#catch" onClick={close}>{<LocalizedText>{"Shop Fresh Fish"}</LocalizedText>} <ArrowRight size={18} /></Link>
  </div>
}

function AreaList({ areas, loading, error, check }: {
  areas: string[]
  loading: boolean
  error: boolean
  check: () => void
}) {
  const reduced = useReducedMotion()
  return <div className="areas-scroll">
    <div className="areas-banner">
      <StoreImage src="/rojfresh.svg" width={112} height={36} alt="RojFresh" />
      <div aria-hidden="true">{<LocalizedText>{"Delivery Areas"}</LocalizedText>}</div>
      <p>Fresh fish delivered to your neighbourhood.</p>
      <svg aria-hidden="true" viewBox="0 0 150 102" fill="none" stroke="currentColor" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round">
        <circle cx="79" cy="50" r="46" fill="white" stroke="none" />
        <path d="M10 89h129M8 43h10M3 54h19M14 65h8" stroke="#84ccef" />
        <circle cx="43" cy="76" r="12" fill="white" />
        <circle cx="116" cy="76" r="12" fill="white" />
        <path d="M24 73q2-24 23-24h18l10 17h12q13-3 10-23l-6-17h-9" fill="#00a8e8" />
        <path d="M94 31l11 2 8 24q-14 2-21 17H25" fill="#00a8e8" />
        <path d="M99 74q8-20 33-6M116 72v5M43 73v4M45 48h23" />
        <rect x="24" y="19" width="38" height="28" rx="5" fill="#b8e64c" />
        <path d="M35 33q10-10 18 0-8 10-18 0l-4 4v-8z" fill="currentColor" strokeWidth="1" />
        <path d="M103 24l9-4v14l-9-3z" fill="#ffda73" />
      </svg>
    </div>
    {areas.length ? <ul>
      {areas.map((area, index) => (
        <motion.li key={area} initial={reduced ? false : { opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }} transition={{ duration: .22, delay: Math.min(index, 8) * .045 }}>
          <MapPin size={18} aria-hidden="true" />{area}
        </motion.li>
      ))}
    </ul> : <p role="status">{loading ? 'Loading delivery areas…' : error
      ? 'Delivery areas couldn’t be loaded. Please try again later.'
      : 'No delivery areas are available right now.'}</p>}
    <button type="button" onClick={check}>{<LocalizedText>{"Check Your Delivery Address"}</LocalizedText>} <ArrowRight size={18} aria-hidden="true" /></button>
  </div>
}

export function OceanFreshFooter({
  compact = false,
  supportActionRef,
  aboutActionRef,
  businessName = 'RojFresh',
  tagline = 'Order Today. Fresh Tomorrow.',
  email,
  phone,
  address,
  instagramUrl,
  whatsappUrl,
  facebookUrl = 'https://www.facebook.com/',
  youtubeUrl = 'https://www.youtube.com/',
  xUrl,
  selectedLocation,
  deliveryAreas = [],
  legalDeliveryAreas,
  legalSchedule,
  areasLoading,
  areasError,
  customer,
  faqs,
  onSelectLocation,
}: FooterProps) {
  const year = new Date().getFullYear()
  const [popup, setPopup] = useState<FooterPopup | null>(null)
  const [legal, setLegal] = useState<PolicySlug | null>(null)
  const [combined, setCombined] = useState(false)
  const [aboutLoaded, setAboutLoaded] = useState(false)
  const afterAbout = useRef<FooterPopup | null>(null)
  const [contactContext, setContactContext] = useState({ subject: '', order: '' })
  const trigger = useRef<HTMLElement>(null)
  const legalScroll = useRef(0)
  const footerRef = useRef<HTMLElement>(null)
  const mobileRef = useRef<HTMLDivElement>(null)
  const checkAfterClose = useRef(false)
  useEffect(() => {
    const footer = footerRef.current
    const mobile = mobileRef.current
    if (!footer || !mobile || !('IntersectionObserver' in window)) return
    let visible = false
    mobile.dataset.motionReady = 'true'
    const update = () => { footer.dataset.motionRunning = String(visible && !document.hidden) }
    const observer = new IntersectionObserver(entries => {
      for (const entry of entries) {
        if (entry.target === footer) {
          visible = entry.isIntersecting
          update()
        } else if (entry.target === mobile && entry.isIntersecting) {
          mobile.dataset.revealed = 'true'
          observer.unobserve(mobile)
        } else if (entry.target.classList.contains('living-trust-group') && entry.isIntersecting) {
          ;(entry.target as HTMLElement).dataset.revealed = 'true'
          observer.unobserve(entry.target)
        }
      }
    })
    observer.observe(footer)
    observer.observe(mobile)
    const trust = footer.querySelector('.living-trust-group')
    if (trust) observer.observe(trust)
    document.addEventListener('visibilitychange', update)
    return () => {
      observer.disconnect()
      document.removeEventListener('visibilitychange', update)
      delete footer.dataset.motionRunning
      delete mobile.dataset.motionReady
    }
  }, [])
  const close = () => setPopup(null)
  const legalLink = (item: typeof LEGAL_LINKS[number], className?: string) => <a
    href={item.to} className={className} aria-haspopup="dialog"
    onClick={event => {
      if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
      event.preventDefault()
      trigger.current = event.currentTarget
      legalScroll.current = window.scrollY
      setCombined(false)
      setLegal(item.slug)
    }}>{item.label}</a>
  const openPopup = (button: HTMLButtonElement, next: FooterPopup) => {
    trigger.current = button
    if (next === 'about') setAboutLoaded(true)
    if (next === 'contact') setContactContext({ subject: '', order: '' })
    setPopup(next)
  }
  useImperativeHandle(supportActionRef, () => button => openPopup(button, 'support'))
  useImperativeHandle(aboutActionRef, () => button => openPopup(button, 'about'))
  const leaveAbout = (next: FooterPopup) => {
    afterAbout.current = next
    if (next === 'contact') setContactContext({ subject: '', order: '' })
    close()
  }
  const supportLink = (item: typeof SUPPORT_LINKS[number], className: string) =>
    item.label === 'Help and Support'
      ? <button type="button" aria-haspopup="dialog" className={className} onClick={e => openPopup(e.currentTarget, 'support')}>{item.label}</button>
      : item.label === 'Contact Us'
      ? <button type="button" aria-haspopup="dialog" className={className} onClick={e => openPopup(e.currentTarget, 'contact')}>{item.label}</button>
      : item.label === 'Refund and Cancellation Policy' || item.label === 'Shipping and Delivery Policy'
      ? <a href={item.label === 'Refund and Cancellation Policy' ? '/policies/cancellation' : '/policies/delivery'}
          className={className} aria-haspopup="dialog" onClick={event => {
            if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
            event.preventDefault()
            trigger.current = event.currentTarget
            legalScroll.current = window.scrollY
            setLegal(item.label === 'Refund and Cancellation Policy' ? 'cancellation' : 'delivery')
            setCombined(item.label === 'Refund and Cancellation Policy')
          }}>{item.label}</a>
      : <Link to={item.to} className={className}>{item.label}</Link>
  const usefulLinks = (className: string) => USEFUL_LINKS.map(item => (
    <li key={item.label}>
      {'to' in item ? <Link to={item.to} className={className}>{item.label}</Link> :
        <button type="button" className={className} aria-haspopup="dialog"
          onClick={event => openPopup(event.currentTarget, item.popup)}>{item.label}</button>}
    </li>
  ))




  const phoneDigits = phone?.replace(/\D/g, '')
  const businessWhatsApp = phoneDigits && phoneDigits.length >= 8 && phoneDigits.length <= 15
    ? `https://wa.me/${phoneDigits}`
    : whatsappUrl?.trim() || ''
  const socialLinks = [
    instagramUrl ? { label: 'Instagram', href: instagramUrl, Icon: InstagramMark } : null,
    facebookUrl ? { label: 'Facebook', href: facebookUrl, Icon: FacebookMark } : null,
    businessWhatsApp
      ? { label: 'WhatsApp', href: businessWhatsApp, Icon: WhatsappMark }
      : null,
    youtubeUrl ? { label: 'YouTube', href: youtubeUrl, Icon: YoutubeMark } : null,
    xUrl ? { label: 'X', href: xUrl, Icon: XMark } : null,
  ].filter(Boolean) as Array<{ label: string; href: string; Icon: SocialIcon }>

  return (
    <footer
      ref={footerRef}
      data-compact={compact || undefined}

      className="living-footer relative mt-16 bg-[#003B73] text-white pb-24 lg:pb-10"
    >
      {compact && <div className="orders-compact-footer">
        <div><Link to="/" className="orders-footer-brand"><StoreImage src="/logo-white.svg" width={174} height={35} alt="RojFresh" /></Link>
          <p>{businessName === 'RojFresh' ? 'From fresh waters to your kitchen.' : tagline}</p></div>
        <nav aria-label="Footer support and policies">
          <button type="button" onClick={event => openPopup(event.currentTarget, 'support')}>{<LocalizedText>{"Help & Support"}</LocalizedText>}</button>
          {LEGAL_LINKS.map(item => <span key={item.label}>{legalLink(item)}</span>)}
        </nav>
      </div>}
      {/* Thin animated ocean-blue accent line */}
      <div
        className="animate-footer-gradient hidden h-1 w-full bg-gradient-to-r from-[#00A8E8] via-[#0066CC] to-[#00A8E8] lg:block"
        aria-hidden="true"
      />
      <div className="living-footer-card mx-auto max-w-[1440px] px-4 pt-10 sm:px-6 lg:px-10 lg:pt-12">
        <OceanWaves />
        {/* DESKTOP 5-COLUMN LAYOUT */}
        <div className="hidden lg:grid lg:grid-cols-5 lg:gap-8">
          {/* Column 1 — Brand */}
          <div>
            <Link to="/" className="inline-block rounded-lg">
              <StoreImage
                src="/logo-white.svg"
                width={150}
                height={50}
                alt={businessName}
                className="h-9 w-auto object-contain"
              />
            </Link>
            <p className="mt-3 text-sm font-semibold text-white">{tagline}</p>
            <p className="mt-2 text-sm leading-relaxed text-[#BFD9F0]">
              Market-fresh fish, hygienically cleaned, custom-cut, and delivered during the next
              available morning schedule.
            </p>
            {socialLinks.length > 0 && (
              <div className="mt-4 flex items-center gap-3">
                {socialLinks.map(({ label, href, Icon }) => (
                  <a
                    key={label}
                    href={href}
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-label={label}
                    data-platform={label.toLowerCase()}
                    onPointerMove={moveSocialIcon}
                    onPointerLeave={resetSocialIcon}
                    className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-[#38638D] bg-[#064880] text-[#BFD9F0] transition duration-200 hover:-translate-y-0.5 hover:border-[#00A8E8] hover:text-white"
                  >
                    <span className="living-desktop-icon"><Icon size={17} aria-hidden="true" /></span>
                  </a>
                ))}
              </div>
            )}
          </div>

          {/* Column 2 — Shop Fish */}
          <div>
            <h3 className="text-sm font-bold uppercase tracking-wider text-white">{<LocalizedText>{"Shop Fish"}</LocalizedText>}</h3>
            <ul className="mt-3 space-y-2 text-sm">
              {SHOP_LINKS.map(item => (
                <li key={item.label}>
                  <Link
                    to={item.to}
                    className="inline-block text-[#BFD9F0] underline-offset-4 transition duration-150 hover:text-white hover:underline"
                  >
                    {item.label}
                  </Link>
                </li>
              ))}
            </ul>
          </div>

          {/* Column 3 — Useful Links */}
          <div>
            <h3 className="text-sm font-bold uppercase tracking-wider text-white">{<LocalizedText>{"Useful Links"}</LocalizedText>}</h3>
            <ul className="mt-3 space-y-2 text-sm">
              {usefulLinks('inline-block text-[#BFD9F0] underline-offset-4 transition duration-150 hover:text-white hover:underline')}
            </ul>
          </div>

          {/* Column 4 — Customer Support */}
          <div>
            <h3 className="text-sm font-bold uppercase tracking-wider text-white">
              {<LocalizedText>{"Customer Support"}</LocalizedText>}
            </h3>
            <ul className="mt-3 space-y-2 text-sm">
              {SUPPORT_LINKS.map(item => (
                <li key={item.label}>
                  {supportLink(item, 'inline-block text-[#BFD9F0] underline-offset-4 transition duration-150 hover:text-white hover:underline')}
                </li>
              ))}
            </ul>
          </div>

          {/* Column 5 — Company Information */}
          <div>
            <h3 className="text-sm font-bold uppercase tracking-wider text-white">
              {<LocalizedText>{"Company Information"}</LocalizedText>}
            </h3>
            <div className="mt-3 space-y-2.5 text-sm text-[#BFD9F0]">
              <p className="m-0 font-semibold text-white">{businessName}</p>
              {address && (
                <p className="m-0 flex items-start gap-2">
                  <MapPin size={15} className="mt-0.5 shrink-0 text-[#00A8E8]" aria-hidden="true" />
                  <span>{address}</span>
                </p>
              )}
              {phone && (
                <p className="m-0 flex items-center gap-2">
                  <Phone size={15} className="shrink-0 text-[#00A8E8]" aria-hidden="true" />
                  <a href={`tel:${phone}`} className="transition hover:text-white">
                    {phone}
                  </a>
                </p>
              )}
              {email && (
                <p className="m-0 flex items-center gap-2">
                  <Mail size={15} className="shrink-0 text-[#00A8E8]" aria-hidden="true" />
                  <a href={`mailto:${email}`} className="transition hover:text-white">
                    {email}
                  </a>
                </p>
              )}
            </div>
          </div>
        </div>

        {/* MOBILE LAYOUT (District-inspired exact order) */}
        <div ref={mobileRef} className="living-mobile flex flex-col items-center text-center lg:hidden">
          {/* 1. Centered RojFresh logo */}
          <div className="living-logo-mask"><Link to="/" className="living-logo">
            <StoreImage src="/logo-white.svg" width={174} height={35} alt="RojFresh" />
          </Link></div>

          {/* 2. Short brand tagline */}
          <p className="living-tagline mt-3 text-sm font-medium text-[#BFD9F0]">
            {businessName === 'RojFresh' ? 'From fresh waters to your kitchen.' : tagline}
          </p>

          {/* 3. Centered social media icons */}
          {socialLinks.length > 0 && <MobileSocial links={socialLinks} />}

          <button type="button" className="living-location" onClick={onSelectLocation}>
            <span className="living-location-dot" aria-hidden="true" />
            <span>{selectedLocation ? `Selected location · ${selectedLocation}` : 'Select delivery location'}</span>
          </button>

          <div className="living-sections mt-7 w-full text-left">
            <MobileSection title="Explore our fresh catch">
              <ul>
                {SHOP_LINKS.map(item => (
                  <li key={item.label}>
                    <Link to={item.to} className="text-[#BFD9F0] transition hover:text-white">
                      {item.label}
                    </Link>
                  </li>
                ))}
              </ul>
            </MobileSection>
            <MobileSection title="Discover RojFresh">
              <ul>
                {usefulLinks('text-[#BFD9F0] transition hover:text-white')}
              </ul>
            </MobileSection>
            <MobileSection title="We're here to help">
              <ul>
                {SUPPORT_LINKS.map(item => (
                  <li key={item.label}>
                    {supportLink(item, 'text-[#BFD9F0] transition hover:text-white')}
                  </li>
                ))}
              </ul>
            </MobileSection>
            <MobileSection title="Legal & policies">
              <ul>{LEGAL_LINKS.map(item => <li key={item.label}>
                {legalLink(item)}
              </li>)}</ul>
            </MobileSection>
          </div>

        </div>

        {/* 6. Delivery areas (Desktop & Mobile) */}
        <button type="button" aria-haspopup="dialog" onClick={event => openPopup(event.currentTarget, 'areas')}
          className="mt-8 hidden w-full flex-wrap items-center justify-between gap-3 border-t border-[#38638D] pt-6 lg:flex">
              <span className="text-xs font-semibold uppercase tracking-wider text-[#BFD9F0]">
                {<LocalizedText>{"Delivery Areas"}</LocalizedText>}
              </span>
              <span className="flex flex-wrap gap-2">
                {deliveryAreas.map(area => (
                  <span
                    key={area}
                    className="rounded-lg border border-[#38638D] bg-[#064880] px-3 py-1.5 text-xs font-semibold text-[#BFD9F0] transition hover:border-[#00A8E8] hover:text-white"
                  >
                    {area}
                  </span>
                ))}
              </span>
        </button>

        {/* 7. Compact trust indicators */}
        <div className="living-trust-group mt-6 hidden grid-cols-2 gap-3 rounded-xl border border-[#38638D] bg-[#064880] px-4 py-3 sm:grid-cols-4 lg:grid">
          {TRUST_ITEMS.map(({ label, Icon }, index) => (
            <div key={label} className="living-trust flex items-center gap-2 text-xs font-medium text-[#BFD9F0]" data-trust={index}>
              <Icon size={15} className="hidden shrink-0 text-[#00A8E8] lg:block" aria-hidden="true" />
              <span className="living-trust-icon lg:hidden">
                {index === 0 ? <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
                  <path d="M7 12c5-8 11-8 16 0-5 8-11 8-16 0Z" />
                  <path className="living-trust-tail" d="M7 12 1 7v10l6-5Z" />
                  <circle cx="18" cy="10" r="1" fill="currentColor" stroke="none" />
                </svg> : index === 1 ? <Sunrise size={15} aria-hidden="true" /> : index === 2 ?
                  <PackageCheck size={15} aria-hidden="true" /> : <Icon size={15} aria-hidden="true" />}
              </span>
              <span>{label}</span>
            </div>
          ))}
        </div>

        <SwimmingFish />
        {/* Copyright & Legal Links */}
        <div className="living-copyright mt-6 flex flex-col items-center justify-between gap-3 text-center text-xs text-[#BFD9F0] sm:flex-row sm:text-left">
          <p className="m-0"><span className="hidden lg:inline">&copy; {year} {businessName}. All rights reserved.</span>
            <span className="lg:hidden">&copy; {year} {businessName} · Made for fresh mornings.</span></p>
          <div className="hidden flex-wrap items-center justify-center gap-x-4 gap-y-2 lg:flex">
            {LEGAL_LINKS.map(item => (
              <span key={item.label}>{legalLink(item, 'text-[#BFD9F0] underline-offset-4 transition hover:text-white hover:underline')}</span>
            ))}
          </div>
        </div>
      </div>
      {legal && <Suspense fallback={null}><LegalPopup slug={legal} combined={combined} scrollPosition={legalScroll} areas={legalDeliveryAreas} schedule={legalSchedule} trigger={trigger} close={() => { setLegal(null); setCombined(false) }}
        viewAreas={() => { setLegal(null); setCombined(false); setPopup('areas') }}
        contact={() => { setLegal(null); setCombined(false); setContactContext({ subject: '', order: '' }); setPopup('contact') }} /></Suspense>}
      {aboutLoaded && <Suspense fallback={null}>
        <AboutPopup open={popup === 'about'} close={close} returnFocus={trigger}
          areas={deliveryAreas} areasLoading={areasLoading} areasError={areasError}
          openPopup={leaveAbout} onAfterClose={() => {
            const next = afterAbout.current
            afterAbout.current = null
            if (next) setPopup(next)
          }} />
      </Suspense>}
      <Overlay title="Our Process" variant="process" open={popup === 'process'} onClose={close} returnFocus={trigger}>
        <ProcessDetails close={close} />
      </Overlay>
      <Overlay title="Delivery Areas" variant="areas" open={popup === 'areas'} onClose={close} returnFocus={trigger}
        onAfterClose={() => {
          if (!checkAfterClose.current) return
          checkAfterClose.current = false
          onSelectLocation()
        }}>
        <AreaList areas={deliveryAreas} loading={areasLoading} error={areasError} check={() => {
          checkAfterClose.current = true
          close()
        }} />
      </Overlay>
      {popup === 'contact' && <Suspense fallback={<span role="status">Loading contact form…</span>}>
        <ContactPopup close={close} trigger={trigger} phone={phone} email={email} whatsapp={businessWhatsApp} location={address} customer={customer} initialSubject={contactContext.subject} initialOrder={contactContext.order} />
      </Suspense>}
      {popup === 'support' && <Suspense fallback={<span role="status">Loading help…</span>}>
        <SupportPopup close={close} trigger={trigger} customer={customer} phone={phone} email={email}
          whatsapp={businessWhatsApp} areas={deliveryAreas}
          faqs={faqs}
          openContact={(subject, order) => { setContactContext({ subject, order }); setPopup('contact') }} />
      </Suspense>}
    </footer>
  )
}

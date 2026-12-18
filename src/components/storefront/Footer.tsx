'use client'

import { useState } from 'react'
import {
  Camera,
  Clock3,
  Fish,
  Mail,
  MapPin,
  MessageCircle,
  Pause,
  Play,
  Phone,
  ShieldCheck,
  Sparkles,
} from 'lucide-react'
import { Link } from '../shared/Link'
import { useAnimationVisibility } from './useAnimationVisibility'

export interface FooterProps {
  businessName?: string
  tagline?: string
  email?: string
  phone?: string
  address?: string
  instagramUrl?: string
  whatsappUrl?: string
  deliveryAreas?: string[]
  onSelectLocation?: () => void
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
  { label: 'About Us', to: '/#about' },
  { label: 'Our Process', to: '/#trust' },
  { label: 'My Orders', to: '/orders' },
  { label: 'Track Order', to: '/orders' },
  { label: 'Delivery Areas', to: '/#delivery-areas' },
]

const SUPPORT_LINKS = [
  { label: 'Contact Us', to: '/#faq' },
  { label: 'Frequently Asked Questions', to: '/#faq' },
  { label: 'Help and Support', to: '/#faq' },
  { label: 'Refund and Cancellation Policy', to: '/#faq' },
  { label: 'Shipping and Delivery Policy', to: '/#delivery-areas' },
]

const LEGAL_LINKS = [
  { label: 'Terms and Conditions', to: '/account' },
  { label: 'Privacy Policy', to: '/account' },
  { label: 'Refund and Cancellation Policy', to: '/#faq' },
  { label: 'Shipping and Delivery Policy', to: '/#delivery-areas' },
]

const TRUST_ITEMS = [
  { label: 'Fresh Fish', Icon: Fish },
  { label: 'Morning Delivery', Icon: Clock3 },
  { label: 'Hygienic Packaging', Icon: Sparkles },
  { label: 'Secure Shopping', Icon: ShieldCheck },
]

export function OceanFreshFooter({
  businessName = 'TazaMachh',
  tagline = 'Order Today. Fresh Tomorrow.',
  email,
  phone,
  address,
  instagramUrl,
  whatsappUrl,
  deliveryAreas = ['Sodepur', 'Agarpara', 'Kamarhati', 'Belgharia'],
  onSelectLocation,
}: FooterProps) {
  const year = new Date().getFullYear()
  const { ref, isPaused } = useAnimationVisibility<HTMLElement>()
  const [manualPaused, setManualPaused] = useState(false)
  const paused = manualPaused || isPaused

  const socialLinks = [
    instagramUrl
      ? { label: 'Instagram', href: instagramUrl, Icon: Camera }
      : null,
    whatsappUrl
      ? { label: 'WhatsApp', href: whatsappUrl, Icon: MessageCircle }
      : null,
  ].filter(Boolean) as Array<{ label: string; href: string; Icon: typeof Camera }>

  return (
    <footer
      ref={ref}
      data-paused={paused ? 'true' : 'false'}
      className="relative mt-16 bg-[#003B73] text-white pb-24 lg:pb-10"
    >
      {/* Thin animated ocean-blue accent line */}
      <div
        className="animate-footer-gradient h-1 w-full bg-gradient-to-r from-[#00A8E8] via-[#0066CC] to-[#00A8E8]"
        aria-hidden="true"
      />

      <div className="mx-auto max-w-[1440px] px-4 pt-10 sm:px-6 lg:px-10 lg:pt-12">
        {/* DESKTOP 5-COLUMN LAYOUT */}
        <div className="hidden lg:grid lg:grid-cols-5 lg:gap-8">
          {/* Column 1 — Brand */}
          <div>
            <Link to="/" className="inline-block rounded-lg bg-white p-2">
              <img
                src="/tazamachh.png"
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
                    className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-[#38638D] bg-[#064880] text-[#BFD9F0] transition duration-200 hover:-translate-y-0.5 hover:border-[#00A8E8] hover:text-white"
                  >
                    <Icon size={17} aria-hidden="true" />
                  </a>
                ))}
              </div>
            )}
          </div>

          {/* Column 2 — Shop Fish */}
          <div>
            <h3 className="text-sm font-bold uppercase tracking-wider text-white">Shop Fish</h3>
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
            <h3 className="text-sm font-bold uppercase tracking-wider text-white">Useful Links</h3>
            <ul className="mt-3 space-y-2 text-sm">
              {USEFUL_LINKS.map(item => (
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

          {/* Column 4 — Customer Support */}
          <div>
            <h3 className="text-sm font-bold uppercase tracking-wider text-white">
              Customer Support
            </h3>
            <ul className="mt-3 space-y-2 text-sm">
              {SUPPORT_LINKS.map(item => (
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

          {/* Column 5 — Company Information */}
          <div>
            <h3 className="text-sm font-bold uppercase tracking-wider text-white">
              Company Information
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
        <div className="flex flex-col items-center text-center lg:hidden">
          {/* 1. Centered TazaMachh logo */}
          <Link to="/" className="inline-block rounded-lg bg-white p-2">
            <img
              src="/tazamachh.png"
              width={140}
              height={46}
              alt={businessName}
              className="h-8 w-auto object-contain"
            />
          </Link>

          {/* 2. Short brand tagline */}
          <p className="mt-3 text-sm font-medium text-[#BFD9F0]">{tagline}</p>

          {/* 3. Centered social media icons */}
          {socialLinks.length > 0 && (
            <div className="mt-4 flex items-center justify-center gap-3">
              {socialLinks.map(({ label, href, Icon }) => (
                <a
                  key={label}
                  href={href}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label={label}
                  className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-[#38638D] bg-[#064880] text-[#BFD9F0] transition duration-200 hover:-translate-y-0.5 hover:border-[#00A8E8] hover:text-white"
                >
                  <Icon size={18} aria-hidden="true" />
                </a>
              ))}
            </div>
          )}

          {/* 4. Three-column navigation grid (2-col on <360px) */}
          <div className="mt-7 grid w-full grid-cols-2 gap-6 text-left min-[360px]:grid-cols-3">
            <div>
              <h3 className="text-[14px] font-bold text-white">Shop Fish</h3>
              <ul className="mt-2.5 space-y-2 text-[13px]">
                {SHOP_LINKS.slice(0, 5).map(item => (
                  <li key={item.label}>
                    <Link to={item.to} className="text-[#BFD9F0] transition hover:text-white">
                      {item.label}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
            <div>
              <h3 className="text-[14px] font-bold text-white">Useful Links</h3>
              <ul className="mt-2.5 space-y-2 text-[13px]">
                {USEFUL_LINKS.map(item => (
                  <li key={item.label}>
                    <Link to={item.to} className="text-[#BFD9F0] transition hover:text-white">
                      {item.label}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
            <div className="col-span-2 min-[360px]:col-span-1">
              <h3 className="text-[14px] font-bold text-white">Help</h3>
              <ul className="mt-2.5 space-y-2 text-[13px]">
                {SUPPORT_LINKS.slice(0, 4).map(item => (
                  <li key={item.label}>
                    <Link to={item.to} className="text-[#BFD9F0] transition hover:text-white">
                      {item.label}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          </div>

          {/* 5. Company information */}
          {(address || phone || email) && (
            <div className="mt-7 w-full rounded-xl border border-[#38638D] bg-[#064880] p-4 text-left text-[13px] text-[#BFD9F0]">
              <p className="m-0 font-bold text-white">{businessName}</p>
              {address && (
                <p className="mt-1.5 flex items-start gap-2">
                  <MapPin size={14} className="mt-0.5 shrink-0 text-[#00A8E8]" aria-hidden="true" />
                  <span>{address}</span>
                </p>
              )}
              {phone && (
                <p className="mt-1.5 flex items-center gap-2">
                  <Phone size={14} className="shrink-0 text-[#00A8E8]" aria-hidden="true" />
                  <a href={`tel:${phone}`} className="hover:text-white">
                    {phone}
                  </a>
                </p>
              )}
              {email && (
                <p className="mt-1.5 flex items-center gap-2">
                  <Mail size={14} className="shrink-0 text-[#00A8E8]" aria-hidden="true" />
                  <a href={`mailto:${email}`} className="hover:text-white">
                    {email}
                  </a>
                </p>
              )}
            </div>
          )}
        </div>

        {/* 6. Delivery areas (Desktop & Mobile) */}
        {deliveryAreas.length > 0 && (
          <div className="mt-8 border-t border-[#38638D] pt-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <span className="text-xs font-semibold uppercase tracking-wider text-[#BFD9F0]">
                Delivery Areas
              </span>
              <div className="flex flex-wrap gap-2">
                {deliveryAreas.map(area => (
                  <button
                    key={area}
                    type="button"
                    onClick={onSelectLocation}
                    className="rounded-lg border border-[#38638D] bg-[#064880] px-3 py-1.5 text-xs font-semibold text-[#BFD9F0] transition hover:border-[#00A8E8] hover:text-white"
                  >
                    {area}
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* 7. Compact trust indicators */}
        <div className="mt-6 grid grid-cols-2 gap-3 rounded-xl border border-[#38638D] bg-[#064880] px-4 py-3 sm:grid-cols-4">
          {TRUST_ITEMS.map(({ label, Icon }) => (
            <div key={label} className="flex items-center gap-2 text-xs font-medium text-[#BFD9F0]">
              <Icon size={15} className="shrink-0 text-[#00A8E8]" aria-hidden="true" />
              <span>{label}</span>
            </div>
          ))}
        </div>

        {/* 8. Animated decorative divider with pause control */}
        <div className="mt-7 flex items-center gap-3">
          <div className="relative h-px flex-1 overflow-hidden bg-[#38638D]">
            <div
              className="animate-light-sweep absolute inset-y-0 w-1/3 bg-gradient-to-r from-transparent via-[#00A8E8] to-transparent"
              aria-hidden="true"
            />
          </div>
          <button
            type="button"
            onClick={() => setManualPaused(prev => !prev)}
            aria-label={manualPaused ? 'Play footer animations' : 'Pause footer animations'}
            className="inline-flex h-7 items-center gap-1 rounded-md border border-[#38638D] bg-[#064880] px-2 text-[11px] font-medium text-[#BFD9F0] transition hover:border-[#00A8E8] hover:text-white"
          >
            {manualPaused ? <Play size={11} aria-hidden="true" /> : <Pause size={11} aria-hidden="true" />}
            <span>{manualPaused ? 'Play' : 'Pause'}</span>
          </button>
        </div>

        {/* 9 & 10. Copyright & Legal Links */}
        <div className="mt-6 flex flex-col items-center justify-between gap-3 text-center text-xs text-[#BFD9F0] sm:flex-row sm:text-left">
          <p className="m-0">&copy; {year} {businessName}. All rights reserved.</p>
          <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-2">
            {LEGAL_LINKS.map(item => (
              <Link
                key={item.label}
                to={item.to}
                className="text-[#BFD9F0] underline-offset-4 transition hover:text-white hover:underline"
              >
                {item.label}
              </Link>
            ))}
          </div>
        </div>
      </div>
    </footer>
  )
}

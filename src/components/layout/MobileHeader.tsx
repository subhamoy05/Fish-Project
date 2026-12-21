'use client'

import { useEffect, useRef, useState, type RefObject } from 'react'
import { useRouter } from 'next/navigation'
import { ArrowLeft, Search, ShieldCheck, ShoppingBag } from 'lucide-react'
import { StorefrontBrand } from './StorefrontBrand'
import type { HeaderVisibility } from './header-visibility'

// The revealed bar is an overlay, so scrolling never changes document height.
export function ShoppingScrollBar({ headerRef, onMenu, onSearch, onCart, count }: {
  headerRef: RefObject<HTMLElement | null>
  onMenu: () => void
  onSearch: () => void
  onCart: () => void
  count: number
}) {
  const [visible, setVisible] = useState(false)
  const barRef = useRef<HTMLElement>(null)
  useEffect(() => {
    const media = window.matchMedia('(max-width: 767px)')
    let last = Math.max(0, window.scrollY)
    let anchor = last
    let frame = 0
    const update = () => {
      frame = 0
      const y = Math.max(0, window.scrollY)
      const field = document.getElementById('fish-query')
      const height = field ? field.getBoundingClientRect().bottom + y : headerRef.current?.offsetHeight ?? 0
      if (!media.matches || y <= height) {
        setVisible(false)
        anchor = y
      } else if (Math.abs(y - anchor) >= 12) {
        setVisible(true)
        anchor = y
      }
      last = y
    }
    const scroll = () => {
      if (!frame) frame = window.requestAnimationFrame(update)
    }
    const resize = () => { anchor = last; scroll() }
    window.addEventListener('scroll', scroll, { passive: true })
    media.addEventListener('change', resize)
    update()
    return () => {
      window.removeEventListener('scroll', scroll)
      media.removeEventListener('change', resize)
      window.cancelAnimationFrame(frame)
    }
  }, [headerRef])
  return (
    <nav ref={barRef} className="shopping-scroll-bar" data-visible={visible} aria-label="Shopping navigation" aria-hidden={!visible} inert={!visible}>
      <button className="icon" type="button" aria-label="Open navigation" onClick={onMenu}>
        <span className="hamburger-lines" aria-hidden="true"><span /><span /><span /></span>
      </button>
      <StorefrontBrand />
      <button className="icon" type="button" aria-label="Search fish" onClick={onSearch}><Search size={20} /></button>
      <button className="icon" type="button" data-cart-trigger aria-label={`Open cart, ${count} items`} onClick={onCart}><ShoppingBag size={20} />{count > 0 && <sup>{count}</sup>}</button>
    </nav>
  )
}

export function MobileRouteHeader({ config, checkout, onCart, count, onBack }: {
  onBack?: () => void
  config: HeaderVisibility
  checkout: boolean
  onCart: () => void
  count: number
}) {
  const router = useRouter()
  const back = () => {
    if (onBack) return onBack()
    if (window.history.length > 1) router.back()
    else router.push(checkout ? '/cart' : config.variant === 'minimal' ? '/' : '/shop')
  }
  return (
    <header className="mobile-route-header">
      <button type="button" className="icon" aria-label="Go back" onClick={back}><ArrowLeft size={21} /></button>
      {config.variant === 'minimal' && config.title !== 'Complete profile'
        ? <StorefrontBrand />
        : <span className="mobile-route-title">{config.title}</span>}
      {config.action === 'cart' && <button className="icon" type="button" data-cart-trigger aria-label={`Open cart, ${count} items`} onClick={onCart}><ShoppingBag size={20} />{count > 0 && <sup>{count}</sup>}</button>}
      {checkout && <ShieldCheck className="mobile-secure-icon" size={19} aria-label="Secure checkout" />}
    </header>
  )
}

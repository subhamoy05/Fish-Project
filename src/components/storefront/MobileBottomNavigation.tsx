'use client'

import { AnimatePresence, motion } from 'framer-motion'
import { ChevronRight, ShoppingCart } from 'lucide-react'
import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from 'react'
import { money } from '../../store'
import { useLanguage } from '@/lib/i18n'

import styles from './MobileBottomNavigation.module.css'

interface MobileBottomNavigationProps {
  activePath: string
  searching: boolean
  cartCount: number
  images: string[]
  cartTotal: number
  onNavigate: (path: string) => void
  onOpenCart: () => void
  onOpenSearch: () => void
}

const NAV_ITEMS = [
  { id: 'home', label: 'Home', path: '/' },
  { id: 'categories', label: 'Categories', path: '/shop' },
  { id: 'search', label: 'Search', path: '#search' },
  { id: 'orders', label: 'Orders', path: '/orders' },
  { id: 'account', label: 'Account', path: '/account' },
] as const

type NavId = typeof NAV_ITEMS[number]['id']
let navigationHasEntered = false
let lastNavigationIndex = -1

function NavigationIcon({ id }: { id: NavId }) {
  return (
    <svg className={styles[id]} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {id === 'home' && <>
        <path className={styles.houseFill} stroke="none" d="m5 11 7-6 7 6v7.5q0 1.5-1.5 1.5h-11Q5 20 5 18.5Z" />
        <path className={styles.draw} pathLength="1" d="M5 10.5v8.1a1.4 1.4 0 0 0 1.4 1.4h11.2a1.4 1.4 0 0 0 1.4-1.4v-8.1" />
        <path className={styles.roof} d="m3.5 11 8.5-7 4.1 3.4M18.3 9.2l2.2 1.8M9.5 20v-5.5h5V20" />
        <path className={styles.leaf} d="M16 8.1c-.2-3.1 2-4.8 5-5.1-.1 3.1-1.5 5.5-5 5.1Z" />
      </>}
      {id === 'categories' && <>
        <path className={styles.tile} d="M4 6.5Q4 4 6.5 4h3Q11 4 11 6v3.2Q11 11 9 11H6q-2 0-2-2Z" />
        <path className={styles.tile} d="M14 6q0-2 2.2-2h2Q20 4 20 6.4v2.8Q20 11 18 11h-2q-2 0-2-2Z" />
        <path className={styles.tile} d="M4 16q0-2 2-2h3q2 0 2 2v2q0 2-2.5 2h-2Q4 20 4 17.5Z" />
        <path className={styles.tile} d="M14 16q0-2 2-2h2q2 0 2 2.5V18q0 2-2.5 2H16q-2 0-2-2Z" />
      </>}
      {id === 'search' && <>
        <g className={styles.lens}><circle className={styles.draw} pathLength="1" cx="10.5" cy="10.5" r="6.3" />
          <path d="M15 15c2.3 1.2 3.6 2.8 5 4.9" /></g>
        <circle className={styles.ring} cx="10.5" cy="10.5" r="6.3" />
      </>}
      {id === 'orders' && <>
        <path d="M4.5 10.5v7.2l7.5 3.8 7.5-3.8v-7.2M12 15v6.5" />
        <g className={styles.flaps}><path d="m4.5 10.5 7.5 4 7.5-4L12 6.7Z" />
          <path d="m12 6.7-3-2.1-5.7 3.1 1.2 2.8M12 6.7l3-2.1 5.7 3.1-1.2 2.8" /></g>
        <path className={styles.packageLeaf} d="M15 18c0-2 1.4-3 3.4-3.2-.2 2-1.3 3.4-3.4 3.2Z" />
        <path className={styles.check} d="m9.5 10.2 1.8 1.6 3.2-3" />
      </>}
      {id === 'account' && <>
        <circle className={styles.halo} cx="12" cy="12" r="9.4" />
        <circle className={styles.draw} pathLength="1" cx="12" cy="8" r="3.4" />
        <path className={styles.draw} pathLength="1" d="M5.8 19c.5-3.5 2.9-5.3 6.2-5.3s5.7 1.8 6.2 5.3c-3.7 1.6-8.7 1.6-12.4 0Z" />
      </>}
    </svg>
  )
}

export function MobileBottomNavigation({
  activePath,
  searching,
  cartCount,
  images, cartTotal,
  onNavigate,
  onOpenCart,
  onOpenSearch,
}: MobileBottomNavigationProps) {
  const { t } = useLanguage()
  const current = searching ? 'search'
    : activePath === '/' ? 'home'
    : activePath.startsWith('/order/') ? 'orders'
    : NAV_ITEMS.find(item => activePath === item.path || activePath.startsWith(item.path + '/'))?.id
  const currentIndex = NAV_ITEMS.findIndex(item => item.id === current)
  const [replay, setReplay] = useState(0)
  const navContainerRef = useRef<HTMLDivElement>(null)
  const barRef = useRef<HTMLElement>(null)
  const indicatorRef = useRef<HTMLSpanElement>(null)
  const mounted = useRef(false)
  useLayoutEffect(() => {
    const container = navContainerRef.current
    if (!container) return
    const root = document.documentElement
    const measure = () => {
      const height = container.getBoundingClientRect().height
      if (height > 0) root.style.setProperty('--mobile-nav-height', height + 'px')
    }
    measure()
    if (typeof ResizeObserver === 'undefined') return () => { root.style.removeProperty('--mobile-nav-height') }
    const observer = new ResizeObserver(measure)
    observer.observe(container)
    return () => { observer.disconnect(); root.style.removeProperty('--mobile-nav-height') }
  }, [])
  useLayoutEffect(() => {
    // Storefront pages can remount the shell. Continue the slide across that boundary.
    if (!mounted.current && lastNavigationIndex >= 0 && currentIndex >= 0 && lastNavigationIndex !== currentIndex &&
      !matchMedia('(prefers-reduced-motion: reduce)').matches) {
      indicatorRef.current?.animate([
        { transform: `translateX(${lastNavigationIndex * 100}%)` },
        { transform: `translateX(${currentIndex * 100}%)` },
      ], { duration: 360, easing: 'cubic-bezier(.22, 1.25, .36, 1)' })
    }
    mounted.current = true
    lastNavigationIndex = currentIndex
  }, [currentIndex])
  useEffect(() => {
    if (!navigationHasEntered && barRef.current) {
      navigationHasEntered = true
      barRef.current.classList.add(styles.entrance)
    }
  }, [])

  return (
    <>
      {/* Desktop Blinkit-style floating bottom cart bar */}
      <AnimatePresence>
        {cartCount > 0 && (
          <motion.div
            initial={{ y: 24, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: 24, opacity: 0 }}
            transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
            className="fixed inset-x-0 bottom-5 z-40 hidden justify-center px-4 min-[769px]:flex"
            style={{ paddingBottom: 'env(safe-area-inset-bottom, 0px)' }}
          >
            <button
              type="button"
              onClick={onOpenCart}
              aria-label={`View cart, ${cartCount} ${cartCount === 1 ? 'item' : 'items'}, ${money(cartTotal)}`}
              className="flex min-h-[54px] w-full max-w-[460px] items-center justify-between rounded-2xl bg-[#07852C] px-5 py-3 text-white shadow-[0_8px_24px_rgba(7,133,44,0.35)] transition hover:bg-[#067025] active:scale-[0.99]"
            >
              <span className="flex items-center gap-3 text-left">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-white/15">
                  <ShoppingCart size={18} aria-hidden="true" />
                </span>
                <span className="flex flex-col leading-tight">
                  <span className="text-[11px] font-medium text-white/90">
                    {cartCount} {cartCount === 1 ? 'item' : 'items'}
                  </span>
                  <span className="text-[15px] font-bold">{money(cartTotal)}</span>
                </span>
              </span>
              <span className="inline-flex items-center gap-1 text-[14px] font-bold tracking-wide">
                View Cart
                <ChevronRight size={18} aria-hidden="true" />
              </span>
            </button>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Mobile bottom cart bar + navigation */}
      <div ref={navContainerRef} className="shopping-bottom-navigation fixed inset-x-0 bottom-0 z-40 min-[769px]:hidden" data-has-cart={cartCount > 0}>
        <AnimatePresence>
          {cartCount > 0 && (
            <motion.div
              initial={{ y: 24, opacity: 0 }}
              animate={{ y: 0, opacity: 1 }}
              exit={{ y: 24, opacity: 0 }}
              transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
              className="mx-3 mb-2"
            >
              <button
                type="button"
                data-mobile-cart
                onClick={onOpenCart}
                aria-label={`View cart, ${cartCount} ${cartCount === 1 ? 'item' : 'items'}, ${money(cartTotal)}`}
                className="flex min-h-[50px] w-full items-center justify-between rounded-xl bg-[#07852C] px-4 py-2.5 text-white shadow-[0_6px_18px_rgba(7,133,44,0.32)] transition hover:bg-[#067025] active:scale-[0.99]"
              >
                <span className="flex items-center gap-2.5 text-sm font-semibold">
                  {images.length ? (
                    <span className="shop-mini">
                      {images.map((src, i) => (
                        <i key={i} style={{ backgroundImage: 'url(' + JSON.stringify(src) + ')' }} />
                      ))}
                    </span>
                  ) : (
                    <ShoppingCart size={18} aria-hidden="true" />
                  )}
                  <span className="flex flex-col text-left leading-tight">
                    <span className="text-[11px] font-medium text-white/90">
                    <span className="rolling-number" key={cartCount}>{cartCount}</span> {cartCount === 1 ? 'item' : 'items'}
                    </span>
                    <span className="text-[14px] font-bold">{money(cartTotal)}</span>
                  </span>
                </span>
                <span className="inline-flex items-center gap-0.5 text-sm font-bold tracking-wide">
                  View Cart
                  <ChevronRight size={17} aria-hidden="true" />
                </span>
              </button>
            </motion.div>
          )}
        </AnimatePresence>

        <nav ref={barRef} className={styles.bar} aria-label="Mobile navigation" onAnimationEnd={event => {
          if (event.target === event.currentTarget) event.currentTarget.classList.remove(styles.entrance)
        }}>
          <span ref={indicatorRef} className={styles.indicator} data-visible={currentIndex >= 0} style={{ '--index': Math.max(0, currentIndex) } as CSSProperties} aria-hidden="true"><span key={currentIndex} /></span>
          <ul>
            {NAV_ITEMS.map(({ id, label, path }) => {
              const active = current === id
              return (
                <li key={id}>
                  <button
                    type="button"
                    aria-current={active ? 'page' : undefined}
                    onClick={() => {
                      if (active) setReplay(value => value + 1)
                      if (id === 'search') onOpenSearch()
                      else onNavigate(path)
                    }}
                  >
                    <span className={styles.mark} key={active ? replay : 'inactive'}><NavigationIcon id={id} /></span>
                    <span className={styles.label}>{t(label)}</span>
                  </button>
                </li>
              )
            })}
          </ul>
        </nav>
      </div>
    </>
  )
}

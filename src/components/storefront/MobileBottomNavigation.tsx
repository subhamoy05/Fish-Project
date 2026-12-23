'use client'

import { AnimatePresence, motion } from 'framer-motion'
import { ChevronRight, ShoppingCart, House, LayoutGrid, Search, Package, UserRound } from 'lucide-react'
import { money } from '../../store'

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
  { id: 'home', label: 'Home', path: '/', icon: House },
  { id: 'categories', label: 'Categories', path: '/shop', icon: LayoutGrid },
  { id: 'search', label: 'Search', path: '#search', icon: Search },
  { id: 'orders', label: 'Orders', path: '/orders', icon: Package },
  { id: 'account', label: 'Account', path: '/account', icon: UserRound },
] as const

const gestures = {
  home: 'translateX(1.6px) translateY(-1px)',
  categories: 'translateX(-1.8px) rotate(-7deg)',
  search: 'rotate(-12deg)',
  orders: 'translateY(-2px)',
  account: 'scale(1.09)',
}

function animateIcon(button: HTMLButtonElement, id: keyof typeof gestures) {
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
  const target = button.querySelector('[data-motion]') ?? button.querySelector('svg')
  target?.animate([{ transform: 'none' }, { transform: gestures[id] }, { transform: 'none' }],
    { duration: 270, easing: 'ease-in-out' })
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
  const current = searching ? 'search'
    : activePath === '/' ? 'home'
    : activePath.startsWith('/order/') ? 'orders'
    : NAV_ITEMS.find(item => activePath === item.path || activePath.startsWith(item.path + '/'))?.id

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
      <div className="shopping-bottom-navigation fixed inset-x-0 bottom-0 z-40 min-[769px]:hidden" data-has-cart={cartCount > 0}>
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
                      {cartCount} {cartCount === 1 ? 'item' : 'items'}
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

        <nav className={styles.bar} aria-label="Mobile navigation">
          <ul>
            {NAV_ITEMS.map(({ id, label, path, icon: Icon }) => {
              const active = current === id
              return (
                <li key={id}>
                  <button
                    type="button"
                    aria-current={active ? 'page' : undefined}
                    onClick={event => {
                      animateIcon(event.currentTarget, id)
                      if (id === 'search') onOpenSearch()
                      else onNavigate(path)
                    }}
                  >
                    <span className={styles.mark}><Icon size={24} strokeWidth={active ? 2.4 : 1.9} aria-hidden="true" /></span>
                    {label}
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

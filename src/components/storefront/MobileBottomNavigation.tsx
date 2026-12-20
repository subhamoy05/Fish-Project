'use client'

import { AnimatePresence, motion } from 'framer-motion'
import { ShoppingBag } from 'lucide-react'
import { money } from '../../store'

import { WaveHome, FishGrid, TideSearch, CatchBox, WaveAccount } from './SeaIcons'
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
  { id: 'home', label: 'Home', path: '/', icon: WaveHome },
  { id: 'categories', label: 'Categories', path: '/shop', icon: FishGrid },
  { id: 'search', label: 'Search', path: '#search', icon: TideSearch },
  { id: 'orders', label: 'Orders', path: '/orders', icon: CatchBox },
  { id: 'account', label: 'Account', path: '/account', icon: WaveAccount },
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
              className="flex min-h-[48px] w-full items-center justify-between rounded-xl bg-[#0066CC] px-4 py-2.5 text-white shadow-lg transition hover:bg-[#0052A3] active:scale-[0.99]"
            >
              <span className="flex items-center gap-2 text-sm font-semibold">
                {images.length ? <span className="shop-mini">{images.map((src,i)=><i key={i} style={{backgroundImage:'url('+JSON.stringify(src)+')'}}/>)}</span> : <ShoppingBag size={18} aria-hidden="true" />}
                <span>
                  {cartCount} {cartCount === 1 ? 'item' : 'items'} | {money(cartTotal)}
                </span>
              </span>
              <span className="text-sm font-bold tracking-wide">View Cart →</span>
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
                  <span className={styles.mark}><Icon active={active} /></span>
                  {label}
                </button>
              </li>
            )
          })}
        </ul>
      </nav>
    </div>
  )
}

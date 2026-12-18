'use client'

import { AnimatePresence, motion } from 'framer-motion'
import { Grid2X2, Home, Package, Search, ShoppingBag, UserRound } from 'lucide-react'
import { money } from '../../store'

interface MobileBottomNavigationProps {
  activePath: string
  cartCount: number
  cartTotal: number
  onNavigate: (path: string) => void
  onOpenCart: () => void
  onOpenSearch: () => void
}

const NAV_ITEMS = [
  { id: 'home', label: 'Home', path: '/', icon: Home },
  { id: 'categories', label: 'Categories', path: '/shop', icon: Grid2X2 },
  { id: 'search', label: 'Search', path: '#search', icon: Search },
  { id: 'orders', label: 'Orders', path: '/orders', icon: Package },
  { id: 'account', label: 'Account', path: '/account', icon: UserRound },
]

export function MobileBottomNavigation({
  activePath,
  cartCount,
  cartTotal,
  onNavigate,
  onOpenCart,
  onOpenSearch,
}: MobileBottomNavigationProps) {
  const isItemActive = (path: string) => {
    if (path === '/') return activePath === '/'
    if (path === '#search') return false
    return activePath.startsWith(path)
  }

  return (
    <div className="fixed inset-x-0 bottom-0 z-40 md:hidden">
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
                <ShoppingBag size={18} aria-hidden="true" />
                <span>
                  {cartCount} {cartCount === 1 ? 'item' : 'items'} | {money(cartTotal)}
                </span>
              </span>
              <span className="text-sm font-bold tracking-wide">View Cart →</span>
            </button>
          </motion.div>
        )}
      </AnimatePresence>

      <nav
        aria-label="Mobile navigation"
        className="border-t border-[#DCE7F0] bg-white/95 backdrop-blur-md"
        style={{ paddingBottom: 'max(6px, env(safe-area-inset-bottom))' }}
      >
        <ul className="grid grid-cols-5">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon
            const active = isItemActive(item.path)
            return (
              <li key={item.id} className="relative">
                {active && (
                  <motion.span
                    layoutId="mobile-nav-indicator"
                    className="absolute top-0 left-1/2 h-0.5 w-8 -translate-x-1/2 rounded-full bg-[#0066CC]"
                    transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                  />
                )}
                <button
                  type="button"
                  onClick={() => {
                    if (item.id === 'search') {
                      onOpenSearch()
                    } else {
                      onNavigate(item.path)
                    }
                  }}
                  className={`flex min-h-[52px] w-full flex-col items-center justify-center gap-1 px-1 py-1.5 text-[11px] font-medium transition ${
                    active ? 'text-[#0066CC]' : 'text-[#64748B] hover:text-[#102A43]'
                  }`}
                  aria-current={active ? 'page' : undefined}
                >
                  <Icon size={20} strokeWidth={active ? 2.2 : 1.75} aria-hidden="true" />
                  <span>{item.label}</span>
                </button>
              </li>
            )
          })}
        </ul>
      </nav>
    </div>
  )
}

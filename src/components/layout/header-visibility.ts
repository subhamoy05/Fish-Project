export type HeaderVariant = 'full' | 'compact' | 'minimal'

export interface HeaderVisibility {
  variant: HeaderVariant
  title: string
  action: 'cart' | 'account' | 'none'
}

const routes: Array<{ match: RegExp; config: HeaderVisibility }> = [
  { match: /^\/(login|register)(\/|$)/, config: { variant: 'minimal', title: 'Account', action: 'none' } },
  { match: /^\/auth(\/|$)/, config: { variant: 'minimal', title: 'Account', action: 'none' } },
  { match: /^\/product(\/|$)/, config: { variant: 'compact', title: 'Product details', action: 'cart' } },
  { match: /^\/cart(\/|$)/, config: { variant: 'compact', title: 'Your cart', action: 'none' } },
  { match: /^\/checkout(\/|$)/, config: { variant: 'compact', title: 'Checkout', action: 'none' } },
  { match: /^\/orders(\/|$)/, config: { variant: 'compact', title: 'My orders', action: 'none' } },
  { match: /^\/(order|tracking)(\/|$)/, config: { variant: 'compact', title: 'Order details', action: 'none' } },
  { match: /^\/(account|profile)(\/|$)/, config: { variant: 'compact', title: 'My account', action: 'none' } },
  { match: /^\/settings(\/|$)/, config: { variant: 'compact', title: 'Settings', action: 'none' } },
]

export function getHeaderVisibility(pathname: string, completeProfile = false): HeaderVisibility {
  if (completeProfile && /^\/(login|register|auth)(\/|$)/.test(pathname)) {
    return { variant: 'minimal', title: 'Complete profile', action: 'none' }
  }
  const route = routes.find(({ match }) => match.test(pathname))
  if (route) return route.config
  if (pathname === '/' || /^\/(shop|categories|category|search)(\/|$)/.test(pathname)) {
    return { variant: 'full', title: '', action: 'cart' }
  }
  return { variant: 'minimal', title: 'RojFresh', action: 'none' }
}

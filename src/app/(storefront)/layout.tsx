import type { ReactNode } from 'react'

export default function StorefrontLayout({ children }: { children: ReactNode }) {
  return <div className="storefront-route">{children}</div>
}

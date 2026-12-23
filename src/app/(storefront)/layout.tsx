import type { ReactNode } from 'react'
import { StorefrontTheme } from '@/components/layout/StorefrontTheme'

export default function StorefrontLayout({ children }: { children: ReactNode }) {
  return <StorefrontTheme>{children}</StorefrontTheme>
}

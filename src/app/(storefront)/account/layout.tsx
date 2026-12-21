import { StorefrontShell } from '@/components/layout/StorefrontShell'
import './account.css'
import type { Metadata } from 'next'
export const metadata: Metadata = { title: 'My Account', robots: { index: false } }
export default function AccountLayout({ children }: { children: React.ReactNode }) { return <><StorefrontShell />{children}</> }

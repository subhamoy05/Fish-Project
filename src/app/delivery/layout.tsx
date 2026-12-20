import type { Metadata } from 'next'
export const metadata: Metadata = { title: 'Delivery', robots: { index: false, follow: false } }
export default function Layout({children}: {children: React.ReactNode}) { return children }

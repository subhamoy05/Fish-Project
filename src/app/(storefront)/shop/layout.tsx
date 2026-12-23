import type { Metadata } from 'next'
import { breadcrumbs, JsonLd, siteUrl } from '@/lib/seo'
export const metadata: Metadata = { title: 'Shop Fresh Fish', description: 'Browse fresh river fish, sea fish and seafood at RojFresh. Choose your preferred cut for morning delivery.', alternates: { canonical: siteUrl() ? new URL('/shop', siteUrl()).href : undefined } }
export default function ShopLayout({ children }: { children: React.ReactNode }) {
  return <><JsonLd data={breadcrumbs([{ name: 'Home', path: '/' }, { name: 'Shop', path: '/shop' }])} />{children}</>
}

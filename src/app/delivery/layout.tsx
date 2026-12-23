import type { Metadata } from 'next'
import { LanguageProvider, LanguageSelector } from '@/lib/i18n'
export const metadata: Metadata = { title: 'Delivery', robots: { index: false, follow: false } }
export default function Layout({children}: {children: React.ReactNode}) {
  return <LanguageProvider><LanguageSelector />{children}</LanguageProvider>
}

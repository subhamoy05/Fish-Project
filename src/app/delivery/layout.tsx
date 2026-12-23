import type { Metadata } from 'next'
import { LanguageProvider } from '@/lib/i18n'
export const metadata: Metadata = { title: 'Delivery', robots: { index: false, follow: false } }
export default function Layout({children}: {children: React.ReactNode}) {
  return <LanguageProvider>{children}</LanguageProvider>
}

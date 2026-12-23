import './admin.css'
import type { ReactNode } from 'react'
import { LanguageProvider, LanguageSelector } from '@/lib/i18n'

export const metadata = { title: 'Administration', robots: { index: false, follow: false } }

export default function AdminLayout({ children }: { children: ReactNode }) {
  return <LanguageProvider><LanguageSelector /><div className="admin-route">{children}</div></LanguageProvider>
}

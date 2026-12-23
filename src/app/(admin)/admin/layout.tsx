import './admin.css'
import type { ReactNode } from 'react'
import { LanguageProvider } from '@/lib/i18n'

export const metadata = { title: 'Administration', robots: { index: false, follow: false } }

export default function AdminLayout({ children }: { children: ReactNode }) {
  return <LanguageProvider><div className="admin-route">{children}</div></LanguageProvider>
}

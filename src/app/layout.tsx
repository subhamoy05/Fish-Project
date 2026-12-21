import type { Metadata } from 'next'
import { BRAND } from '@/lib/brand'
import '@/styles/globals.css'
import '@/styles/loading.css'
import { GlobalLoader } from '@/components/loading/GlobalLoader'

export const metadata: Metadata = {
  title: {
    default: `${BRAND.name} | Fresh Fish Delivery Every Morning`,
    template: `%s | ${BRAND.name}`,
  },
  description:
    'Order fresh fish online from RojFresh. Choose your preferred cut and enjoy convenient next-morning doorstep delivery.',
  applicationName: BRAND.name,
  appleWebApp: { capable: true, title: BRAND.name },
  twitter: { card: 'summary', title: `${BRAND.name} | Fresh Fish Delivery Every Morning`, description: 'Order fresh fish online from RojFresh for next-morning doorstep delivery.' },
  openGraph: {
    title: `${BRAND.name} | Fresh Fish Delivery Every Morning`,
    description:
      'Freshly sourced fish delivered during the next available morning delivery schedule.',
    type: 'website',
    locale: 'en_IN',
    siteName: BRAND.name,
  },
}

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body className="bg-white text-[#102A43] antialiased selection:bg-[#EAF6FF] selection:text-[#003B73]">
        <GlobalLoader />
        {children}
      </body>
    </html>
  )
}

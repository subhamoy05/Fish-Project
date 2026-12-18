import type { Metadata } from 'next'
import '../styles.css'

export const metadata: Metadata = {
  title: {
    default: 'TazaMachh | Order Today. Fresh Tomorrow.',
    template: '%s | TazaMachh',
  },
  description:
    'Order market-fresh fish today for next-morning delivery in Sodepur, Agarpara, Kamarhati & Belgharia. Hygienically cleaned, custom-cut & delivered fresh.',
  openGraph: {
    title: 'TazaMachh | Order Today. Fresh Tomorrow.',
    description:
      'Freshly sourced fish delivered during the next available morning delivery schedule.',
    type: 'website',
    locale: 'en_IN',
    siteName: 'TazaMachh',
  },
}

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body className="bg-white text-[#102A43] antialiased selection:bg-[#EAF6FF] selection:text-[#003B73]">
        {children}
      </body>
    </html>
  )
}

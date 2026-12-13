import type { Metadata } from 'next'
import '../styles.css'

export const metadata: Metadata = {
  title: 'TazaMachh | Fresh fish, delivered tomorrow',
  description: 'Order market-fresh fish for next-morning delivery with TazaMachh.',
}

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="en"><body>{children}</body></html>
}

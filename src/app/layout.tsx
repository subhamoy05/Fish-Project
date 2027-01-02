import type { Metadata } from 'next'
import { BRAND } from '@/lib/brand'
import '@fontsource/noto-sans-bengali/bengali-400.css'
import '@fontsource/noto-sans-bengali/bengali-600.css'
import '@fontsource/noto-sans-bengali/bengali-700.css'
import '@fontsource/noto-sans-devanagari/devanagari-400.css'
import '@fontsource/noto-sans-devanagari/devanagari-600.css'
import '@fontsource/noto-sans-devanagari/devanagari-700.css'
import '@/styles/globals.css'
import '@/styles/loading.css'
import { RojFreshSplash } from '@/components/loading/RojFreshSplash'
import { homeTitle, homeDescription, isPreview, JsonLd, siteUrl } from '@/lib/seo'

const origin = siteUrl()

export const metadata: Metadata = {
  metadataBase: origin ? new URL(origin) : undefined,
  title: {
    default: homeTitle,
    template: `%s | ${BRAND.name}`,
  },
  description: homeDescription,
  robots: isPreview() || !origin ? { index: false, follow: false } : undefined,
  icons: {
    icon: [
      { url: '/favicon-32x32.png?v=rf1', sizes: '32x32', type: 'image/png' },
      { url: '/logo-mark.svg?v=rf1', sizes: 'any', type: 'image/svg+xml' },
    ],
    apple: [{ url: '/apple-touch-icon.png?v=rf1', sizes: '180x180', type: 'image/png' }],
  },
  applicationName: BRAND.name,
  verification: process.env.GOOGLE_SITE_VERIFICATION ? { google: process.env.GOOGLE_SITE_VERIFICATION } : undefined,
  appleWebApp: { capable: true, title: BRAND.name },
  twitter: { card: 'summary_large_image', title: homeTitle, description: homeDescription, images: ['/social-share.jpg'] },
  openGraph: {
    title: homeTitle,
    description: homeDescription,
    images: [{ url: '/social-share.jpg', width: 1200, height: 630, alt: 'RojFresh – Order Today, Fresh Tomorrow' }],
    type: 'website',
    locale: 'en_IN',
    siteName: BRAND.name,
  },
}

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <meta name="theme-color" content="#F5FAFC" />
        <script dangerouslySetInnerHTML={{ __html: `(function(){try{var q=new URLSearchParams(location.search).get('lang');var l=q||localStorage.getItem('rojfresh-language');if(l==='en'||l==='hi'||l==='bn')document.documentElement.lang=l}catch(e){}})();` }} />
        <script dangerouslySetInnerHTML={{ __html: `(function(){try{var p=localStorage.getItem('rojfresh-appearance');var d=p==='dark'||(p==='system'&&matchMedia('(prefers-color-scheme: dark)').matches);document.documentElement.dataset.appearance=d?'dark':'light';var m=document.querySelector('meta[name="theme-color"]');if(m)m.content=d?'#081D29':'#F5FAFC'}catch(e){}})();` }} />
      </head>
      <body className="antialiased">
        <RojFreshSplash />
        {origin && !isPreview() && <JsonLd data={[
          { '@context': 'https://schema.org', '@type': 'Organization', name: BRAND.name, url: origin, logo: new URL('/logo.svg', origin).href },
          { '@context': 'https://schema.org', '@type': 'WebSite', name: BRAND.name, url: origin },
        ]} />}
        {children}
      </body>
    </html>
  )
}

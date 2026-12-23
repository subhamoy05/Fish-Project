import type { MetadataRoute } from 'next'
import { isPreview, siteUrl } from '@/lib/seo'

export default function robots(): MetadataRoute.Robots {
  const origin = siteUrl()
  if (isPreview() || !origin) return { rules: { userAgent: '*', disallow: '/' } }
  return {
    rules: { userAgent: '*', allow: '/', disallow: ['/api/', '/account', '/admin', '/super-admin', '/delivery', '/checkout', '/cart', '/orders', '/order/', '/auth/', '/reset-password'] },
    sitemap: new URL('/sitemap.xml', origin).href,
  }
}

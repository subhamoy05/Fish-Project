import { policyLinks } from './legal-policies'

export const homeTitle = 'RojFresh – Fresh Fish Online | Morning Home Delivery'
export const homeDescription = 'Order fresh fish online from RojFresh today and receive it tomorrow morning in Sodepur, Agarpara, Kamarhati, and Belgharia.'

// Only a configured production origin is eligible for canonical URLs.
export function siteUrl(): string | undefined {
  const value = process.env.NEXT_PUBLIC_SITE_URL?.trim() || process.env.SITE_URL?.trim()
  if (!value) return undefined
  try {
    const url = new URL(value)
    if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password) return undefined
    return url.origin
  } catch { return undefined }
}

export function isPreview() {
  return process.env.VERCEL_ENV === 'preview' || process.env.VERCEL_ENV === 'development'
}

export function breadcrumbs(items: { name: string; path: string }[]) {
  const base = siteUrl()
  if (!base || isPreview()) return null
  return {
    '@context': 'https://schema.org', '@type': 'BreadcrumbList',
    itemListElement: items.map((item, i) => ({
      '@type': 'ListItem', position: i + 1, name: item.name, item: new URL(item.path, base).href,
    })),
  }
}

export function JsonLd({ data }: { data: unknown }) {
  if (!data) return null
  return <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(data).replace(/</g, '\\u003c') }} />
}

export const publicPolicyPaths = policyLinks.map(p => '/policies/' + p.slug)

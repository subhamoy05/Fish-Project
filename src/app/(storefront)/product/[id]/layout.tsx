import type { Metadata } from 'next'
import { cache } from 'react'
import { createSupabaseAdmin } from '@/lib/supabase-server'
import { loadCatalogDataset } from '@/lib/storefront-data'
import { breadcrumbs, isPreview, JsonLd, siteUrl } from '@/lib/seo'

const getProduct = cache(async (id: string) => {
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) return null
  const admin = createSupabaseAdmin()
  if (!admin) return null
  try { return (await loadCatalogDataset(admin, false, id)).products[0] ?? null }
  catch { return null }
})

type Props = { params: Promise<{ id: string }>; children: React.ReactNode }

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { id } = await params
  const product = await getProduct(id)
  const base = siteUrl()
  if (!product) return { title: 'Product unavailable', robots: { index: false } }
  return {
    title: product.seoTitle || product.nameEn + ' | Fresh Fish',
    description: product.seoDescription || product.shortDescription || product.descriptionEn || 'Order ' + product.nameEn + ' from RojFresh for morning delivery.',
    alternates: { canonical: base ? new URL('/product/' + encodeURIComponent(id), base).href : undefined },
  }
}

export default async function ProductLayout({ params, children }: Props) {
  const { id } = await params
  const product = await getProduct(id)
  const base = siteUrl()
  const path = '/product/' + encodeURIComponent(id)
  const data = product && base && !isPreview() && product.effectivePricePaise > 0 ? {
    '@context': 'https://schema.org', '@type': 'Product', name: product.nameEn,
    description: product.descriptionEn || product.shortDescription || product.nameEn,
    ...(product.imagePath ? { image: new URL(product.imagePath, base).href } : {}),
    offers: { '@type': 'Offer', priceCurrency: 'INR', price: (product.effectivePricePaise / 100).toFixed(2),
      availability: 'https://schema.org/' + (product.inStock ? 'InStock' : 'OutOfStock'), url: new URL(path, base).href },
  } : null
  return <><JsonLd data={data} />{product && <JsonLd data={breadcrumbs([{ name: 'Home', path: '/' }, { name: 'Shop', path: '/shop' }, { name: product.nameEn, path }])} />}{children}</>
}

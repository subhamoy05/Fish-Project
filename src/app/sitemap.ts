import type { MetadataRoute } from 'next'
import { isPreview, publicPolicyPaths, siteUrl } from '@/lib/seo'
import { createSupabaseAdmin } from '@/lib/supabase-server'

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const origin = siteUrl()
  if (!origin || isPreview()) return []
  const paths = ['/', '/shop', ...publicPolicyPaths]
  const admin = createSupabaseAdmin()
  if (admin) {
    const { data, error } = await admin.from('products').select('id').eq('active', true)
    if (!error) paths.push(...(data ?? []).map(p => '/product/' + encodeURIComponent(p.id)))
  }
  return paths.map(path => ({ url: new URL(path, origin).href }))
}

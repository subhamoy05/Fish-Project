import { NextResponse } from 'next/server'
import { loadCatalogDataset } from '@/lib/storefront-data'
import { requireStaffRole, STAFF_ROLES, readBusinessSetting } from '@/lib/supabase-server'
import type { ProductMetadataOverride } from '@/lib/platform-types'

export const dynamic = 'force-dynamic'
export async function GET(request: Request) {
  const auth = await requireStaffRole(request, STAFF_ROLES)
  if (!auth.ok) return auth.response
  const params = new URL(request.url).searchParams
  const page = Math.max(0, Math.min(100000, Number.parseInt(params.get('page') ?? '0', 10) || 0))
  const size = params.get('export') === '1' ? 100 : 12
  const search = (params.get('search') ?? '').trim().slice(0,80).toLowerCase()
  const category = params.get('category') ?? ''
  const status = params.get('status') ?? 'all'
  let query = auth.admin.from('products').select('id', { count: 'exact' })
  if (status !== 'archived' && status !== 'featured') query = query.eq('archived', false)
  if (status === 'archived') query = query.eq('archived', true)
  if (status === 'published') query = query.eq('active', true)
  if (status === 'draft') query = query.eq('active', false)
  if (status === 'featured') query = query.eq('featured', true)
  if (search || /^[0-9a-f-]{36}$/i.test(category)) {
    const [metadata, categories] = await Promise.all([
      readBusinessSetting<Record<string, ProductMetadataOverride>>(auth.admin, 'product_metadata', {}, true),
      search ? auth.admin.from('categories').select('id,name') : Promise.resolve({ data: [], error: null }),
    ])
    if (categories.error) return NextResponse.json({ error: 'Category search failed.' }, { status: 500 })
    const categoryMatches = new Set((categories.data ?? []).filter(c => String(c.name?.en ?? '').toLowerCase().includes(search)).map(c => c.id))
    const extra = Object.entries(metadata).filter(([,m]) =>
      search && (m.aliases ?? []).some(a => a.toLowerCase().includes(search))
    ).map(([id]) => id)
    if (category && /^[0-9a-f-]{36}$/i.test(category)) {
      const ids = Object.entries(metadata).filter(([,m]) => m.extraCategoryIds?.includes(category)).map(([id]) => id)
      query = query.or('category_id.eq.' + category + (ids.length ? ',id.in.(' + ids.join(',') + ')' : ''))
    }
    if (search) {
      const safe = search.replace(/[^\p{L}\p{N} .-]/gu, '')
      const pattern = '%'+safe+'%'
      const filters = ['sku.ilike."' + pattern + '"','slug.ilike."' + pattern + '"',
        'name->>en.ilike."' + pattern + '"','name->>bn.ilike."' + pattern + '"','name->>hi.ilike."' + pattern + '"']
      if (extra.length) filters.push('id.in.(' + extra.join(',') + ')')
      if (categoryMatches.size) filters.push('category_id.in.(' + [...categoryMatches].join(',') + ')')
      query = query.or(filters.join(','))
    }
  }
  const sort = params.get('sort')
  query = sort === 'name' ? query.order('name->>en') : sort === 'sku' ? query.order('sku') : query.order('featured', { ascending: false })
  const { data, count, error } = await query.order('created_at').order('id')
    .range(page * size, page * size + size - 1)
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  try {
    const catalog = await loadCatalogDataset(auth.admin, true, undefined, (data ?? []).map(p => p.id))
    const byId = new Map(catalog.products.map(p => [p.id, p]))
    return NextResponse.json({ products: (data ?? []).flatMap(p => byId.has(p.id) ? [byId.get(p.id)!] : []), total: count ?? 0 },
      { headers: { 'Cache-Control': 'no-store' } })
  } catch {
    return NextResponse.json({ error: 'Unable to load products.' }, { status: 500 })
  }
}

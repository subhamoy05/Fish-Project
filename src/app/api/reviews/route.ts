import { createSupabaseAdmin, requireAuthUser, requireStaffRole } from '@/lib/supabase-server'
import { compressReviewImage } from '@/lib/review-images'
import { reviewTags } from '@/lib/review-tags'
import { mapOrderRow } from '@/lib/order-details'
import type { SupabaseClient } from '@supabase/supabase-js'

const bucket = 'review-images'
const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i
const error = (message = 'Unable to load reviews. Please retry.', status = 500) =>
  Response.json({ error: message }, { status })
const invalid = () => error('Check your review details and try again.', 400)
const json = (data: unknown) => Response.json(data, { headers: { 'Cache-Control': 'private, no-store' } })
const itemFields = 'id,quantity,gross_grams,preparation,products(name,image_path,slug)'
const fields = 'id,rating,body,tags,created_at,reply,freshness,cutting,packaging'
export async function GET(request: Request) {
  const params = new URL(request.url).searchParams
  const product = params.get('product')
  const staff = params.get('scope') === 'admin'
  const order = params.get('order')
  const db = createSupabaseAdmin()
  if (!db) return error()
  const start = Number(params.get('offset') || 0)
  if (!Number.isSafeInteger(start) || start < 0) return invalid()
  const size = order && !product && !staff ? 1000 : 10
  let summary, analytics, items
  let query = db.from('reviews').select(fields + ',approved,profiles(full_name)')
  if (product) {
    if (!uuid.test(product)) return invalid()
    const stats = await db.from('product_ratings').select('*').eq('product_id', product).maybeSingle()
    if (stats.error) return error()
    summary = stats.data
    query = query.eq('product_id', product).eq('published', true)
    if (params.get('photos') === 'yes') query = query.neq('approved', '{}')
  } else {
    const auth = staff ? await requireStaffRole(request) : await requireAuthUser(request)
    if (!auth.ok) return auth.response
    const reports = params.get('status') === 'reported'
    const extra = staff ? ',review_reports' + (reports ? '!inner' : '') + '(reason,created_at),profiles(full_name)' : ''
    query = db
      .from('reviews')
      .select(
        fields +
          ',approved,photos,revision,order_item_id,status,reason,order_items(' +
          itemFields +
          '),products(name)' +
          extra,
      )
    if (staff) {
      const stats = await db.from('review_analytics').select('*').order('product')
      if (stats.error) return error()
      analytics = stats.data
      if (!reports && params.get('status')) query = query.eq('status', params.get('status'))
      const term = params
        .get('q')
        ?.trim()
        .slice(0, 80)
        .replace(/[^\p{L}\p{N} ]/gu, '')
      if (term) {
        const ids = analytics
          .filter((a) => a.product?.toLowerCase().includes(term.toLowerCase()))
          .map((a) => a.product_id)
        query = query.or('body.ilike.*' + term + '*' + (ids.length ? ',product_id.in.(' + ids.join(',') + ')' : ''))
      }
    } else {
      query = query.eq('customer_id', auth.user.id)
      if (order) {
        if (!uuid.test(order)) return invalid()
        const result = await db
          .from('orders')
          .select('order_items(' + itemFields + ')')
          .eq('id', order)
          .eq('customer_id', auth.user.id)
          .eq('status', 'delivered')
          .maybeSingle()
        if (!result.data) return error('Delivered purchase required.', 403)
        items = mapOrderRow(result.data as unknown as Record<string, unknown>).items
        query = query.eq('order_id', order)
      }
    }
  }
  if (params.get('stars')) query = query.eq('rating', Number(params.get('stars')))
  const sort = params.get('sort')
  if (sort === 'highest' || sort === 'lowest') query = query.order('rating', { ascending: sort === 'lowest' })
  const { data, error: failed } = await query
    .order('created_at', { ascending: false })
    .order('id')
    .range(start, start + size)
  if (failed) return error()
  const rows = data.slice(0, size) as unknown as Array<{
    id: string
    approved: string[]
    photos: string[]
    profiles?: { full_name: string }
    products?: { name: { en: string } }
    order_items?: Record<string, unknown>
  }>
  const logs =
    staff && !product && rows.length
      ? await db
          .from('review_audit')
          .select('review_id,actor,action,reason,created_at,details')
          .in(
            'review_id',
            rows.map((r) => r.id),
          )
          .order('created_at', { ascending: false })
      : null
  if (logs?.error) return error()
  const paths = rows.flatMap((r) => (product ? r.approved : r.photos))
  const signed = paths.length ? await db.storage.from(bucket).createSignedUrls(paths, 1800) : null
  if (signed?.error) return error()
  const reviews = rows.map((row) => {
    const { profiles, order_items, products, approved, photos, ...r } = row
    const name = Array.from(String(profiles?.full_name ?? '').trim())[0]
    return {
      ...r,
      name: name && /\p{L}/u.test(name) ? name + '•••' : 'Customer',
      item: order_items ? mapOrderRow({ order_items: [order_items] }).items[0] : undefined,
      product: products?.name?.en,
      logs: logs?.data.filter((l) => l.review_id === r.id),
      images: ((product ? approved : photos) as string[]).map((path) => ({
        path: product ? undefined : path,
        url: signed?.data?.find((s) => s.path === path)?.signedUrl,
        approved: approved.includes(path),
      })),
    }
  })
  return json({ items, reviews, summary, analytics, more: data.length > size })
}

async function cleanup(db: SupabaseClient) {
  const { data } = await db.from('review_cleanup').select('path').lte('due', new Date().toISOString()).limit(50)
  if (data?.length) {
    const paths = data.map((d) => d.path)
    const result = await db.storage.from(bucket).remove(paths)
    if (!result.error) await db.from('review_cleanup').delete().in('path', paths)
  }
}

export async function POST(request: Request) {
  if (request.headers.get('x-review') !== '1') return invalid()
  const auth = await requireAuthUser(request)
  if (!auth.ok) return auth.response
  const { admin: db, user } = auth
  if (user.is_anonymous) return error('Sign in to continue.', 403)
  const length = Number(request.headers.get('content-length'))
  if (!length || length > 16 * 1024 * 1024) return error('Upload up to three images, 5 MB each.', 413)
  const form = await request.formData().catch(() => null)
  if (!form) return invalid()
  const op = String(form.get('op'))
  const id = String(form.get('id'))
  const item = String(form.get('item'))
  const reason = String(form.get('reason') ?? '').trim()
  const revision = Number(form.get('revision'))
  const files = form.getAll('file')
  const photos = form.getAll('photos').map(String)
  const tags = form.getAll('tags').map(String)
  const body = String(form.get('body') ?? '').trim()
  const score = (k: string) => (form.get(k) ? Number(form.get(k)) : null)
  const rating = score('rating'),
    freshness = score('freshness'),
    cutting = score('cutting'),
    packaging = score('packaging')
  if (
    !['create', 'edit', 'delete', 'report', 'reply', 'publish', 'reject', 'resolve'].includes(op) ||
    !(op === 'create' ? uuid.test(item) : uuid.test(id))
  )
    return invalid()
  if (
    ['publish', 'reject', 'reply', 'resolve'].includes(op) &&
    !auth.roles.some((r) => r === 'admin' || r === 'super_admin')
  )
    return error('Admin access required.', 403)
  if (reason.length > 1000 || photos.length + files.length > 3 || new Set(photos).size !== photos.length)
    return invalid()
  const uploading = op === 'create' || op === 'edit'
  if (uploading) {
    if (!auth.roles.includes('customer') || !uuid.test(item)) return error('Customer purchase required.', 403)
    if (
      !rating ||
      [rating, freshness, cutting, packaging].some((n) => n !== null && (!Number.isInteger(n) || n < 1 || n > 5)) ||
      body.length > 2000 ||
      tags.length > reviewTags.length ||
      tags.some((t) => !reviewTags.includes(t))
    )
      return invalid()
    const purchase = await db
      .from('order_items')
      .select('id,orders!inner(customer_id,status)')
      .eq('id', item)
      .eq('orders.customer_id', user.id)
      .eq('orders.status', 'delivered')
      .maybeSingle()
    if (!purchase.data) return error('Delivered purchase required.', 403)
    if (op === 'create') {
      if (photos.length) return invalid()
      const existing = await db.from('reviews').select('id').eq('order_item_id', item).maybeSingle()
      if (existing.error) return error()
      if (existing.data) return error('Already submitted. Refresh to view.', 409)
    }
    if (op === 'edit') {
      const current = await db
        .from('reviews')
        .select('photos')
        .eq('customer_id', user.id)
        .eq('id', id)
        .eq('order_item_id', item)
        .eq('revision', revision)
        .maybeSingle()
      if (!current.data || photos.some((p) => !current.data?.photos.includes(p)))
        return error('Refresh your reviews and retry.', 409)
    }
    for (const file of files) {
      if (typeof file === 'string') return invalid()
      const bytes = await compressReviewImage(file).catch(() => null)
      if (!bytes) return error('Choose a valid JPEG, PNG or WebP up to 5 MB and 25 megapixels.', 400)
      const path = crypto.randomUUID() + '.webp'
      const queued = await db.from('review_cleanup').insert({ path, due: new Date(Date.now() + 3600000).toISOString() })
      if (queued.error) return error()
      const uploaded = await db.storage.from(bucket).upload(path, bytes, { contentType: 'image/webp' })
      if (uploaded.error) return error('Photo upload failed. Please retry.')
      photos.push(path)
    }
  }
  const payload = {
    id,
    item,
    reason,
    revision,
    photos,
    ...(uploading ? { rating, freshness, cutting, packaging, tags, body } : {}),
  }
  const result = await db.rpc('change_review', { actor_id: user.id, op, payload })
  await cleanup(db)
  if (result.error)
    return error(
      result.error.code === '23505'
        ? 'Already submitted. Refresh to view.'
        : 'Unable to save. Check your access and refresh before retrying.',
      409,
    )
  return json({ ok: true })
}

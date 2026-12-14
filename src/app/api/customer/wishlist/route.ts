import { NextResponse } from 'next/server'
import { isMissingTableError, requireAuthUser } from '../../../../lib/supabase-server'

export const dynamic = 'force-dynamic'

export async function GET(request: Request) {
  const auth = await requireAuthUser(request)
  if (!auth.ok) return auth.response

  const { data, error } = await auth.admin
    .from('wishlist_items')
    .select('product_id,created_at')
    .eq('customer_id', auth.user.id)
    .order('created_at', { ascending: false })

  if (error) {
    if (isMissingTableError(error)) {
      return NextResponse.json({ productIds: [], migrationPending: true })
    }
    return NextResponse.json({ error: error.message }, { status: 500 })
  }

  return NextResponse.json({ productIds: (data ?? []).map(r => r.product_id) })
}

export async function POST(request: Request) {
  const auth = await requireAuthUser(request)
  if (!auth.ok) return auth.response

  const body = (await request.json().catch(() => ({}))) as {
    action?: 'toggle' | 'merge'
    productId?: string
    productIds?: string[]
  }

  if (body.action === 'merge') {
    const ids = [...new Set((body.productIds ?? []).filter(Boolean))]
    if (ids.length > 0) {
      const { data: validProducts } = await auth.admin
        .from('products')
        .select('id')
        .in('id', ids)
        .eq('active', true)

      const rows = (validProducts ?? []).map(p => ({
        customer_id: auth.user.id,
        product_id: p.id,
      }))
      if (rows.length > 0) {
        const { error } = await auth.admin
          .from('wishlist_items')
          .upsert(rows, { onConflict: 'customer_id,product_id' })
        if (error && isMissingTableError(error)) {
          return NextResponse.json({ productIds: ids, migrationPending: true })
        }
      }
    }
  } else if (body.productId) {
    const { data: existing, error: findErr } = await auth.admin
      .from('wishlist_items')
      .select('id')
      .eq('customer_id', auth.user.id)
      .eq('product_id', body.productId)
      .maybeSingle()

    if (findErr && isMissingTableError(findErr)) {
      return NextResponse.json({ productIds: [], migrationPending: true })
    }

    if (existing) {
      await auth.admin.from('wishlist_items').delete().eq('id', existing.id)
    } else {
      await auth.admin.from('wishlist_items').insert({
        customer_id: auth.user.id,
        product_id: body.productId,
      })
    }
  }

  const { data: rows } = await auth.admin
    .from('wishlist_items')
    .select('product_id')
    .eq('customer_id', auth.user.id)
    .order('created_at', { ascending: false })

  return NextResponse.json({ productIds: (rows ?? []).map(r => r.product_id) })
}

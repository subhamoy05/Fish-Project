import { NextResponse } from 'next/server'
import { isMissingTableError, requireAuthUser } from '../../../../lib/supabase-server'

export const dynamic = 'force-dynamic'

type CartSyncItem = {
  productId: string
  grams: number
  preparationCode?: string
  preparationLabel: string
  quantity: number
}

const PREP_CODE_BY_LABEL: Record<string, string> = {
  'Whole Fish': 'whole',
  'Cleaned Fish': 'cleaned_whole',
  'Curry Cut': 'curry_cut',
  'Fry Cut': 'small_pieces',
  'Large Pieces': 'large_pieces',
}

export async function GET(request: Request) {
  const auth = await requireAuthUser(request)
  if (!auth.ok) return auth.response

  const { data, error } = await auth.admin
    .from('cart_items')
    .select('id,product_id,variant_id,grams,preparation_code,preparation_label,quantity,updated_at')
    .eq('customer_id', auth.user.id)
    .order('created_at', { ascending: true })

  if (error) {
    if (isMissingTableError(error)) {
      return NextResponse.json({ items: [], migrationPending: true })
    }
    return NextResponse.json({ error: error.message }, { status: 500 })
  }

  return NextResponse.json({ items: data ?? [] })
}

export async function POST(request: Request) {
  const auth = await requireAuthUser(request)
  if (!auth.ok) return auth.response

  const body = (await request.json().catch(() => ({}))) as {
    mode?: 'merge' | 'replace' | 'upsert_one'
    items?: CartSyncItem[]
  }

  const mode = body.mode ?? 'merge'
  const items = Array.isArray(body.items) ? body.items : []

  if (mode === 'replace') {
    const delRes = await auth.admin.from('cart_items').delete().eq('customer_id', auth.user.id)
    if (delRes.error) {
      if (isMissingTableError(delRes.error)) {
        return NextResponse.json({ items: [], migrationPending: true })
      }
      return NextResponse.json({ error: delRes.error.message }, { status: 500 })
    }
  }

  if (items.length > 0) {
    const productIds = [...new Set(items.map(i => i.productId).filter(Boolean))]
    const { data: variants } = await auth.admin
      .from('product_variants')
      .select('id,product_id,grams,active')
      .in('product_id', productIds)
      .eq('active', true)

    const { data: existingRows, error: existingErr } = await auth.admin
      .from('cart_items')
      .select('product_id,grams,preparation_code,quantity')
      .eq('customer_id', auth.user.id)

    if (existingErr && isMissingTableError(existingErr)) {
      return NextResponse.json({ items: [], migrationPending: true })
    }

    const existingMap = new Map<string, number>()
    for (const r of existingRows ?? []) {
      existingMap.set(`${r.product_id}:${r.grams}:${r.preparation_code}`, r.quantity)
    }

    const upserts: Array<Record<string, unknown>> = []
    for (const item of items) {
      const grams = Math.round(Number(item.grams))
      const qty = Math.min(99, Math.max(1, Math.round(Number(item.quantity))))
      const prepLabel = String(item.preparationLabel || 'Curry Cut').trim()
      const prepCode = String(item.preparationCode || PREP_CODE_BY_LABEL[prepLabel] || 'curry_cut').trim()
      const matchedVariant = (variants ?? []).find(
        v => v.product_id === item.productId && v.grams === grams
      )
      if (!matchedVariant) continue

      const key = `${item.productId}:${grams}:${prepCode}`
      const mergedQty =
        mode === 'merge' ? Math.min(99, (existingMap.get(key) ?? 0) + qty) : qty

      upserts.push({
        customer_id: auth.user.id,
        product_id: item.productId,
        variant_id: matchedVariant.id,
        grams,
        preparation_code: prepCode,
        preparation_label: prepLabel,
        quantity: mergedQty,
        updated_at: new Date().toISOString(),
      })
    }

    if (upserts.length > 0) {
      const { error: upsertErr } = await auth.admin
        .from('cart_items')
        .upsert(upserts, { onConflict: 'customer_id,product_id,grams,preparation_code' })
      if (upsertErr) {
        return NextResponse.json({ error: upsertErr.message }, { status: 400 })
      }
    }
  }

  const { data: finalRows } = await auth.admin
    .from('cart_items')
    .select('id,product_id,variant_id,grams,preparation_code,preparation_label,quantity,updated_at')
    .eq('customer_id', auth.user.id)
    .order('created_at', { ascending: true })

  return NextResponse.json({ items: finalRows ?? [] })
}

export async function DELETE(request: Request) {
  const auth = await requireAuthUser(request)
  if (!auth.ok) return auth.response

  const url = new URL(request.url)
  const productId = url.searchParams.get('productId')

  let query = auth.admin.from('cart_items').delete().eq('customer_id', auth.user.id)
  if (productId) {
    query = query.eq('product_id', productId)
  }
  const { error } = await query
  if (error && !isMissingTableError(error)) {
    return NextResponse.json({ error: error.message }, { status: 500 })
  }
  return NextResponse.json({ cleared: true })
}

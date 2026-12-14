import { NextResponse } from 'next/server'
import { STAFF_ROLES, requireStaffRole, writeAuditLog } from '../../../../../lib/supabase-server'

export async function POST(request: Request) {
  const auth = await requireStaffRole(request, STAFF_ROLES)
  if (!auth.ok) return auth.response

  const body = (await request.json().catch(() => ({}))) as {
    action: 'activate' | 'deactivate' | 'adjust_price_percent' | 'set_stock' | 'import_csv'
    productIds?: string[]
    percent?: number
    stockGrams?: number
    rows?: Array<{
      nameEn: string
      nameBn?: string
      sku: string
      slug?: string
      sellingPriceRupees: number
      purchasePriceRupees?: number
      active?: boolean
    }>
  }

  const today = new Date().toISOString().slice(0, 10)

  if (body.action === 'activate' || body.action === 'deactivate') {
    const ids = body.productIds ?? []
    if (!ids.length) return NextResponse.json({ error: 'Select at least one product.' }, { status: 400 })
    const active = body.action === 'activate'
    const { error } = await auth.admin
      .from('products')
      .update({ active, updated_at: new Date().toISOString() })
      .in('id', ids)
    if (error) return NextResponse.json({ error: error.message }, { status: 400 })
    await writeAuditLog(auth.admin, auth.user.id, `products.bulk_${body.action}`, 'products', null, { ids })
    return NextResponse.json({ updated: ids.length })
  }

  if (body.action === 'adjust_price_percent') {
    const ids = body.productIds ?? []
    const pct = Number(body.percent ?? 0)
    if (!ids.length || !Number.isFinite(pct) || pct <= -90 || pct > 500) {
      return NextResponse.json({ error: 'Select products and a valid percentage adjustment.' }, { status: 400 })
    }
    const { data: prices } = await auth.admin
      .from('daily_prices')
      .select('product_id,purchase_price_paise,selling_price_paise,effective_date')
      .in('product_id', ids)
      .order('effective_date', { ascending: false })

    const latest = new Map<string, { purchase: number; selling: number }>()
    for (const r of prices ?? []) {
      if (!latest.has(r.product_id)) {
        latest.set(r.product_id, { purchase: r.purchase_price_paise ?? 0, selling: r.selling_price_paise ?? 0 })
      }
    }

    for (const id of ids) {
      const cur = latest.get(id) ?? { purchase: 0, selling: 0 }
      const nextSell = Math.max(0, Math.round(cur.selling * (1 + pct / 100)))
      await auth.admin.from('daily_prices').upsert(
        {
          product_id: id,
          effective_date: today,
          purchase_price_paise: cur.purchase,
          selling_price_paise: nextSell,
          created_by: auth.user.id,
        },
        { onConflict: 'product_id,effective_date' }
      )
    }
    await writeAuditLog(auth.admin, auth.user.id, 'products.bulk_price_adjust', 'daily_prices', null, { ids, pct })
    return NextResponse.json({ updated: ids.length })
  }

  if (body.action === 'set_stock') {
    const ids = body.productIds ?? []
    const stockGrams = Math.max(0, Math.round(Number(body.stockGrams ?? 0)))
    if (!ids.length) return NextResponse.json({ error: 'Select at least one product.' }, { status: 400 })
    const { error } = await auth.admin
      .from('product_variants')
      .update({ available_quantity_grams: stockGrams })
      .in('product_id', ids)
    if (error) return NextResponse.json({ error: error.message }, { status: 400 })
    await writeAuditLog(auth.admin, auth.user.id, 'products.bulk_stock', 'product_variants', null, { ids, stockGrams })
    return NextResponse.json({ updated: ids.length })
  }

  if (body.action === 'import_csv') {
    const rows = Array.isArray(body.rows) ? body.rows : []
    if (!rows.length) return NextResponse.json({ error: 'No CSV rows supplied.' }, { status: 400 })
    let imported = 0
    for (const row of rows) {
      const nameEn = String(row.nameEn ?? '').trim()
      const sku = String(row.sku ?? '').trim()
      const slug = String(row.slug || nameEn)
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
      if (!nameEn || !sku || !slug) continue

      const { data: prod } = await auth.admin
        .from('products')
        .upsert(
          {
            sku,
            slug,
            name: { en: nameEn, bn: String(row.nameBn ?? '').trim() },
            active: row.active !== false,
            updated_at: new Date().toISOString(),
          },
          { onConflict: 'sku' }
        )
        .select('id')
        .single()

      if (prod?.id) {
        imported++
        const sellPaise = Math.max(0, Math.round((Number(row.sellingPriceRupees) || 0) * 100))
        const buyPaise = Math.max(0, Math.round((Number(row.purchasePriceRupees) || 0) * 100))
        await auth.admin.from('daily_prices').upsert(
          {
            product_id: prod.id,
            effective_date: today,
            purchase_price_paise: buyPaise,
            selling_price_paise: sellPaise,
            created_by: auth.user.id,
          },
          { onConflict: 'product_id,effective_date' }
        )
      }
    }
    await writeAuditLog(auth.admin, auth.user.id, 'products.csv_import', 'products', null, { imported })
    return NextResponse.json({ imported })
  }

  return NextResponse.json({ error: 'Unsupported bulk action.' }, { status: 400 })
}

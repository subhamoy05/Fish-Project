import { businessDate } from '@/business'
import { NextResponse } from 'next/server'
import { STAFF_ROLES, requireStaffRole, writeAuditLog } from '../../../../lib/supabase-server'

export async function POST(request: Request) {
  const auth = await requireStaffRole(request, STAFF_ROLES)
  if (!auth.ok) return auth.response

  const body = (await request.json().catch(() => ({}))) as {
    productId?: string
    expectedStock?: number
    variantId?: string
    grams?: number
    availableQuantityGrams?: number
    receivedGrams?: number
    purchasePricePaise?: number
    sellingPricePaise?: number
    active?: boolean
  }

  const today = businessDate()

  if (!body || (body.sellingPricePaise !== undefined && (!Number.isInteger(body.sellingPricePaise) || body.sellingPricePaise <= 0)))
    return NextResponse.json({ error: 'Invalid selling price.' }, { status: 400 })
  if (body.variantId) {
    const qty = body.availableQuantityGrams ?? body.receivedGrams
    if (qty === undefined || !Number.isInteger(qty) || qty < 0 || qty > 2147483647)
      return NextResponse.json({ error: 'Enter non-negative whole grams.' }, { status: 400 })
    const updates: Record<string, unknown> = {
      available_quantity_grams: qty,
    }
    if (typeof body.active === 'boolean') updates.active = body.active
    if (typeof body.sellingPricePaise === 'number') updates.selling_price_paise = Math.max(0, Math.round(body.sellingPricePaise))
    if (typeof body.purchasePricePaise === 'number') updates.purchase_price_paise = Math.max(0, Math.round(body.purchasePricePaise))

    let query = auth.admin
      .from('product_variants')
      .update(updates)
      .eq('id', body.variantId)
    if (body.expectedStock !== undefined) {
      if (!Number.isInteger(body.expectedStock)) return NextResponse.json({ error: 'Invalid stock.' }, { status: 400 })
      query = query.eq('available_quantity_grams', body.expectedStock)
    }
    const { data, error } = await query.select('*')
      .single()

    if (error) {
      return NextResponse.json({ error: 'Stock changed or could not be saved. Refresh and retry.' }, { status: 409 })
    }

    await writeAuditLog(auth.admin, auth.user.id, 'inventory.updated', 'product_variants', body.variantId, updates)
    return NextResponse.json({ variant: data })
  }

  if (body.productId && typeof body.sellingPricePaise === 'number') {
    const sellingPricePaise = Math.max(0, Math.round(body.sellingPricePaise))
    const purchasePricePaise = Math.max(0, Math.round(Number(body.purchasePricePaise ?? 0)))
    const { data, error } = await auth.admin
      .from('daily_prices')
      .upsert(
        {
          product_id: body.productId,
          effective_date: today,
          purchase_price_paise: purchasePricePaise,
          selling_price_paise: sellingPricePaise,
          created_by: auth.user.id,
        },
        { onConflict: 'product_id,effective_date' }
      )
      .select('*')
      .single()

    if (error) {
      return NextResponse.json({ error: 'Inventory update failed.' }, { status: 400 })
    }
    await writeAuditLog(auth.admin, auth.user.id, 'daily_price.updated', 'products', body.productId, {
      sellingPricePaise,
      purchasePricePaise,
    })
    return NextResponse.json({ price: data })
  }

  return NextResponse.json({ error: 'Specify variantId or productId with pricing.' }, { status: 400 })
}

import { NextResponse } from 'next/server'
import { STAFF_ROLES, requireStaffRole, writeAuditLog } from '../../../../lib/supabase-server'

export async function POST(request: Request) {
  const auth = await requireStaffRole(request, STAFF_ROLES)
  if (!auth.ok) return auth.response

  const body = (await request.json().catch(() => ({}))) as {
    productId?: string
    variantId?: string
    grams?: number
    availableQuantityGrams?: number
    receivedGrams?: number
    purchasePricePaise?: number
    sellingPricePaise?: number
    active?: boolean
  }

  const today = new Date().toISOString().slice(0, 10)

  if (body.variantId) {
    const qty = Math.max(0, Math.round(Number(body.availableQuantityGrams ?? body.receivedGrams ?? 0)))
    const updates: Record<string, unknown> = {
      available_quantity_grams: qty,
    }
    if (typeof body.active === 'boolean') updates.active = body.active
    if (typeof body.sellingPricePaise === 'number') updates.selling_price_paise = Math.max(0, Math.round(body.sellingPricePaise))
    if (typeof body.purchasePricePaise === 'number') updates.purchase_price_paise = Math.max(0, Math.round(body.purchasePricePaise))

    const { data, error } = await auth.admin
      .from('product_variants')
      .update(updates)
      .eq('id', body.variantId)
      .select('*')
      .single()

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 400 })
    }

    await auth.admin.from('daily_inventory').upsert(
      {
        variant_id: body.variantId,
        inventory_date: today,
        received_grams: qty,
      },
      { onConflict: 'variant_id,inventory_date' }
    )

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
      return NextResponse.json({ error: error.message }, { status: 400 })
    }
    await writeAuditLog(auth.admin, auth.user.id, 'daily_price.updated', 'products', body.productId, {
      sellingPricePaise,
      purchasePricePaise,
    })
    return NextResponse.json({ price: data })
  }

  return NextResponse.json({ error: 'Specify variantId or productId with pricing.' }, { status: 400 })
}

import { NextResponse } from 'next/server'
import { requireAuthUser } from '../../../../../lib/supabase-server'

export const dynamic = 'force-dynamic'

export async function POST(request: Request, context: { params: Promise<{ ref: string }> }) {
  const auth = await requireAuthUser(request)
  if (!auth.ok) return auth.response

  const { ref } = await context.params

  const { data: order, error: findErr } = await auth.admin
    .from('orders')
    .select('id, customer_id, status, order_items(*)')
    .eq('reference', ref)
    .maybeSingle()

  if (findErr || !order) {
    return NextResponse.json({ error: 'Order not found.' }, { status: 404 })
  }

  if (order.customer_id !== auth.user.id) {
    return NextResponse.json({ error: 'Forbidden.' }, { status: 403 })
  }

  const items = Array.isArray(order.order_items) ? order.order_items : []
  if (items.length === 0) {
    return NextResponse.json({ error: 'No items found in this order.' }, { status: 400 })
  }

  const productIds = items.map((i: Record<string, unknown>) => i.product_id).filter(Boolean)
  const { data: products } = await auth.admin
    .from('products')
    .select('id, name, price_paise, is_active, in_stock, stock_qty, image_url, weight_grams')
    .in('id', productIds)

  const productMap = new Map((products ?? []).map((p) => [p.id, p]))

  const availableItems: Array<{
    productId: string
    name: string
    quantity: number
    pricePaise: number
    weightLabel: string | null
    preparationStyle: string | null
    imageUrl: string | null
    priceChanged: boolean
  }> = []

  const unavailableItems: Array<{ name: string; reason: string }> = []

  for (const item of items) {
    const prod = productMap.get(item.product_id)
    const qty = Number(item.quantity ?? 1)
    if (!prod || prod.is_active === false || prod.in_stock === false) {
      unavailableItems.push({
        name: String(item.product_name ?? 'Fish item'),
        reason: 'Currently out of stock or unavailable.',
      })
      continue
    }
    if (typeof prod.stock_qty === 'number' && prod.stock_qty < qty) {
      unavailableItems.push({
        name: prod.name,
        reason: `Only ${prod.stock_qty} available in stock.`,
      })
      continue
    }

    const currentPrice = Number(prod.price_paise ?? item.unit_price_paise ?? 0)
    const oldPrice = Number(item.unit_price_paise ?? currentPrice)

    availableItems.push({
      productId: prod.id,
      name: prod.name,
      quantity: qty,
      pricePaise: currentPrice,
      weightLabel: item.weight_label ?? null,
      preparationStyle: item.preparation_style ?? null,
      imageUrl: prod.image_url ?? null,
      priceChanged: currentPrice !== oldPrice,
    })
  }

  return NextResponse.json({
    ok: true,
    availableItems,
    unavailableItems,
    message:
      unavailableItems.length > 0
        ? `${availableItems.length} item(s) added to cart. ${unavailableItems.length} item(s) were unavailable.`
        : 'All items from your order are available and ready in your cart.',
  })
}

import {snapshotAddress} from '../../../../lib/delivery-snapshot'
import { NextResponse } from 'next/server'
import { STAFF_ROLES, requireAuthUser } from '../../../../lib/supabase-server'

export const dynamic = 'force-dynamic'

export async function GET(request: Request, context: { params: Promise<{ ref: string }> }) {
  const auth = await requireAuthUser(request)
  if (!auth.ok) return auth.response

  const { ref } = await context.params
  const { data: row, error } = await auth.admin
    .from('orders')
    .select(
      '*, customer_addresses(*), service_areas(id,name,pin), profiles(id,full_name,mobile_e164), payments(*), order_status_history(*), order_items(*, products(id,slug,name,image_path))'
    )
    .eq('reference', ref)
    .maybeSingle()

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 })
  }
  if (!row) {
    return NextResponse.json({ error: 'Order not found.' }, { status: 404 })
  }

  const isStaff = auth.roles.some(role => STAFF_ROLES.includes(role))
  if (!isStaff && row.customer_id !== auth.user.id) {
    return NextResponse.json({ error: 'Forbidden.' }, { status: 403 })
  }

  return NextResponse.json({
    order: {
      id: row.id,
      reference: row.reference,
      status: row.status,
      paymentStatus: row.payment_status,
      deliveryDate: row.delivery_date,
      deliveryWindow: row.delivery_window,
      subtotalPaise: row.subtotal_paise,
      discountPaise: row.discount_paise,
      deliveryFeePaise: row.delivery_fee_paise,
      totalPaise: row.total_paise,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
      customer: Array.isArray(row.profiles) ? row.profiles[0] : row.profiles,
      address: row.delivery_address_snapshot ? snapshotAddress(row.delivery_address_snapshot) : Array.isArray(row.customer_addresses) ? row.customer_addresses[0] : row.customer_addresses,
      serviceArea: Array.isArray(row.service_areas) ? row.service_areas[0] : row.service_areas,
      payments: row.payments ?? [],
      history: row.order_status_history ?? [],
      items: (row.order_items ?? []).map((item: Record<string, unknown>) => ({
        id: item.id,
        productId: item.product_id,
        variantId: item.variant_id,
        preparation: item.preparation,
        grossGrams: item.gross_grams,
        unitPricePaise: item.unit_price_paise,
        quantity: item.quantity,
        product: Array.isArray(item.products) ? item.products[0] : item.products,
      })),
    },
  })
}

import { mapOrderRow, orderDetailsSelect } from '../../../../lib/order-details'
import { NextResponse } from 'next/server'
import { STAFF_ROLES, requireAuthUser } from '../../../../lib/supabase-server'

export const dynamic = 'force-dynamic'

export async function GET(request: Request, context: { params: Promise<{ ref: string }> }) {
  const auth = await requireAuthUser(request)
  if (!auth.ok) return auth.response

  const { ref } = await context.params
  const isStaff = auth.roles.some(role => STAFF_ROLES.includes(role))
  let query = auth.admin
    .from('orders')
    .select(orderDetailsSelect)
    .eq('reference', ref)
  if (!isStaff) query = query.eq('customer_id', auth.user.id)
  const { data: row, error } = await query.maybeSingle()

  if (error) {
    console.error('Order details query failed', { code: error.code })
    return NextResponse.json({ error: 'Unable to load order details.' }, { status: 500 })
  }
  if (!row) {
    return NextResponse.json({ error: 'Order not found.' }, { status: 404 })
  }

  return NextResponse.json({ order: mapOrderRow(row) }, {
    headers: { 'Cache-Control': 'private, no-store' },
  })
}

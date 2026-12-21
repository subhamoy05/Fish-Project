import { NextResponse } from 'next/server'
import {
  STAFF_ROLES,
  isMissingTableError,
  requireStaffRole,
  writeAuditLog,
} from '../../../../../lib/supabase-server'

const VALID_ORDER_STATUSES = [
  'pending_payment',
  'confirmed',
  'procurement_pending',
  'procured',
  'preparing',
  'packed',
  'assigned',
  'out_for_delivery',
  'delivered',
  'delivery_failed',
  'cancelled',
]

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  const auth = await requireStaffRole(request, STAFF_ROLES)
  if (!auth.ok) return auth.response

  const { id } = await context.params
  const body = (await request.json().catch(() => ({}))) as {
    status?: string
    paymentStatus?: string
    note?: string
  }

  const { data: order, error: findErr } = await auth.admin
    .from('orders')
    .select('*, order_items(*)')
    .eq('id', id)
    .maybeSingle()

  if (findErr || !order) {
    return NextResponse.json({ error: findErr?.message ?? 'Order not found.' }, { status: 404 })
  }

  const updates: Record<string, unknown> = { updated_at: new Date().toISOString() }
  if (body.status) {
    if (!VALID_ORDER_STATUSES.includes(body.status)) {
      return NextResponse.json({ error: 'Invalid order status.' }, { status: 400 })
    }
    const transitions: Record<string,string[]> = {
      pending_payment:['confirmed','cancelled'],confirmed:['procurement_pending','preparing','cancelled'],
      procurement_pending:['procured','cancelled'],procured:['preparing','cancelled'],preparing:['packed','cancelled'],
      packed:['cancelled'],assigned:['cancelled'],delivery_failed:['packed','cancelled'],
    }
    if (body.status !== order.status && !transitions[order.status]?.includes(body.status)) {
      return NextResponse.json({error:'Use a valid next step. Assign packed orders through delivery management.'},{status:409})
    }
    updates.status = body.status
  }


  if(body.paymentStatus && body.paymentStatus!==order.payment_status)
    return NextResponse.json({error:'Use the verified payment workflow.'},{status:409})
  if(body.status==='cancelled')
    return NextResponse.json({error:'Use the cancellation workflow with a reason.'},{status:409})
  const { data: updated, error: updErr } = await auth.admin
    .from('orders')
    .update(updates)
    .is('deleted_at', null)
    .eq('status',order.status)
    .eq('id', id)
    .select('*')
    .single()

  if (updErr) {
    return NextResponse.json({ error: updErr.message }, { status: 400 })
  }

  if (body.status && body.status !== order.status) {
    await auth.admin.from('order_status_history').insert({
      order_id: id,
      from_status: order.status,
      to_status: body.status,
      actor_id: auth.user.id,
      note: body.note?.trim() || null,
    })

    const notifRes = await auth.admin.from('notifications').insert({
      customer_id: order.customer_id,
      channel: 'web',
      template: 'order_status_changed',
      payload: {
        title: `Order ${order.reference} ${body.status.replaceAll('_', ' ')}`,
        message: body.note?.trim() || `Your order status is now ${body.status.replaceAll('_', ' ')}.`,
        order_id: id,
      },
      status: 'sent',
      sent_at: new Date().toISOString(),
    })
    if (notifRes.error && !isMissingTableError(notifRes.error)) {
      // ignore non-critical notification write errors
    }
  }



  await writeAuditLog(auth.admin, auth.user.id, 'order.updated', 'orders', id, {
    fromStatus: order.status,
    toStatus: body.status ?? order.status,
    paymentStatus: body.paymentStatus ?? order.payment_status,
    note: body.note ?? null,
  })

  return NextResponse.json({ order: updated })
}

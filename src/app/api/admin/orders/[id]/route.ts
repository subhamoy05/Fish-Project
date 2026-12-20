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

const VALID_PAYMENT_STATUSES = [
  'pending',
  'authorized',
  'paid',
  'failed',
  'expired',
  'partially_refunded',
  'refunded',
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
  if (body.paymentStatus) {
    if(order.delivery_address_snapshot?.paymentMethod==='cod' && body.paymentStatus==='paid' && order.payment_status!=='paid')
      return NextResponse.json({error:'Record COD during handover.'},{status:409})
    if (!VALID_PAYMENT_STATUSES.includes(body.paymentStatus)) {
      return NextResponse.json({ error: 'Invalid payment status.' }, { status: 400 })
    }
    updates.payment_status = body.paymentStatus
  }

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

    // Release capacity & restore stock when transitioning into cancelled
    if (body.status === 'cancelled' && order.status !== 'cancelled') {
      await auth.admin
        .from('capacity_reservations')
        .update({ released_at: new Date().toISOString() })
        .eq('order_id', id)

      for (const item of (order.order_items ?? []) as Array<{ variant_id: string; gross_grams: number; quantity: number }>) {
        const { data: v } = await auth.admin
          .from('product_variants')
          .select('available_quantity_grams')
          .eq('id', item.variant_id)
          .maybeSingle()
        if (v) {
          await auth.admin
            .from('product_variants')
            .update({ available_quantity_grams: (v.available_quantity_grams ?? 0) + item.gross_grams * item.quantity })
            .eq('id', item.variant_id)
        }
      }
    }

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

  if (body.paymentStatus) {
    await auth.admin.from('payments').update({ status: body.paymentStatus, updated_at: new Date().toISOString() }).eq('order_id', id)
  }

  await writeAuditLog(auth.admin, auth.user.id, 'order.updated', 'orders', id, {
    fromStatus: order.status,
    toStatus: body.status ?? order.status,
    paymentStatus: body.paymentStatus ?? order.payment_status,
    note: body.note ?? null,
  })

  return NextResponse.json({ order: updated })
}

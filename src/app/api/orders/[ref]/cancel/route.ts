import { NextResponse } from 'next/server'
import {
  ADMIN_NON_CANCELLABLE_STATUSES,
  getCustomerCancellationEligibility,
  validateCancellationInput,
  type RefundStatus,
} from '../../../../../lib/cancellation'
import { STAFF_ROLES, requireAuthUser, writeAuditLog } from '../../../../../lib/supabase-server'

export const dynamic = 'force-dynamic'

export async function POST(request: Request, context: { params: Promise<{ ref: string }> }) {
  const auth = await requireAuthUser(request)
  if (!auth.ok) return auth.response

  const { ref } = await context.params
  const body = (await request.json().catch(() => ({}))) as {
    action?: string
    reason?: string
    note?: string
    internalAdminNote?: string
    overrideConfirmed?: boolean
    idempotencyKey?: string
  }

  const isStaff = auth.roles.some(role => STAFF_ROLES.includes(role))
  const { data: order, error: findErr } = await auth.admin
    .from('orders')
    .select('*, payments(*), order_items(*)')
    .eq('reference', ref)
    .maybeSingle()

  if (findErr || !order) {
    return NextResponse.json({ error: 'Order not found.' }, { status: 404 })
  }

  if (!isStaff && order.customer_id !== auth.user.id) {
    return NextResponse.json({ error: 'Forbidden.' }, { status: 403 })
  }

  if (body.action === 'request') {
    if (order.customer_id !== auth.user.id || ['delivered','cancelled'].includes(order.status)) {
      return NextResponse.json({ error: 'Cancellation request unavailable.' }, { status: 409 })
    }
    const validation = validateCancellationInput({ reason: body.reason, note: body.note })
    if (!validation.ok) return NextResponse.json({ error: validation.error }, { status: 400 })
    const { error } = await auth.admin.from('support_tickets').insert({
      customer_id: auth.user.id, order_id: order.id, category: 'cancellation_request',
      subject: 'Cancellation request · ' + order.reference,
      description: validation.reason + (validation.note ? ' — ' + validation.note : ''), status: 'open',
    })
    if (error) return NextResponse.json({ error: error.code === '23505' ? 'A request is already open.' : 'Unable to submit request.' }, { status: 409 })
    return NextResponse.json({ ok: true, message: 'Request submitted for Customer Care review.' })
  }
  const validation = validateCancellationInput({ reason: body.reason, note: body.note, isStaff })
  if (!validation.ok) return NextResponse.json({ error: validation.error }, { status: 400 })

  if (order.status === 'cancelled') {
    return NextResponse.json({ error: 'This order is already cancelled.' }, { status: 409 })
  }

  if (isStaff) {
    if (ADMIN_NON_CANCELLABLE_STATUSES.has(order.status)) {
      return NextResponse.json({ error: 'Delivered or already cancelled orders cannot be cancelled.' }, { status: 409 })
    }
    if (['preparing', 'packed', 'out_for_delivery'].includes(order.status) && !body.overrideConfirmed) {
      return NextResponse.json(
        { error: 'Administrator override confirmation is required to cancel an order in preparation or delivery.' },
        { status: 409 }
      )
    }
  } else {
    const eligibility = getCustomerCancellationEligibility({
      status: order.status,
      deliveryDate: order.delivery_date,
    })

    if (!eligibility.eligible) {
      return NextResponse.json({ error: eligibility.reason ?? 'Order cannot be cancelled.' }, { status: 409 })
    }
  }

  const isPaidOnline = order.payment_status === 'paid'
  const refundStatus: RefundStatus = isPaidOnline ? 'pending' : 'none'
  const refundAmountPaise = isPaidOnline ? Number(order.total_paise ?? 0) : 0
  // Queue reconciliation inside the cancellation transaction.
  const actorRole = isStaff ? (auth.roles.includes('super_admin') ? 'super_admin' : 'admin') : 'customer'
  const internalAdminNote = isStaff ? (body.internalAdminNote?.trim() || null) : null
  const idempotencyKey = body.idempotencyKey?.trim() || null

  // Execute atomic cancellation via RPC
  const { data: rpcResult, error: rpcErr } = await auth.admin.rpc('cancel_checkout', {
    expected_status:order.status, expected_payment:order.payment_status,
    p_order_id: order.id,
    p_actor_id: auth.user.id,
    p_reason: validation.reason,
    p_note: validation.note,
    p_refund_status: refundStatus,
    p_refund_amount_paise: refundAmountPaise,
    p_actor_role: actorRole,
    p_internal_admin_note: internalAdminNote,
    p_idempotency_key: idempotencyKey,
  })

  if (rpcErr) {
    return NextResponse.json({error:'Cancellation unavailable. Please retry.'},{status:503})
  } else if (rpcResult && rpcResult.ok === false) {
    return NextResponse.json(
      { error: String(rpcResult.error ?? 'Unable to cancel order.') },
      { status: Number(rpcResult.code ?? 409) }
    )
  }

  await writeAuditLog(auth.admin, auth.user.id, isStaff ? 'admin.order.cancel' : 'customer.order.cancel', 'orders', order.id, {
    reference: order.reference,
    from_status: order.status,
    reason: validation.reason,
    note: validation.note,
    refund_status: refundStatus,
    refund_amount_paise: refundAmountPaise,
  })

  return NextResponse.json({
    ok: true,
    message: 'Your order has been cancelled successfully.',
    order: {
      id: order.id,
      reference: order.reference,
      status: 'cancelled',
      refundStatus,
      refundAmountPaise,
      cancellationReason: validation.reason,
      cancellationNote: validation.note,
      paymentMessage: isPaidOnline ? undefined : 'No payment required.',
    },
  })
}

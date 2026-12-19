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
    reason?: string
    note?: string
    internalAdminNote?: string
    overrideConfirmed?: boolean
    idempotencyKey?: string
  }

  const isStaff = auth.roles.some(role => STAFF_ROLES.includes(role))
  const validation = validateCancellationInput({ reason: body.reason, note: body.note, isStaff })
  if (!validation.ok) {
    return NextResponse.json({ error: validation.error }, { status: 400 })
  }

  const { data: order, error: findErr } = await auth.admin
    .from('orders')
    .select('*, payments(*), order_items(*)')
    .eq('reference', ref)
    .maybeSingle()

  if (findErr || !order) {
    return NextResponse.json({ error: findErr?.message ?? 'Order not found.' }, { status: 404 })
  }

  if (!isStaff && order.customer_id !== auth.user.id) {
    return NextResponse.json({ error: 'Forbidden.' }, { status: 403 })
  }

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
    const { data: settings } = await auth.admin
      .from('delivery_settings')
      .select(
        'customer_cancellation_enabled, cancellation_cutoff_enabled, cancellation_cutoff_time, allowed_cancellation_statuses, cancellation_support_message'
      )
      .limit(1)
      .maybeSingle()

    const eligibility = getCustomerCancellationEligibility({
      status: order.status,
      deliveryDate: order.delivery_date,
      cutoffEnabled: settings?.cancellation_cutoff_enabled ?? true,
      cutoffTime: settings?.cancellation_cutoff_time ?? '23:00',
      customerCancellationEnabled: settings?.customer_cancellation_enabled ?? true,
      allowedStatuses: settings?.allowed_cancellation_statuses ?? null,
      supportMessage: settings?.cancellation_support_message ?? null,
    })

    if (!eligibility.eligible) {
      return NextResponse.json({ error: eligibility.reason ?? 'Order cannot be cancelled.' }, { status: 409 })
    }
  }

  const isPaidOnline = order.payment_status === 'paid'
  let refundStatus: RefundStatus = isPaidOnline ? 'pending' : 'none'
  const refundAmountPaise = isPaidOnline ? Number(order.total_paise ?? 0) : 0
  let providerRefundId: string | null = null
  let refundFailureReason: string | null = null
  const paidPayment = Array.isArray(order.payments)
    ? order.payments.find((p: Record<string, unknown>) => p.provider === 'razorpay' && p.provider_payment_id)
    : null

  // Attempt Razorpay refund if paid online and credentials are configured
  if (isPaidOnline && refundAmountPaise > 0) {
    const razorpayKeyId = process.env.NEXT_PUBLIC_RAZORPAY_KEY_ID?.trim() || process.env.RAZORPAY_KEY_ID?.trim()
    const razorpaySecret = process.env.RAZORPAY_KEY_SECRET?.trim()

    if (razorpayKeyId && razorpaySecret && paidPayment?.provider_payment_id) {
      try {
        const authToken = Buffer.from(`${razorpayKeyId}:${razorpaySecret}`).toString('base64')
        const rpRes = await fetch(
          `https://api.razorpay.com/v1/payments/${encodeURIComponent(String(paidPayment.provider_payment_id))}/refund`,
          {
            method: 'POST',
            headers: {
              Authorization: `Basic ${authToken}`,
              'Content-Type': 'application/json',
            },
            body: JSON.stringify({
              amount: refundAmountPaise,
              notes: { order_reference: order.reference, reason: validation.reason },
            }),
          }
        )
        const rpJson = (await rpRes.json().catch(() => ({}))) as { id?: string; error?: { description?: string } }
        if (rpRes.ok) {
          refundStatus = 'processing'
          providerRefundId = rpJson.id ?? null
        } else {
          refundStatus = 'failed'
          refundFailureReason = rpJson.error?.description ?? 'Payment gateway refund initiation failed.'
        }
      } catch {
        refundStatus = 'failed'
        refundFailureReason = 'Network error while contacting payment gateway.'
      }
    }
  }

  const actorRole = isStaff ? (auth.roles.includes('super_admin') ? 'super_admin' : 'admin') : 'customer'
  const internalAdminNote = isStaff ? (body.internalAdminNote?.trim() || null) : null
  const idempotencyKey = body.idempotencyKey?.trim() || null

  // Execute atomic cancellation via RPC
  const { data: rpcResult, error: rpcErr } = await auth.admin.rpc('cancel_order_atomic', {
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
    // Fallback if migration RPC is not yet applied: optimistic lock update on status
    const nowIso = new Date().toISOString()
    const { data: updated, error: updErr } = await auth.admin
      .from('orders')
      .update({ status: 'cancelled', updated_at: nowIso })
      .eq('id', order.id)
      .eq('status', order.status)
      .select('id')
      .maybeSingle()

    if (updErr || !updated) {
      return NextResponse.json(
        { error: updErr?.message ?? 'Order status changed concurrently. Please refresh and try again.' },
        { status: 409 }
      )
    }

    await auth.admin.from('order_status_history').insert({
      order_id: order.id,
      from_status: order.status,
      to_status: 'cancelled',
      actor_id: auth.user.id,
      note: validation.note ? `${validation.reason} — ${validation.note}` : validation.reason,
    })

    await auth.admin
      .from('capacity_reservations')
      .update({ status: 'released', updated_at: nowIso })
      .eq('order_id', order.id)
  } else if (rpcResult && rpcResult.ok === false) {
    return NextResponse.json(
      { error: String(rpcResult.error ?? 'Unable to cancel order.') },
      { status: Number(rpcResult.code ?? 409) }
    )
  }

  if (isPaidOnline && refundAmountPaise > 0) {
    await auth.admin
      .from('refund_transactions')
      .insert({
        order_id: order.id,
        order_reference: order.reference,
        payment_id: paidPayment?.id ?? null,
        provider_payment_id: paidPayment?.provider_payment_id ?? null,
        payment_gateway: paidPayment?.provider ?? 'razorpay',
        refund_amount_paise: refundAmountPaise,
        currency: 'INR',
        refund_status: refundStatus,
        provider_refund_id: providerRefundId,
        idempotency_key: idempotencyKey ? `refund_${idempotencyKey}` : null,
        failure_reason: refundFailureReason,
        processed_by: auth.user.id,
      })
      .then(() => undefined, () => undefined)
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

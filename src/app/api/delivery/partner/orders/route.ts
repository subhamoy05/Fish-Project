import { NextResponse } from 'next/server'
import { createSupabaseAdmin } from '../../../../../lib/supabase-server'

const ALLOWED_TRANSITIONS: Record<string, string[]> = {
  Assigned: ['Out for Delivery', 'Delivery Failed', 'Rescheduled'],
  'Out for Delivery': ['Delivered', 'Delivery Failed', 'Rescheduled'],
  Rescheduled: ['Out for Delivery', 'Delivered', 'Delivery Failed'],
}

export async function GET() {
  try {
    const supabase = createSupabaseAdmin()
    if (!supabase) return NextResponse.json({ error: 'Database unavailable' }, { status: 500 })
    const {
      data: { user },
    } = await supabase.auth.getUser()

    if (!user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const { data: partner, error: partnerError } = await supabase
      .from('delivery_partners')
      .select('id, name, phone, is_active')
      .eq('user_id', user.id)
      .eq('is_active', true)
      .maybeSingle()

    if (partnerError || !partner) {
      return NextResponse.json({ error: 'Delivery partner account not found or inactive.' }, { status: 403 })
    }

    const { data: orders, error: ordersError } = await supabase
      .from('orders')
      .select(
        'id, order_ref, customer_name, customer_phone, delivery_address_snapshot, delivery_latitude, delivery_longitude, delivery_pincode, delivery_date, delivery_status, payment_method, total_amount, items'
      )
      .eq('delivery_partner_id', partner.id)
      .order('delivery_date', { ascending: true })

    if (ordersError) {
      return NextResponse.json({ error: 'Failed to load assigned orders.' }, { status: 500 })
    }

    return NextResponse.json({ partner, orders: orders ?? [] })
  } catch {
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}

export async function PATCH(request: Request) {
  try {
    const supabase = createSupabaseAdmin()
    if (!supabase) return NextResponse.json({ error: 'Database unavailable' }, { status: 500 })
    const {
      data: { user },
    } = await supabase.auth.getUser()

    if (!user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const { data: partner } = await supabase
      .from('delivery_partners')
      .select('id, is_active')
      .eq('user_id', user.id)
      .eq('is_active', true)
      .maybeSingle()

    if (!partner) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
    }

    const body = (await request.json()) as {
      orderId?: string
      nextStatus?: string
      failureReason?: string
      deliveryNotes?: string
    }

    if (!body.orderId || !body.nextStatus) {
      return NextResponse.json({ error: 'orderId and nextStatus are required.' }, { status: 400 })
    }

    const { data: order } = await supabase
      .from('orders')
      .select('id, delivery_partner_id, delivery_status')
      .eq('id', body.orderId)
      .eq('delivery_partner_id', partner.id)
      .maybeSingle()

    if (!order) {
      return NextResponse.json({ error: 'Assigned order not found.' }, { status: 404 })
    }

    const currentStatus = order.delivery_status || 'Assigned'
    const allowed = ALLOWED_TRANSITIONS[currentStatus] || []
    if (!allowed.includes(body.nextStatus)) {
      return NextResponse.json(
        { error: `Invalid status transition from ${currentStatus} to ${body.nextStatus}.` },
        { status: 400 }
      )
    }

    const nowIso = new Date().toISOString()
    const { error: updateOrderError } = await supabase
      .from('orders')
      .update({ delivery_status: body.nextStatus })
      .eq('id', order.id)
      .eq('delivery_partner_id', partner.id)

    if (updateOrderError) {
      return NextResponse.json({ error: 'Failed to update order status.' }, { status: 500 })
    }

    const assignmentUpdate: Record<string, unknown> = {
      status: body.nextStatus,
      updated_at: nowIso,
    }
    if (body.nextStatus === 'Out for Delivery') assignmentUpdate.started_at = nowIso
    if (body.nextStatus === 'Delivered') assignmentUpdate.delivered_at = nowIso
    if (body.failureReason) assignmentUpdate.failure_reason = body.failureReason
    if (body.deliveryNotes) assignmentUpdate.delivery_notes = body.deliveryNotes

    await supabase
      .from('delivery_assignments')
      .update(assignmentUpdate)
      .eq('order_id', order.id)
      .eq('delivery_partner_id', partner.id)

    return NextResponse.json({ ok: true, status: body.nextStatus })
  } catch {
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}

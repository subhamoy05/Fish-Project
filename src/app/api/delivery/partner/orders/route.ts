import { NextResponse } from 'next/server'
import { requireAuthUser } from '../../../../../lib/supabase-server'

const ALLOWED_TRANSITIONS: Record<string, string[]> = {
  Assigned: ['Out for Delivery', 'Delivery Failed', 'Rescheduled'],
  'Out for Delivery': ['Delivered', 'Delivery Failed', 'Rescheduled'],
  Rescheduled: ['Out for Delivery', 'Delivered', 'Delivery Failed'],
}

export async function GET(request: Request) {
  try {
    const auth = await requireAuthUser(request)
    if (!auth.ok) return auth.response
    const {admin: supabase, user} = auth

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
        'id,order_ref:reference,delivery_address_snapshot,delivery_latitude,delivery_longitude,delivery_pincode,delivery_date,delivery_status,payment_status,total_paise,customer_addresses(address_line,locality,pin),payments(provider),profiles(full_name,mobile_e164),items:order_items(quantity,gross_grams,products(name))'
      )
      .eq('delivery_partner_id', partner.id)
      .order('delivery_date', { ascending: true })

    if (ordersError) {
      return NextResponse.json({ error: 'Failed to load assigned orders.' }, { status: 500 })
    }

    return NextResponse.json({ partner, orders: (orders ?? []).map(order => {
      const address=Array.isArray(order.customer_addresses) ? order.customer_addresses[0] : order.customer_addresses
      const profile=Array.isArray(order.profiles) ? order.profiles[0] : order.profiles
      const snapshot=order.delivery_address_snapshot ?? {street:address?.address_line,area:address?.locality,pin:address?.pin}
      return {id:order.id, order_ref:order.order_ref, delivery_date:order.delivery_date, delivery_status:order.delivery_status,
        delivery_latitude:order.delivery_latitude,delivery_longitude:order.delivery_longitude,delivery_pincode:order.delivery_pincode ?? snapshot.pin,
        delivery_address_snapshot:snapshot,customer_name:snapshot.customerName ?? profile?.full_name,customer_phone:snapshot.phone ?? profile?.mobile_e164,
        payment_method:snapshot.paymentMethod ?? order.payments[0]?.provider,total_amount:order.payment_status==='paid' ? 0 : order.total_paise/100,
        items:order.items.map(item=>({quantity:item.quantity,weight:item.gross_grams+' g',name:(item.products as unknown as {name?:{en?:string}})?.name?.en}))
      }
    })})

  } catch {
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}

export async function PATCH(request: Request) {
  try {
    const auth = await requireAuthUser(request)
    if (!auth.ok) return auth.response
    const {admin: supabase, user} = auth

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

    const {error} = await supabase.rpc('dispatch_delivery',{target_order: order.id,target_partner:partner.id,actor:user.id,
      next_step:body.nextStatus,notes:body.failureReason || body.deliveryNotes || null})
    if (error) return NextResponse.json({error:'Assignment changed or transition unavailable.'},{status:409})
    return NextResponse.json({ ok: true, status: body.nextStatus })
  } catch {
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}

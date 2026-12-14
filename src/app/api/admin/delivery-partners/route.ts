import { NextResponse } from 'next/server'
import { createSupabaseAdmin } from '../../../../lib/supabase-server'

export async function GET() {
  try {
    const supabase = createSupabaseAdmin()
    if (!supabase) return NextResponse.json({ error: 'Database unavailable' }, { status: 500 })
    const {
      data: { user },
    } = await supabase.auth.getUser()
    if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

    const { data, error } = await supabase
      .from('delivery_partners')
      .select('id, user_id, name, phone, assigned_zone_ids, is_active, created_at')
      .order('created_at', { ascending: false })

    if (error) return NextResponse.json({ error: error.message }, { status: 500 })
    return NextResponse.json({ partners: data ?? [] })
  } catch {
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}

export async function POST(request: Request) {
  try {
    const supabase = createSupabaseAdmin()
    if (!supabase) return NextResponse.json({ error: 'Database unavailable' }, { status: 500 })
    const {
      data: { user },
    } = await supabase.auth.getUser()
    if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

    const body = (await request.json()) as {
      action?: 'create_partner' | 'assign_order'
      name?: string
      phone?: string
      userId?: string
      assignedZoneIds?: string[]
      orderId?: string
      deliveryPartnerId?: string
    }

    if (body.action === 'assign_order') {
      if (!body.orderId || !body.deliveryPartnerId) {
        return NextResponse.json(
          { error: 'orderId and deliveryPartnerId are required.' },
          { status: 400 }
        )
      }

      const nowIso = new Date().toISOString()
      const { error: orderErr } = await supabase
        .from('orders')
        .update({
          delivery_partner_id: body.deliveryPartnerId,
          delivery_status: 'Assigned',
        })
        .eq('id', body.orderId)

      if (orderErr) return NextResponse.json({ error: orderErr.message }, { status: 500 })

      await supabase.from('delivery_assignments').insert({
        order_id: body.orderId,
        delivery_partner_id: body.deliveryPartnerId,
        assigned_by: user.id,
        status: 'Assigned',
        assigned_at: nowIso,
      })

      return NextResponse.json({ ok: true })
    }

    if (!body.name || !body.phone) {
      return NextResponse.json({ error: 'name and phone are required.' }, { status: 400 })
    }

    const { data, error } = await supabase
      .from('delivery_partners')
      .insert({
        name: body.name.trim(),
        phone: body.phone.trim(),
        user_id: body.userId || null,
        assigned_zone_ids: body.assignedZoneIds ?? [],
        is_active: true,
      })
      .select()
      .single()

    if (error) return NextResponse.json({ error: error.message }, { status: 500 })
    return NextResponse.json({ partner: data })
  } catch {
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}

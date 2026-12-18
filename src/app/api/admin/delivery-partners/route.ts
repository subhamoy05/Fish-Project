import { NextResponse } from 'next/server'
import { requireStaffRole } from '../../../../lib/supabase-server'

export async function GET(request: Request) {
  try {
    const auth = await requireStaffRole(request)
    if (!auth.ok) return auth.response
    const {admin: supabase} = auth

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
    const auth = await requireStaffRole(request)
    if (!auth.ok) return auth.response
    const {admin: supabase, user} = auth

    const body = (await request.json()) as {
      action?: 'create_partner' | 'assign_order' | 'edit_partner'
      email?: string
      password?: string
      active?: boolean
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

      const {error} = await supabase.rpc('dispatch_delivery',{target_order:body.orderId,target_partner:body.deliveryPartnerId,actor:user.id,next_step:'Assigned'})
      if (error) return NextResponse.json({error:'Assignment failed. Check order status and partner zone.'},{status:409})
      return NextResponse.json({ ok: true })
    }

    if (!body.name?.trim() || !/^\+?[\d -]{10,16}$/.test(body.phone ?? '')) {
      return NextResponse.json({ error: 'name and phone are required.' }, { status: 400 })
    }

    if (body.action === 'edit_partner') {
      const {error} = await supabase.from('delivery_partners').update({
        name:body.name.trim(),phone:body.phone,assigned_zone_ids:body.assignedZoneIds ?? [],is_active:body.active === true,
      }).eq('id',body.deliveryPartnerId).select('id').single()
      return NextResponse.json(error ? {error:'Unable to update partner.'} : {ok:true},{status:error ? 400 : 200})
    }
    let userId = body.userId
    if (!userId) {
      if (!body.email || !body.password || body.password.length < 10) return NextResponse.json({error:'Email and a password of at least 10 characters are required.'},{status:400})
      const created = await supabase.auth.admin.createUser({email:body.email,password:body.password,email_confirm:true,user_metadata:{full_name:body.name}})
      if (created.error) return NextResponse.json({error:created.error.message},{status:400})
      userId=created.data.user.id
    }
    const profile = await supabase.from('profiles').upsert({id:userId,full_name:body.name},{onConflict:'id'})
    if(profile.error) return NextResponse.json({error:'Unable to save partner profile.'},{status:400})
    const role = await supabase.from('user_roles').upsert({user_id:userId,role:'delivery_staff'},{onConflict:'user_id,role'})
    if(role.error) return NextResponse.json({error:'Unable to enable delivery staff role.'},{status:400})
    const { data, error } = await supabase
      .from('delivery_partners')
      .insert({
        name: body.name.trim(),
        phone: body.phone!.trim(),
        user_id: userId,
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

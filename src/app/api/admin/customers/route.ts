import { NextResponse } from 'next/server'
import { STAFF_ROLES, requireStaffRole, writeAuditLog } from '../../../../lib/supabase-server'

export const dynamic = 'force-dynamic'

export async function GET(request: Request) {
  const auth = await requireStaffRole(request, STAFF_ROLES)
  if (!auth.ok) return auth.response
  const params = new URL(request.url).searchParams
  const page = Math.max(0, Math.min(100000, Number.parseInt(params.get('page') ?? '0', 10) || 0))
  const customer = params.get('customer')
  if (customer) {
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(customer))
      return NextResponse.json({ error: 'Invalid customer.' }, { status: 400 })
    const { data, count, error } = await auth.admin.from('orders')
      .select('id,reference,status,delivery_date,total_paise', { count: 'exact' }).eq('customer_id', customer)
      .order('created_at', { ascending: false }).order('id').range(page*25,page*25+24)
    if (error) return NextResponse.json({ error: error.message }, { status: 500 })
    return NextResponse.json({ orders: data ?? [], total: count ?? 0 }, { headers: { 'Cache-Control': 'no-store' } })
  }
  const search = (params.get('search') ?? '').trim().slice(0,80).replace(/[^\p{L}\p{N} @+.-]/gu, '')
  let query = auth.admin.from('profiles')
    .select('id,full_name,email,mobile_e164,preferred_language,status,account_status,terms_accepted_at,deletion_requested_at,scheduled_deletion_at,created_at', { count: 'exact' })
  const filter = params.get('accountStatus')
  if (filter === 'pending_deletion' || filter === 'deleting' || filter === 'active') query = query.eq('account_status', filter)
  query = query.neq('status', 'deleted')
  if (search) {
    const pattern = '%'+search+'%'
    query = query.or('full_name.ilike."' + pattern + '",mobile_e164.ilike."' + pattern + '",email.ilike."' + pattern + '"')
  }
  const sort = params.get('sort') === 'name' ? 'full_name' : 'created_at'
  const { data, count, error } = await query.order(sort, { ascending: sort === 'full_name' }).order('id').range(page*25,page*25+24)
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  const ids = (data ?? []).map(p => p.id)
  const addresses = ids.length ? await auth.admin.from('customer_addresses')
    .select('id,customer_id,label,address_line,locality,pin').in('customer_id', ids).is('deleted_at', null) : { data: [], error: null }
  if (addresses.error) return NextResponse.json({ error: addresses.error.message }, { status: 500 })
  const totals = new Map<string, { count: number; spend: number }>()
  if (ids.length) {
    for (let offset = 0; ; offset += 500) {
      const orders = await auth.admin.from('orders').select('id,customer_id,status,total_paise')
        .in('customer_id', ids).order('id').range(offset, offset+499)
      if (orders.error) return NextResponse.json({ error: orders.error.message }, { status: 500 })
      for (const o of orders.data ?? []) {
        const total = totals.get(o.customer_id) ?? { count: 0, spend: 0 }
        total.count++
        total.spend += o.status === 'cancelled' ? 0 : o.total_paise ?? 0
        totals.set(o.customer_id, total)
      }
      if (!orders.data || orders.data.length < 500) break
    }
  }
  const customers = (data ?? []).map(p => ({
    id: p.id, fullName: p.full_name ?? '', email: p.email ?? '', mobileE164: p.mobile_e164 ?? '',
    preferredLanguage: p.preferred_language ?? 'en', status: p.status ?? 'active', accountStatus: p.account_status ?? 'active', scheduledDeletionAt: p.scheduled_deletion_at ?? null,
    termsAcceptedAt: p.terms_accepted_at ?? null, deletionRequestedAt: p.deletion_requested_at ?? null,
    createdAt: p.created_at, orderCount: totals.get(p.id)?.count ?? 0, lifetimeSpendPaise: totals.get(p.id)?.spend ?? 0,
    addresses: (addresses.data ?? []).filter(a => a.customer_id === p.id),
  }))
  return NextResponse.json({ customers, total: count ?? 0 }, { headers: { 'Cache-Control': 'no-store' } })
}

export async function PATCH(request: Request) {
  const auth = await requireStaffRole(request, STAFF_ROLES)
  if (!auth.ok) return auth.response

  const body = (await request.json().catch(() => ({}))) as {
    customerId?: string
    status?: 'active' | 'suspended'
    reason?: string
  }

  const customerId = String(body.customerId ?? '').trim()
  const status = body.status
  if (!customerId || !status || !['active', 'suspended'].includes(status)) {
    return NextResponse.json({ error: 'Valid customerId and status (active/suspended) are required.' }, { status: 400 })
  }

  // Never allow modifying staff/admin accounts from the customer status endpoint
  const { data: targetRoles, error: lookupError } = await auth.admin
    .from('user_roles')
    .select('role')
    .eq('user_id', customerId)
  if (lookupError) return NextResponse.json({ error: 'Role check failed' }, { status: 503 })

  const isStaffTarget = (targetRoles ?? []).some(r =>
    ['super_admin', 'owner', 'admin', 'operations_manager'].includes(String(r.role))
  )
  if (isStaffTarget) {
    return NextResponse.json(
      { error: 'Staff accounts must be managed from the Super Admin Staff panel.' },
      { status: 403 }
    )
  }

  const { data, error } = await auth.admin
    .from('profiles')
    .update({
      status,
      updated_at: new Date().toISOString(),
    })
    .eq('id', customerId)
    .eq('account_status', 'active')
    .select('*')
    .single()

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 400 })
  }

  await writeAuditLog(auth.admin, auth.user.id, `customer.${status}`, 'profiles', customerId, {
    reason: body.reason?.trim() || null,
  })

  return NextResponse.json({ profile: data })
}

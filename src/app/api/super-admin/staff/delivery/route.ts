import { requireStaffRole, SUPER_ADMIN_ROLES, writeAuditLog } from '@/lib/supabase-server'

export async function POST(request: Request) {
  if (request.headers.get('sec-fetch-site') === 'cross-site' ||
      !request.headers.get('content-type')?.startsWith('application/json'))
    return Response.json({ error: 'Forbidden.' }, { status: 403 })
  const auth = await requireStaffRole(request, SUPER_ADMIN_ROLES)
  if (!auth.ok) return auth.response
  const body = await request.json().catch(() => null) as {
    userId?: string; partnerId?: string; phone?: string; name?: string; confirmed?: boolean
  } | null
  if (!body?.userId || body.confirmed !== true)
    return Response.json({ error: 'Confirm the delivery identity first.' }, { status: 400 })
  const db = auth.admin
  const [identity, role, profile, linked] = await Promise.all([
    db.auth.admin.getUserById(body.userId),
    db.from('user_roles').select('role').eq('user_id', body.userId).eq('role', 'delivery_staff').maybeSingle(),
    db.from('profiles').select('status').eq('id', body.userId).maybeSingle(),
    db.from('delivery_partners').select('id,is_active').eq('user_id', body.userId).maybeSingle(),
  ])
  const user = identity.data.user
  if (identity.error || role.error || profile.error || linked.error)
    return Response.json({ error: 'Could not verify delivery setup.' }, { status: 503 })
  if (!user?.email || !user.email_confirmed_at || !role.data || profile.data?.status !== 'active' ||
      (user.banned_until && Date.parse(user.banned_until) > Date.now()))
    return Response.json({ error: 'A verified, active delivery staff identity is required.' }, { status: 409 })
  if (linked.data)
    return Response.json(linked.data.is_active ? { ok: true } : { error: 'Partner is suspended. Review it in Delivery Management.' },
      { status: linked.data.is_active ? 200 : 409 })

  const email = user.email.trim().toLowerCase()
  const escaped = email.replace(/[\\%_]/g, '\\$&')
  const matching = await db.from('delivery_partners').select('id,user_id,is_active,invite_email').ilike('invite_email', escaped)
  if (matching.error) return Response.json({ error: 'Partner lookup unavailable.' }, { status: 503 })
  const candidates = (matching.data ?? []).filter(p => p.invite_email?.trim().toLowerCase() === email)
  if (candidates.length > 1 || candidates.some(p => p.user_id || !p.is_active))
    return Response.json({ error: 'Existing partner requires administrator review.' }, { status: 409 })
  if (candidates.length && body.partnerId !== candidates[0].id)
    return Response.json({ error: 'Select the matching existing partner first.' }, { status: 409 })
  let partnerId = body.partnerId
  if (partnerId) {
    const result = await db.rpc('link_delivery_identity', {
      actor: auth.user.id, partner_id: partnerId, identity_id: user.id,
    })
    if (result.error) return Response.json({ error: 'Link rejected. Review the existing partner.' }, { status: 409 })
  } else {
    const name = body.name?.trim()
    const phone = body.phone?.trim()
    if (!name || !phone || !/^\+?[\d -]{10,16}$/.test(phone))
      return Response.json({ error: 'Enter partner name and phone, or select an existing partner.' }, { status: 400 })
    const created = await db.from('delivery_partners').insert({
      user_id: user.id, invite_email: email, name, phone, is_active: true, available: false, assigned_zone_ids: [],
    }).select('id').single()
    if (created.error || !created.data)
      return Response.json({ error: 'Could not create partner. Check for an existing record.' }, { status: 409 })
    partnerId = created.data.id
  }
  await writeAuditLog(db, auth.user.id, 'partner.setup', 'delivery_partners', partnerId ?? null, { userId: user.id })
  return Response.json({ ok: true })
}

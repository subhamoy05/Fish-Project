import { NextResponse } from 'next/server'
import { SUPER_ADMIN_ROLES, requireStaffRole, writeAuditLog, type AppRole } from '../../../../lib/supabase-server'

export const dynamic = 'force-dynamic'

const VALID_ROLES: AppRole[] = ['super_admin', 'owner', 'admin', 'operations_manager', 'delivery_staff', 'customer']

export async function GET(request: Request) {
  const auth = await requireStaffRole(request, SUPER_ADMIN_ROLES)
  if (!auth.ok) return auth.response

  const [usersRes, rolesRes, profilesRes] = await Promise.all([
    auth.admin.auth.admin.listUsers({ perPage: 200 }),
    auth.admin.from('user_roles').select('*'),
    auth.admin.from('profiles').select('*'),
  ])

  if (usersRes.error) {
    return NextResponse.json({ error: usersRes.error.message }, { status: 500 })
  }

  const rolesByUser = new Map<string, AppRole[]>()
  for (const r of rolesRes.data ?? []) {
    const list = rolesByUser.get(r.user_id) ?? []
    list.push(r.role as AppRole)
    rolesByUser.set(r.user_id, list)
  }

  const profileById = new Map((profilesRes.data ?? []).map(p => [p.id, p]))

  const staff = usersRes.data.users.map(u => {
    const profile = profileById.get(u.id)
    const bannedUntil = (u as { banned_until?: string | null }).banned_until
    const suspended = Boolean(bannedUntil && Date.parse(bannedUntil) > Date.now())
    return {
      id: u.id,
      email: u.email ?? '',
      fullName: profile?.full_name ?? (u.user_metadata?.full_name as string | undefined) ?? '',
      mobileE164: profile?.mobile_e164 ?? u.phone ?? '',
      roles: rolesByUser.get(u.id) ?? ['customer'],
      suspended,
      lastSignInAt: u.last_sign_in_at ?? null,
      createdAt: u.created_at,
    }
  })

  return NextResponse.json({ staff }, { headers: { 'Cache-Control': 'no-store' } })
}

export async function POST(request: Request) {
  const auth = await requireStaffRole(request, SUPER_ADMIN_ROLES)
  if (!auth.ok) return auth.response

  const body = (await request.json().catch(() => ({}))) as {
    email?: string
    password?: string
    fullName?: string
    role?: AppRole
  }

  const email = String(body.email ?? '').trim().toLowerCase()
  const password = String(body.password ?? '')
  const fullName = String(body.fullName ?? '').trim()
  const role = body.role ?? 'admin'

  if (!email || password.length < 8 || !VALID_ROLES.includes(role)) {
    return NextResponse.json(
      { error: 'Valid email, 8+ character password, and valid role are required.' },
      { status: 400 }
    )
  }

  const created = await auth.admin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    user_metadata: { full_name: fullName },
  })

  if (created.error || !created.data.user) {
    return NextResponse.json({ error: created.error?.message ?? 'Could not create user.' }, { status: 400 })
  }

  const userId = created.data.user.id
  await auth.admin.from('profiles').upsert({ id: userId, full_name: fullName }, { onConflict: 'id' })
  await auth.admin.from('user_roles').upsert({ user_id: userId, role }, { onConflict: 'user_id,role' })

  await writeAuditLog(auth.admin, auth.user.id, 'staff.created', 'user_roles', userId, { email, role, fullName })
  return NextResponse.json({ id: userId, email, role }, { status: 201 })
}

export async function PATCH(request: Request) {
  const auth = await requireStaffRole(request, SUPER_ADMIN_ROLES)
  if (!auth.ok) return auth.response

  const body = (await request.json().catch(() => ({}))) as {
    userId?: string
    roles?: AppRole[]
    suspended?: boolean
  }

  const userId = String(body.userId ?? '').trim()
  if (!userId) {
    return NextResponse.json({ error: 'userId is required.' }, { status: 400 })
  }

  // Count active super admins to enforce last-active-super-admin safeguard
  const [{ data: allSuperRows }, usersRes] = await Promise.all([
    auth.admin.from('user_roles').select('user_id').eq('role', 'super_admin'),
    auth.admin.auth.admin.listUsers({ perPage: 200 }),
  ])
  const suspendedUserIds = new Set(
    (usersRes.data?.users ?? [])
      .filter(u => {
        const b = (u as { banned_until?: string | null }).banned_until
        return b && Date.parse(b) > Date.now()
      })
      .map(u => u.id)
  )

  const activeSuperAdminIds = new Set(
    (allSuperRows ?? []).map(r => r.user_id).filter(id => !suspendedUserIds.has(id))
  )

  const targetWasActiveSuper = activeSuperAdminIds.has(userId)

  if (Array.isArray(body.roles)) {
    const cleanRoles = body.roles.filter(r => VALID_ROLES.includes(r))
    if (!cleanRoles.length) {
      return NextResponse.json({ error: 'At least one valid role is required.' }, { status: 400 })
    }
    if (targetWasActiveSuper && !cleanRoles.includes('super_admin') && activeSuperAdminIds.size <= 1) {
      return NextResponse.json(
        { error: 'Cannot remove super_admin from the last active Super Admin.' },
        { status: 409 }
      )
    }
    await auth.admin.from('user_roles').delete().eq('user_id', userId)
    const { error } = await auth.admin
      .from('user_roles')
      .insert(cleanRoles.map(role => ({ user_id: userId, role })))
    if (error) {
      return NextResponse.json({ error: error.message }, { status: 400 })
    }
  }

  if (typeof body.suspended === 'boolean') {
    if (targetWasActiveSuper && body.suspended && activeSuperAdminIds.size <= 1) {
      return NextResponse.json(
        { error: 'Cannot suspend the last active Super Admin.' },
        { status: 409 }
      )
    }
    const { error } = await auth.admin.auth.admin.updateUserById(userId, {
      ban_duration: body.suspended ? '876000h' : 'none',
    })
    if (error) {
      return NextResponse.json({ error: error.message }, { status: 400 })
    }
  }

  await writeAuditLog(auth.admin, auth.user.id, 'staff.updated', 'user_roles', userId, body)
  return NextResponse.json({ ok: true })
}

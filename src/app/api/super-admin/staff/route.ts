import { NextResponse } from 'next/server'
import {
  SUPER_ADMIN_ROLES,
  requireStaffRole,
  writeAuditLog,
  type AppRole,
} from '../../../../lib/supabase-server'

export const dynamic = 'force-dynamic'

const VALID_ROLES: AppRole[] = [
  'super_admin',
  'owner',
  'admin',
  'operations_manager',
  'delivery_staff',
  'customer',
]

export async function GET(request: Request) {
  const auth = await requireStaffRole(request, SUPER_ADMIN_ROLES)
  if (!auth.ok) return auth.response

  const [usersRes, rolesRes, profilesRes, partnersRes] = await Promise.all([
    auth.admin.auth.admin.listUsers({ perPage: 200 }),
    auth.admin.from('user_roles').select('*'),
    auth.admin.from('profiles').select('*'),
    auth.admin.from('delivery_partners').select('id,user_id,is_active'),
  ])

  if (usersRes.error || rolesRes.error || profilesRes.error || partnersRes.error) {
    return NextResponse.json({ error: 'Could not load staff and delivery access.' }, { status: 503 })
  }

  const rolesByUser = new Map<string, AppRole[]>()
  for (const r of rolesRes.data ?? []) {
    const list = rolesByUser.get(r.user_id) ?? []
    list.push(r.role as AppRole)
    rolesByUser.set(r.user_id, list)
  }

  const profileById = new Map((profilesRes.data ?? []).map((p) => [p.id, p]))
  const partnerByUser = new Map((partnersRes.data ?? []).filter(p => p.user_id).map(p => [p.user_id, p]))

  const staff = usersRes.data.users.map((u) => {
    const profile = profileById.get(u.id)
    const bannedUntil = (u as { banned_until?: string | null }).banned_until
    const suspended =
      profile?.status === 'suspended' ||
      Boolean(bannedUntil && Date.parse(bannedUntil) > Date.now())
    return {
      id: u.id,
      email: u.email ?? '',
      fullName:
        profile?.full_name ??
        (u.user_metadata?.full_name as string | undefined) ??
        '',
      mobileE164: profile?.mobile_e164 ?? u.phone ?? '',
      roles: rolesByUser.get(u.id) ?? ['customer'],
      suspended,
      deliverySetup: !u.email_confirmed_at ? 'unverified' : !partnerByUser.has(u.id) ? 'unlinked'
        : partnerByUser.get(u.id)?.is_active ? 'linked' : 'suspended',
      lastSignInAt: u.last_sign_in_at ?? null,
      createdAt: u.created_at,
    }
  })

  return NextResponse.json(
    { staff },
    { headers: { 'Cache-Control': 'no-store' } },
  )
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

  const email = String(body.email ?? '')
    .trim()
    .toLowerCase()
  const password = String(body.password ?? '')
  const fullName = String(body.fullName ?? '').trim()
  const role = body.role ?? 'admin'

  if (!email || password.length < 8 || !VALID_ROLES.includes(role)) {
    return NextResponse.json(
      {
        error:
          'Valid email, 8+ character password, and valid role are required.',
      },
      { status: 400 },
    )
  }

  const created = await auth.admin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    user_metadata: { full_name: fullName },
  })

  if (created.error || !created.data.user) {
    return NextResponse.json(
      { error: created.error?.message ?? 'Could not create user.' },
      { status: 400 },
    )
  }

  const userId = created.data.user.id
  await auth.admin
    .from('profiles')
    .upsert({ id: userId, full_name: fullName }, { onConflict: 'id' })
  await auth.admin
    .from('user_roles')
    .upsert({ user_id: userId, role }, { onConflict: 'user_id,role' })

  await writeAuditLog(
    auth.admin,
    auth.user.id,
    'staff.created',
    'user_roles',
    userId,
    { email, role, fullName },
  )
  return NextResponse.json({ id: userId, email, role }, { status: 201 })
}

export async function PATCH(request: Request) {
  const auth = await requireStaffRole(request, SUPER_ADMIN_ROLES)
  if (!auth.ok) return auth.response

  const body = (await request.json().catch(() => ({}))) as {
    reason?: string
    userId?: string
    roles?: AppRole[]
    suspended?: boolean
  }

  const userId = String(body.userId ?? '').trim()
  if (!userId) {
    return NextResponse.json({ error: 'userId is required.' }, { status: 400 })
  }

  if (!body.reason?.trim() || body.roles?.some((r) => !VALID_ROLES.includes(r)))
    return NextResponse.json(
      { error: 'Reason and valid roles required' },
      { status: 400 },
    )
  const { error } = await auth.admin.rpc('change_staff', {
    actor: auth.user.id,
    target: userId,
    memberships: body.roles ?? null,
    suspend: body.suspended ?? null,
    reason: body.reason.trim(),
  })
  if (error)
    return NextResponse.json(
      { error: 'Change rejected. Keep at least one active super admin.' },
      { status: 409 },
    )
  if (body.suspended === false) {
    const account = await auth.admin.auth.admin.getUserById(userId)
    if (account.data.user?.banned_until) {
      const restored = await auth.admin.auth.admin.updateUserById(userId, {
        ban_duration: 'none',
      })
      if (restored.error)
        return NextResponse.json(
          { error: 'Legacy auth ban remains. Retry.' },
          { status: 409 },
        )
    }
  }
  return NextResponse.json({ ok: true })
}

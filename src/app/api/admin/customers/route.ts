import { NextResponse } from 'next/server'
import { STAFF_ROLES, requireStaffRole, writeAuditLog } from '../../../../lib/supabase-server'

export const dynamic = 'force-dynamic'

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

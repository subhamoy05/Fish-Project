import { NextResponse } from 'next/server'
import { SUPER_ADMIN_ROLES, requireStaffRole } from '../../../../lib/supabase-server'

export const dynamic = 'force-dynamic'

export async function GET(request: Request) {
  const auth = await requireStaffRole(request, SUPER_ADMIN_ROLES)
  if (!auth.ok) return auth.response

  const { data, error } = await auth.admin
    .from('audit_logs')
    .select('*, profiles(full_name,mobile_e164)')
    .order('created_at', { ascending: false })
    .limit(200)

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 })
  }

  return NextResponse.json({ logs: data ?? [] }, { headers: { 'Cache-Control': 'no-store' } })
}

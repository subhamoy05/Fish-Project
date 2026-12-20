import { requireStaffRole, writeAuditLog } from '@/lib/supabase-server'

// Recovery links sent from the Dashboard have no originating login page.
export async function GET(request: Request) {
  const auth = await requireStaffRole(request)
  return new Response(null, {
    status: auth.ok ? 204 : auth.response.status,
    headers: { 'Cache-Control': 'no-store' },
  })
}

export async function POST(request: Request) {
  const auth = await requireStaffRole(request)
  if (!auth.ok) return auth.response
  await writeAuditLog(auth.admin, auth.user.id, 'admin.access_verified', 'user_roles', auth.user.id, {})
  return new Response(null, { status: 204 })
}

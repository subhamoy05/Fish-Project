import { NextResponse } from 'next/server'
import { requireStaffRole, STAFF_ROLES } from '@/lib/supabase-server'

export const dynamic = 'force-dynamic'
export async function GET(request: Request) {
  const auth = await requireStaffRole(request, STAFF_ROLES)
  if (!auth.ok) return auth.response
  const { data, error } = await auth.admin.from('notifications').select('id,template,created_at')
    .order('created_at', { ascending: false }).limit(10)
  if (error) return NextResponse.json({ error: 'Unable to load notifications.' }, { status: 503 })
  return NextResponse.json({ notifications: data ?? [] }, { headers: { 'Cache-Control': 'no-store' } })
}

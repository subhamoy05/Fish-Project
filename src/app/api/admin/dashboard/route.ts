import { NextResponse } from 'next/server'
import type { DashboardSummary } from '@/lib/admin-dashboard'
import { validDashboardRange } from '@/lib/admin-dashboard'
import { requireStaffRole, STAFF_ROLES } from '@/lib/supabase-server'
import { loadDashboardFallback } from '@/lib/admin-dashboard-fallback'

export const dynamic = 'force-dynamic'

export async function GET(request: Request) {
  const auth = await requireStaffRole(request, STAFF_ROLES)
  if (!auth.ok) return auth.response
  const params = new URL(request.url).searchParams
  const start = params.get('start') ?? ''
  const end = params.get('end') ?? ''
  if (!validDashboardRange(start, end)) return NextResponse.json({ error: 'Invalid date range.' }, { status: 400 })
  const endExclusive = new Date(Date.parse(end) + 86400000).toISOString().slice(0, 10)
  const { data, error } = await auth.admin.rpc('admin_dashboard_summary', {
    p_start: start + 'T00:00:00+05:30',
    p_end: endExclusive + 'T00:00:00+05:30',
  })
  if (error) {
    const missing = error.code === 'PGRST202' || error.code === '42883'
    if (missing) {
      try {
        return NextResponse.json(await loadDashboardFallback(auth.admin, start, endExclusive), { headers: { 'Cache-Control': 'no-store' } })
      } catch {
        return NextResponse.json({ error: 'Unable to load the dashboard summary.' }, { status: 503 })
      }
    }
    return NextResponse.json({ error: 'Unable to load the dashboard summary.' }, { status: 503 })
  }
  return NextResponse.json(data as DashboardSummary, { headers: { 'Cache-Control': 'no-store' } })
}

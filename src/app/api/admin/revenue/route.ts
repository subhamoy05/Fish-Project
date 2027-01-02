import { NextResponse } from 'next/server'
import { STAFF_ROLES, requireStaffRole } from '@/lib/supabase-server'

export async function GET(request: Request) {
  const auth = await requireStaffRole(request, STAFF_ROLES)
  if (!auth.ok) return auth.response
  const params = new URL(request.url).searchParams
  const start = params.get('from') || null
  const end = params.get('to') || null
  const period = params.get('period') ?? 'day'
  if (
    !['day', 'week', 'month'].includes(period) ||
    (start && end && start > end) ||
    [start, end].some(
      (d) =>
        d &&
        (!/^\d{4}-\d{2}-\d{2}$/.test(d) ||
          !Number.isFinite(Date.parse(d)) ||
          new Date(d).toISOString().slice(0, 10) !== d),
    )
  )
    return NextResponse.json({ error: 'Invalid delivery date range or grouping.' }, { status: 400 })
  const { data, error } = await auth.admin.rpc('revenue_report', { start_day: start, end_day: end, period })
  if (error) {
    console.error('Revenue query failed', error.code)
    return NextResponse.json({ error: 'Revenue report unavailable.' }, { status: 500 })
  }
  return NextResponse.json(data)
}

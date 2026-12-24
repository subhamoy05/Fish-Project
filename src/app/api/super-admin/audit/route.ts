import { NextResponse } from 'next/server'
import { SUPER_ADMIN_ROLES, requireStaffRole } from '../../../../lib/supabase-server'

export const dynamic = 'force-dynamic'

export async function GET(request: Request) {
  const auth = await requireStaffRole(request, SUPER_ADMIN_ROLES)
  if (!auth.ok) return auth.response

  const params = new URL(request.url).searchParams
  const page = Math.max(0, Math.min(100000, Number.parseInt(params.get('page') ?? '0', 10) || 0))
  const search = (params.get('search') ?? '').trim().slice(0,100)
  const sort = params.get('direction') === 'asc'
  if (search) {
    const result = await auth.admin.rpc('admin_audit_search', { p_search: search, p_offset: page*50, p_ascending: sort })
    if (!result.error) return NextResponse.json(result.data, { headers: { 'Cache-Control': 'no-store' } })
    if (!['PGRST202','42883'].includes(result.error.code))
      return NextResponse.json({ error: result.error.message }, { status: 500 })
    // Compatibility until the aggregate migration is applied.
    const logs = []
    let total = 0
    for (let offset = 0; ; offset += 200) {
      const batch = await auth.admin.from('audit_logs').select('id,actor_id,action,entity,entity_id,metadata,created_at,profiles(full_name,mobile_e164)')
        .order('created_at', { ascending: sort }).order('id').range(offset, offset+199)
      if (batch.error) return NextResponse.json({ error: batch.error.message }, { status: 500 })
      for (const row of batch.data ?? []) {
        const profile = Array.isArray(row.profiles) ? row.profiles[0] : row.profiles
        if (![row.action,row.entity,profile?.full_name ?? '',JSON.stringify(row.metadata ?? {})].join(' ').toLowerCase().includes(search.toLowerCase())) continue
        if (total >= page*50 && logs.length < 50) logs.push(row)
        total++
      }
      if (!batch.data || batch.data.length < 200) break
    }
    return NextResponse.json({ logs, total }, { headers: { 'Cache-Control': 'no-store' } })
  }
  const query = auth.admin.from('audit_logs').select('id,actor_id,action,entity,entity_id,metadata,created_at,profiles(full_name,mobile_e164)', { count: 'exact' })
  const { data, count, error } = await query.order('created_at', { ascending: sort }).order('id').range(page*50,page*50+49)
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ logs: data ?? [], total: count ?? 0 }, { headers: { 'Cache-Control': 'no-store' } })
}

import { NextResponse } from 'next/server'
import { SUPER_ADMIN_ROLES, getSupabaseEnv, isMissingTableError, requireStaffRole } from '../../../../lib/supabase-server'

export const dynamic = 'force-dynamic'

export async function GET(request: Request) {
  const auth = await requireStaffRole(request, SUPER_ADMIN_ROLES)
  if (!auth.ok) return auth.response

  const tablesToCheck = [
    'categories',
    'products',
    'product_variants',
    'daily_prices',
    'daily_inventory',
    'service_areas',
    'business_settings',
    'orders',
    'order_items',
    'payments',
    'profiles',
    'user_roles',
    'audit_logs',
    'coupons',
    'reviews',
    'refunds',
    'notifications',
    'banners',
    'service_area_localities',
  ]

  const tableStatus = await Promise.all(
    tablesToCheck.map(async table => {
      const res = await auth.admin.from(table).select('*', { count: 'exact', head: true })
      if (res.error && isMissingTableError(res.error)) {
        return { table, present: false, count: 0, note: 'Pending migration' }
      }
      if (res.error) {
        return { table, present: false, count: 0, note: res.error.message }
      }
      return { table, present: true, count: res.count ?? 0, note: 'OK' }
    })
  )

  const bucketsRes = await auth.admin.storage.listBuckets()
  const buckets = (bucketsRes.data ?? []).map(b => ({ id: b.id, public: b.public }))
  const env = getSupabaseEnv()

  return NextResponse.json(
    {
      healthy: tableStatus.filter(t => ['products', 'categories', 'orders', 'profiles', 'user_roles'].includes(t.table)).every(t => t.present),
      checkedAt: new Date().toISOString(),
      supabaseConfigured: Boolean(env.url && env.publishableKey && env.serviceRoleKey),
      storageBuckets: buckets,
      tableStatus,
    },
    { headers: { 'Cache-Control': 'no-store' } }
  )
}

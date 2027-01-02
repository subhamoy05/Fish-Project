import type { SupabaseClient } from '@supabase/supabase-js'

type CapacityRow = { delivery_date: string; service_area_id: string; booked: number }

// Legacy deployments can display capacity without the newer RPC. Checkout
// still requires the authoritative RPC and its reservation checks.
export async function loadStorefrontCapacity(admin: SupabaseClient, todayDate: string): Promise<CapacityRow[]> {
  const { data, error } = await admin.rpc('upcoming_capacity')
  if (!error) return (data ?? []) as CapacityRow[]
  const missingRpc = (error.code === 'PGRST202' || error.code === '42883') &&
    (error.message ?? '').includes('upcoming_capacity')
  if (!missingRpc) throw error

  const today = Date.parse(todayDate + 'T00:00:00Z')
  const dateAt = (offset: number) => new Date(today + offset * 86400000).toISOString().slice(0, 10)
  const counts = new Map<string, CapacityRow>()
  const pageSize = 1000
  for (let start = 0; ; start += pageSize) {
    const page = await admin.from('orders').select('id,delivery_date,service_area_id')
      .gte('delivery_date', dateAt(1)).lte('delivery_date', dateAt(31))
      .neq('status', 'cancelled').order('id').range(start, start + pageSize - 1)
    if (page.error) throw page.error
    const rows = page.data ?? []
    for (const row of rows) {
      const key = row.delivery_date + ':' + row.service_area_id
      const previous = counts.get(key)
      if (previous) previous.booked++
      else counts.set(key, { delivery_date: row.delivery_date, service_area_id: row.service_area_id, booked: 1 })
    }
    if (rows.length < pageSize) break
  }
  return [...counts.values()]
}

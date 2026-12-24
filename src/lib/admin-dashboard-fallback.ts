import type { SupabaseClient } from '@supabase/supabase-js'
import type { DashboardSummary } from './admin-dashboard'
import { kolkataDate } from './admin-dashboard'

// Compatibility during rollout of the aggregate function.
export async function loadDashboardFallback(db: SupabaseClient, start: string, endExclusive: string): Promise<DashboardSummary> {
  async function pages<T>(query: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>) {
    const rows: T[] = []
    for (let offset = 0; ; offset += 500) {
      const { data, error } = await query(offset, offset + 499)
      if (error) throw new Error(error.message)
      rows.push(...(data ?? []))
      if (!data || data.length < 500) return rows
    }
  }
  type Order = DashboardSummary['recent'][number] & { deleted_at: string | null }
  type Product = { id: string; name: { en?: string }; product_variants: { active: boolean; available_quantity_grams: number }[] }
  const [orders, products, customers, areas, tomorrow, refunds] = await Promise.all([
    pages<Order>((a,b) => db.from('orders').select('id,reference,status,payment_status,total_paise,delivery_date,created_at,deleted_at')
      .gte('created_at', start + 'T00:00:00+05:30').lt('created_at', endExclusive + 'T00:00:00+05:30')
      .order('created_at', { ascending: false }).order('id').range(a,b)),
    pages<Product>((a,b) => db.from('products').select('id,name,product_variants(active,available_quantity_grams)')
      .eq('active', true).eq('archived', false).order('id').range(a,b)),
    db.from('user_roles').select('user_id', { count: 'exact', head: true }).eq('role', 'customer'),
    db.from('service_areas').select('id', { count: 'exact', head: true }).eq('active', true),
    db.from('orders').select('id', { count: 'exact', head: true }).is('deleted_at', null).neq('status','cancelled')
      .eq('delivery_date', new Date(Date.parse(kolkataDate() + 'T00:00:00Z') + 86400000).toISOString().slice(0,10)),
    db.from('refund_transactions').select('id', { count: 'exact', head: true }).in('refund_status', ['pending','under_review','approved','processing']),
  ])
  const failure = [customers, areas, tomorrow, refunds].find(r => r.error)
  if (failure?.error) throw new Error(failure.error.message)
  const stock = products.map(p => ({ id: p.id, name: p.name,
    grams: (p.product_variants ?? []).filter(v => v.active).reduce((sum,v) => sum + (v.available_quantity_grams ?? 0), 0)
  })).filter(p => p.grams < 2000).sort((a,b) => a.grams - b.grams)
  const status = new Map<string, number>()
  const daily = new Map<string, number>()
  let paidPaise = 0, authorizedPaise = 0, pending = 0
  for (const o of orders) {
    status.set(o.status, (status.get(o.status) ?? 0) + 1)
    if (['pending_payment','confirmed','procurement_pending','procured','preparing','packed'].includes(o.status)) pending++
    const paid = o.status !== 'cancelled' && o.payment_status === 'paid' ? o.total_paise : 0
    const authorized = o.status !== 'cancelled' && o.payment_status === 'authorized' ? o.total_paise : 0
    paidPaise += paid
    authorizedPaise += authorized
    const day = kolkataDate(new Date(o.created_at))
    daily.set(day, (daily.get(day) ?? 0) + paid + authorized)
  }
  return {
    orders: orders.length, paidPaise, authorizedPaise, pending, tomorrow: tomorrow.count ?? 0,
    products: products.length, customers: customers.count ?? 0, serviceAreas: areas.count ?? 0,
    lowStock: stock.length, stockAlerts: stock.slice(0,8), pendingRefunds: refunds.count ?? 0,
    status: [...status].map(([status,count]) => ({ status,count })).sort((a,b) => b.count - a.count),
    daily: [...daily].map(([day,revenue]) => ({day,revenue})).sort((a,b) => a.day.localeCompare(b.day)),
    recent: orders.filter(o => !o.deleted_at).slice(0,8),
  }
}

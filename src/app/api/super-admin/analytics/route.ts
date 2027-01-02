import { businessDate } from '@/business'
import { NextResponse } from 'next/server'
import type { SupplierRecord } from '../../../../lib/platform-types'
import {
  SUPER_ADMIN_ROLES,
  isMissingTableError,
  readBusinessSetting,
  requireStaffRole,
  writeAuditLog,
  writeBusinessSetting,
} from '../../../../lib/supabase-server'

export const dynamic = 'force-dynamic'

export async function GET(request: Request) {
  const auth = await requireStaffRole(request, SUPER_ADMIN_ROLES)
  if (!auth.ok) return auth.response

  const [suppliers, ordersRes, productsRes, variantsRes, pricesRes, auditRes, profilesRes] = await Promise.all([
    readBusinessSetting<SupplierRecord[]>(auth.admin, 'suppliers_directory', []),
    auth.admin
      .from('orders')
      .select('id,customer_id,status,payment_status,total_paise,subtotal_paise,discount_paise,delivery_fee_paise,order_items(product_id,quantity,gross_grams,unit_price_paise)')
      .neq('status', 'cancelled'),
    auth.admin.from('products').select('id,sku,slug,name,category_id,active'),
    auth.admin.from('product_variants').select('product_id,grams,purchase_price_paise,available_quantity_grams,active'),
    auth.admin.from('daily_prices').select('product_id,purchase_price_paise,selling_price_paise,effective_date').lte('effective_date', businessDate()).order('effective_date', { ascending: false }),
    auth.admin.from('audit_logs').select('id,action,entity,entity_id,metadata,created_at,actor_id').order('created_at', { ascending: false }).limit(100),
    auth.admin.from('profiles').select('id,status,created_at'),
  ])

  const latestCost = new Map<string, number>()
  for (const r of pricesRes.data ?? []) {
    if (!latestCost.has(r.product_id)) latestCost.set(r.product_id, r.purchase_price_paise ?? 0)
  }

  const productPerf = new Map<
    string,
    { productId: string; name: string; sku: string; unitsSold: number; gramsSold: number; revenuePaise: number; costPaise: number; profitPaise: number; marginPct: number }
  >()
  for (const p of productsRes.data ?? []) {
    productPerf.set(p.id, {
      productId: p.id,
      name: p.name?.en ?? p.slug,
      sku: p.sku,
      unitsSold: 0,
      gramsSold: 0,
      revenuePaise: 0,
      costPaise: 0,
      profitPaise: 0,
      marginPct: 0,
    })
  }

  for (const ord of ordersRes.data ?? []) {
    const items = (ord.order_items ?? []) as Array<{ product_id: string; quantity: number; gross_grams: number; unit_price_paise: number }>
    for (const item of items) {
      const entry = productPerf.get(item.product_id)
      if (!entry) continue
      const rev = item.unit_price_paise * item.quantity
      const costPerKg = latestCost.get(item.product_id) ?? 0
      const cost = Math.round((costPerKg * item.gross_grams * item.quantity) / 1000)
      entry.unitsSold += item.quantity
      entry.gramsSold += item.gross_grams * item.quantity
      entry.revenuePaise += rev
      entry.costPaise += cost
      entry.profitPaise = entry.revenuePaise - entry.costPaise
      entry.marginPct = entry.revenuePaise > 0 ? Math.round((entry.profitPaise / entry.revenuePaise) * 1000) / 10 : 0
    }
  }

  const stockAlerts = (productsRes.data ?? [])
    .map(p => {
      const vars = (variantsRes.data ?? []).filter(v => v.product_id === p.id && v.active)
      const totalGrams = vars.reduce((s, v) => s + (v.available_quantity_grams ?? 0), 0)
      return { id: p.id, name: p.name?.en ?? p.slug, sku: p.sku, active: p.active, totalGrams }
    })
    .filter(p => p.active && p.totalGrams < 2000)

  const movementsRes = await auth.admin
    .from('stock_movements')
    .select('*, products(name)')
    .order('created_at', { ascending: false })
    .limit(50)

  const thirtyDaysAgo = Date.now() - 30 * 24 * 60 * 60 * 1000
  const profiles = profilesRes.data ?? []
  const ordersByCustomer = new Map<string, number>()
  let totalOrderRevenuePaise = 0
  for (const ord of ordersRes.data ?? []) {
    if (ord.customer_id) {
      ordersByCustomer.set(ord.customer_id, (ordersByCustomer.get(ord.customer_id) ?? 0) + 1)
    }
    totalOrderRevenuePaise += ord.total_paise ?? 0
  }
  const totalCustomers = profiles.length
  const newCustomers30d = profiles.filter(p => Date.parse(p.created_at) >= thirtyDaysAgo).length
  const activeCustomers = profiles.filter(p => (p.status ?? 'active') === 'active').length
  const suspendedCustomers = profiles.filter(p => p.status === 'suspended').length
  const deletionRequestedCustomers = profiles.filter(p => p.status === 'deletion_requested').length
  const returningCustomers = [...ordersByCustomer.values()].filter(cnt => cnt >= 2).length
  const customersWithOrders = ordersByCustomer.size
  const retentionRatePct =
    customersWithOrders > 0 ? Math.round((returningCustomers / customersWithOrders) * 1000) / 10 : 0
  const avgOrderValuePaise =
    (ordersRes.data?.length ?? 0) > 0
      ? Math.round(totalOrderRevenuePaise / (ordersRes.data?.length ?? 1))
      : 0

  return NextResponse.json(
    {
      suppliers,
      productPerformance: [...productPerf.values()].sort((a, b) => b.revenuePaise - a.revenuePaise),
      stockAlerts,
      stockMovements: movementsRes.error && isMissingTableError(movementsRes.error) ? [] : movementsRes.data ?? [],
      priceAndProductAudit: (auditRes.data ?? []).filter(l =>
        ['products', 'daily_prices', 'product_variants', 'categories'].includes(l.entity)
      ),
      customerAnalytics: {
        totalCustomers,
        newCustomers30d,
        returningCustomers,
        activeCustomers,
        suspendedCustomers,
        deletionRequestedCustomers,
        retentionRatePct,
        avgOrderValuePaise,
      },
    },
    { headers: { 'Cache-Control': 'no-store' } }
  )
}

export async function POST(request: Request) {
  const auth = await requireStaffRole(request, SUPER_ADMIN_ROLES)
  if (!auth.ok) return auth.response

  const body = (await request.json().catch(() => ({}))) as Partial<SupplierRecord>
  const name = String(body.name ?? '').trim()
  if (!name) return NextResponse.json({ error: 'Supplier name is required.' }, { status: 400 })

  const suppliers = await readBusinessSetting<SupplierRecord[]>(auth.admin, 'suppliers_directory', [])
  const id = body.id?.trim() || `sup-${Date.now()}`
  const record: SupplierRecord = {
    id,
    name,
    contactPerson: String(body.contactPerson ?? '').trim(),
    phone: String(body.phone ?? '').trim(),
    location: String(body.location ?? '').trim(),
    notes: String(body.notes ?? '').trim(),
    active: body.active !== false,
    createdAt: body.createdAt ?? new Date().toISOString(),
  }

  const idx = suppliers.findIndex(s => s.id === id)
  if (idx >= 0) suppliers[idx] = record
  else suppliers.push(record)

  await writeBusinessSetting(auth.admin, 'suppliers_directory', suppliers, auth.user.id)
  await writeAuditLog(auth.admin, auth.user.id, 'supplier.saved', 'business_settings', null, record)
  return NextResponse.json({ suppliers })
}

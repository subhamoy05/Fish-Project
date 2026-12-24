import { NextResponse } from 'next/server'
import { snapshotAddress } from '@/lib/delivery-snapshot'
import { requireStaffRole, STAFF_ROLES } from '@/lib/supabase-server'
import { businessMidnight, combinedOrderFilters, orderSearchTerm, validOrderFilters } from '@/lib/order-deletion-filters'

export const dynamic = 'force-dynamic'
export async function GET(request: Request) {
  const auth = await requireStaffRole(request, STAFF_ROLES)
  if (!auth.ok) return auth.response
  const params = new URL(request.url).searchParams
  const page = Math.max(0, Math.min(100000, Number.parseInt(params.get('page') ?? '0', 10) || 0))
  const size = params.get('export') === '1' ? 100 : 25
  const search = orderSearchTerm(params.get('search') ?? '')
  const status = params.get('status') ?? ''
  const date = params.get('date') ?? ''
  const sort = params.get('sort') === 'total' ? 'total_paise' : params.get('sort') === 'delivery' ? 'delivery_date' : 'created_at'
  const ascending = params.get('direction') === 'asc'
  let advanced: unknown = {}
  try { advanced = JSON.parse(params.get('advanced') ?? '{}') } catch {
    return NextResponse.json({ error: 'Invalid order filters.' }, { status: 400 })
  }
  if (!validOrderFilters(advanced)) return NextResponse.json({ error: 'Invalid order filters.' }, { status: 400 })
  let frozenPage: { ids: string[]; total: number } | null = null
  if (params.get('allHistory') === '1' && auth.roles.includes('super_admin')) {
    const filters = combinedOrderFilters(advanced, search, status, date)
    if (!validOrderFilters(filters)) return NextResponse.json({ error: 'Invalid order filters.' }, { status: 400 })
    const pageResult = await auth.admin.rpc('super_admin_order_page', {
      actor: auth.user.id, filters, sort_key: sort === 'total_paise' ? 'total' : sort === 'delivery_date' ? 'delivery' : 'created',
      ascending, page_offset: page * size, page_size: size,
    })
    if (pageResult.error) return NextResponse.json({ error: 'Order search unavailable.' }, { status: 503 })
    frozenPage = pageResult.data as { ids: string[]; total: number }
    if (!frozenPage.ids.length) return NextResponse.json({ orders: [], total: frozenPage.total })
  }
  let query = auth.admin.from('orders').select(
    'id,reference,customer_id,status,payment_status,delivery_partner_id,delivery_date,delivery_window,subtotal_paise,discount_paise,delivery_fee_paise,total_paise,created_at,updated_at,deleted_at,deleted_by,delivery_address_snapshot,order_can_archive,customer_addresses(address_line,locality,pin),service_areas(id,name,pin),profiles(id,full_name,mobile_e164),payments(id,provider,status,amount_paise,provider_payment_id),order_status_history(id,from_status,to_status,note,created_at),order_items(id,product_id,variant_id,preparation,gross_grams,unit_price_paise,quantity,products(id,slug,name,image_path))',
    { count: 'exact' }
  )
  if (frozenPage) query = query.in('id', frozenPage.ids)
  else {
  query = params.get('bin') === '1' ? query.not('deleted_at','is',null) : query.is('deleted_at',null)
  if (advanced.from) query = query.gte('created_at', businessMidnight(advanced.from))
  if (advanced.to) {
    const next = new Date(advanced.to + 'T00:00:00Z')
    next.setUTCDate(next.getUTCDate() + 1)
    query = query.lt('created_at', businessMidnight(next.toISOString().slice(0, 10)))
  }
  if (advanced.before) query = query.lt('created_at', businessMidnight(advanced.before))
  if (advanced.status) query = query.eq('status', advanced.status)
  if (advanced.paymentStatus) query = query.eq('payment_status', advanced.paymentStatus)
  if (advanced.method) query = query.eq('delivery_address_snapshot->>paymentMethod', advanced.method)
  if (advanced.customer) query = query.eq('customer_id', advanced.customer)
  if (advanced.partner) query = query.eq('delivery_partner_id', advanced.partner)
  if (advanced.zone) query = query.eq('service_area_id', advanced.zone)
  if (advanced.order) {
    if (/^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(advanced.order))
      query = query.eq('id', advanced.order)
    else query = query.eq('reference', advanced.order)
  }
  if (status && /^[a-z_]+$/.test(status)) query = query.eq('status',status)
  if (/^\d{4}-\d{2}-\d{2}$/.test(date)) query = query.eq('delivery_date',date)
  if (search) {
    const pattern = '%' + search.replace(/[%,_]/g, '') + '%'
    const [profiles, areas] = await Promise.all([
      auth.admin.from('profiles').select('id').or('full_name.ilike."' + pattern + '",mobile_e164.ilike."' + pattern + '"').limit(200),
      auth.admin.from('service_areas').select('id').or('name.ilike."' + pattern + '",pin.ilike."' + pattern + '"').limit(200),
    ])
    if (profiles.error || areas.error) return NextResponse.json({ error: 'Search failed.' }, { status: 500 })
    const filters = ['reference.ilike."' + pattern + '"']
    if (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(search)) filters.push('id.eq.' + search)
    if (profiles.data?.length) filters.push('customer_id.in.(' + profiles.data.map(p => p.id).join(',') + ')')
    if (areas.data?.length) filters.push('service_area_id.in.(' + areas.data.map(p => p.id).join(',') + ')')
    query = query.or(filters.join(','))
  }
  }
  query = query.order(sort, { ascending }).order('id')
  const { data, error, count } = await (frozenPage ? query : query.range(page * size, page * size + size - 1))
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  const orders = (data ?? []).map(row => ({
    id: row.id, reference: row.reference, customerId: row.customer_id, status: row.status,
    paymentStatus: row.payment_status, deliveryPartnerId: row.delivery_partner_id,
    deliveryDate: row.delivery_date, deliveryWindow: row.delivery_window,
    subtotalPaise: row.subtotal_paise, discountPaise: row.discount_paise, deliveryFeePaise: row.delivery_fee_paise,
    totalPaise: row.total_paise, createdAt: row.created_at, updatedAt: row.updated_at,
    deletedAt: row.deleted_at, deletedBy: row.deleted_by, canArchive: row.order_can_archive,
    customer: Array.isArray(row.profiles) ? row.profiles[0] : row.profiles,
    address: row.delivery_address_snapshot ? snapshotAddress(row.delivery_address_snapshot) : Array.isArray(row.customer_addresses) ? row.customer_addresses[0] : row.customer_addresses,
    serviceArea: Array.isArray(row.service_areas) ? row.service_areas[0] : row.service_areas,
    payments: row.payments ?? [], history: row.order_status_history ?? [],
    items: (row.order_items ?? []).map((item: Record<string, unknown>) => ({
      id: item.id, productId: item.product_id, variantId: item.variant_id, preparation: item.preparation,
      grossGrams: item.gross_grams, unitPricePaise: item.unit_price_paise, quantity: item.quantity,
      product: Array.isArray(item.products) ? item.products[0] : item.products,
    })),
  }))
  return NextResponse.json({ orders, total: frozenPage?.total ?? count ?? 0 }, { headers: { 'Cache-Control': 'no-store' } })
}

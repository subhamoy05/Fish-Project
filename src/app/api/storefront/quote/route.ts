import { createSupabaseAdmin } from '@/lib/supabase-server'
import { loadCatalogDataset, loadDeliveryDataset } from '@/lib/storefront-data'
import { getAvailableDatesForArea } from '@/lib/delivery-dates'
import { quoteItem } from '@/lib/cart-quote'

function reject(code: string, status = 409) {
  return Response.json({ code }, { status })
}

// A quote never reserves inventory. Checkout repeats validation under its revision guard.
export async function POST(request: Request) {
  const body = await request.json().catch(() => null)
  const catalogOnly = body && body.zoneId === undefined && body.date === undefined && body.localityId === undefined
  if (!body || !Number.isSafeInteger(body.grams) || body.grams <= 0 ||
      !Number.isSafeInteger(body.quantity) || body.quantity < 1 ||
      typeof body.productId !== 'string' || !/^[0-9a-f-]{36}$/i.test(body.productId) ||
      typeof body.cut !== 'string' ||
      (!catalogOnly && (typeof body.zoneId !== 'string' || typeof body.date !== 'string' ||
      !/^\d{4}-\d{2}-\d{2}$/.test(body.date)))) return reject('invalid', 400)

  const { productId, grams, cut, quantity, date, zoneId, localityId } = body
  if (quantity > 99) return reject('limited')
  const admin = createSupabaseAdmin()
  if (!admin) return reject('verification', 503)
  try {
    if (catalogOnly) {
      const catalog = await loadCatalogDataset(admin, false, productId)
      const result = quoteItem(catalog, productId, grams, cut, quantity)
      if (result.code) return reject(result.code)
      return Response.json(result, { headers: { 'Cache-Control': 'no-store' } })
    }
    const [catalog, delivery, capacity] = await Promise.all([
      loadCatalogDataset(admin, false, productId),
      loadDeliveryDataset(admin),
      admin.from('orders').select('service_area_id,delivery_date', { count: 'exact' })
        .gte('delivery_date', new Date().toISOString().slice(0, 10)).lte('delivery_date', date)
        .neq('status', 'cancelled'),
    ])
    if (capacity.error) throw capacity.error
    if (capacity.count !== capacity.data.length) throw new Error('Incomplete capacity data')
    const byZone = new Map<string, number>()
    const total = new Map<string, number>()
    for (const row of capacity.data) {
      const key = row.delivery_date + ':' + row.service_area_id
      byZone.set(key, (byZone.get(key) ?? 0) + 1)
      total.set(row.delivery_date, (total.get(row.delivery_date) ?? 0) + 1)
    }
    const zone = delivery.zones.find(z => z.id === zoneId)
    const locality = delivery.localities.find(l => l.zoneId === zoneId && l.id === localityId)
    if (!zone || ((zone.coverage === 'localities' || localityId) && !locality)) return reject('delivery')
    const dates = getAvailableDatesForArea(delivery.operating, zone, delivery.closures,
      delivery.capacityOverrides, byZone, total, locality?.id)
    if (!dates.includes(date)) return reject('delivery')

    const result = quoteItem(catalog, productId, grams, cut, quantity, date)
    if (result.code) return reject(result.code)
    return Response.json(result, { headers: { 'Cache-Control': 'no-store' } })
  } catch (error) {
    console.error('Cart quote failed', error)
    return reject('verification', 503)
  }
}

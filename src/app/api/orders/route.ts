import {snapshotAddress} from '../../../lib/delivery-snapshot'
import { isPointInGeoJsonPolygon, isValidCoordinates } from '../../../lib/map-config'
import { NextResponse } from 'next/server'
import { normalizeIndianMobile, priceForWeight } from '../../../business'
import { defaultOperatingSettings, defaultPaymentSettings } from '../../../lib/platform-defaults'
import { loadCatalogDataset, loadDeliveryDataset } from '../../../lib/storefront-data'
import {
  isMissingTableError,
  readBusinessSetting,
  requireAuthUser,
  writeAuditLog,
} from '../../../lib/supabase-server'

export const dynamic = 'force-dynamic'

function mapOrderRow(row: Record<string, unknown>) {
  const items = Array.isArray(row.order_items) ? row.order_items : []
  const address = Array.isArray(row.customer_addresses) ? row.customer_addresses[0] : row.customer_addresses
  const area = Array.isArray(row.service_areas) ? row.service_areas[0] : row.service_areas
  const profile = Array.isArray(row.profiles) ? row.profiles[0] : row.profiles
  const payments = Array.isArray(row.payments) ? row.payments : []
  const history = Array.isArray(row.order_status_history) ? row.order_status_history : []
  return {
    id: row.id,
    reference: row.reference,
    status: row.status,
    paymentStatus: row.payment_status,
    deliveryDate: row.delivery_date,
    deliveryWindow: row.delivery_window,
    subtotalPaise: row.subtotal_paise,
    discountPaise: row.discount_paise,
    deliveryFeePaise: row.delivery_fee_paise,
    totalPaise: row.total_paise,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    customer: profile,
    address: row.delivery_address_snapshot ? snapshotAddress(row.delivery_address_snapshot as Record<string, string>) : address,
    serviceArea: area,
    payments,
    history,
    items: items.map((item: Record<string, unknown>) => {
      const prod = Array.isArray(item.products) ? item.products[0] : item.products
      return {
        id: item.id,
        productId: item.product_id,
        variantId: item.variant_id,
        preparation: item.preparation,
        grossGrams: item.gross_grams,
        unitPricePaise: item.unit_price_paise,
        quantity: item.quantity,
        product: prod,
      }
    }),
  }
}

export async function GET(request: Request) {
  const auth = await requireAuthUser(request)
  if (!auth.ok) return auth.response

  const { data, error } = await auth.admin
    .from('orders')
    .select(
      '*, customer_addresses(*), service_areas(id,name,pin), profiles(id,full_name,mobile_e164), payments(*), order_status_history(*), order_items(*, products(id,slug,name,image_path))'
    )
    .eq('customer_id', auth.user.id)
    .order('created_at', { ascending: false })
    .limit(50)

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 })
  }

  return NextResponse.json({ orders: (data ?? []).map(row => mapOrderRow(row as Record<string, unknown>)) })
}

type PlaceOrderBody = {
  idempotencyKey?: string
  customerName?: string
  phone?: string
  addressId?: string
  address?: {
    house?: string
    building?: string
    street?: string
    landmark?: string
    instructions?: string
  }
  latitude?: number
  longitude?: number
  gpsAccuracy?: number
  pin?: string
  serviceAreaId?: string
  localityId?: string
  localityName?: string
  deliveryDate?: string
  paymentMethod?: 'cod' | 'online'
  paymentReference?: string
  couponCode?: string
  items?: Array<{
    productId: string
    grams: number
    preparationCode: string
    preparationLabel?: string
    quantity: number
  }>
}

function getAvailableDatesForArea(
  operating: typeof defaultOperatingSettings,
  area: { id: string; dailyCapacity: number; cutoffTime?: string },
  closures: Array<{ zoneId?: string; localityId?: string; start: string; end: string; active: boolean }>,
  overrides: Array<{ zoneId: string; date: string; limit: number }>,
  bookedByDateAndZone: Map<string, number>,
  bookedByDateTotal: Map<string, number>,
  localityId?: string
) {
  if (!operating.storeOpen || operating.suspended) return []
  const now = new Date()
  const ist = new Date(now.getTime() + 330 * 60000)
  const cutoff = area.cutoffTime ?? operating.cutoff
  const [ch, cm] = cutoff.split(':').map(Number)
  const boundary = new Date(ist)
  boundary.setUTCHours(ch || 22, cm || 0, 0, 0)
  const passed = ist.getTime() >= boundary.getTime()
  const firstOffset = passed ? 2 : 1
  const dates: string[] = []
  for (let i = 0; i < 30 && dates.length < 7; i++) {
    const d = new Date(ist)
    d.setUTCDate(d.getUTCDate() + firstOffset + i)
    const dateStr = d.toISOString().slice(0, 10)
    const weekday = d.getUTCDay()
    if (!operating.weekdays.includes(weekday)) continue
    if (operating.holidays.includes(dateStr)) continue
    const closed = closures.some(
      c =>
        c.active &&
        c.start <= dateStr &&
        c.end >= dateStr &&
        (!c.zoneId || c.zoneId === area.id) &&
        (!c.localityId || !localityId || c.localityId === localityId)
    )
    if (closed) continue
    const zoneLimit = overrides.find(o => o.zoneId === area.id && o.date === dateStr)?.limit ?? area.dailyCapacity
    const zoneBooked = bookedByDateAndZone.get(`${dateStr}:${area.id}`) ?? 0
    if (zoneLimit > 0 && zoneBooked >= zoneLimit) continue
    if (zoneLimit === 0) continue
    const totalBooked = bookedByDateTotal.get(dateStr) ?? 0
    if (operating.dailyCapacity > 0 && totalBooked >= operating.dailyCapacity) continue
    dates.push(dateStr)
  }
  return dates
}

export async function POST(request: Request) {
  const auth = await requireAuthUser(request)
  if (!auth.ok) return auth.response

  const { data: customerProfile } = await auth.admin
    .from('profiles')
    .select('status')
    .eq('id', auth.user.id)
    .maybeSingle()

  if (customerProfile?.status === 'suspended') {
    return NextResponse.json(
      { error: 'Your account is currently suspended. Please contact customer support.' },
      { status: 403 }
    )
  }

  let body: PlaceOrderBody
  try {
    body = (await request.json()) as PlaceOrderBody
  } catch {
    return NextResponse.json({ error: 'Invalid JSON payload.' }, { status: 400 })
  }

  const idempotencyKey = String(body.idempotencyKey ?? '').trim()
  if (!idempotencyKey) {
    return NextResponse.json({ error: 'Missing idempotency key.' }, { status: 400 })
  }

  // Idempotent replay protection
  const { data: existingOrder } = await auth.admin
    .from('orders')
    .select(
      '*, customer_addresses(*), service_areas(id,name,pin), profiles(id,full_name,mobile_e164), payments(*), order_status_history(*), order_items(*, products(id,slug,name,image_path))'
    )
    .eq('customer_id', auth.user.id)
    .eq('idempotency_key', idempotencyKey)
    .maybeSingle()

  if (existingOrder) {
    return NextResponse.json({ order: mapOrderRow(existingOrder as Record<string, unknown>), idempotent: true })
  }

  const customerName = String(body.customerName ?? '').trim()
  const mobile = normalizeIndianMobile(String(body.phone ?? ''))
  if (!customerName || !mobile) {
    return NextResponse.json({ error: 'Enter your full name and a valid 10-digit Indian mobile number.' }, { status: 400 })
  }

  const paymentSettings = await readBusinessSetting(auth.admin, 'payment_settings', defaultPaymentSettings)
  const paymentMethod = body.paymentMethod === 'online' ? 'online' : 'cod'
  if (paymentMethod === 'cod' && !paymentSettings.codEnabled) {
    return NextResponse.json({ error: 'Cash on Delivery is currently disabled.' }, { status: 400 })
  }
  if (paymentMethod === 'online' && !paymentSettings.onlineEnabled) {
    return NextResponse.json({ error: 'Online/UPI payment is currently disabled.' }, { status: 400 })
  }

  const requestedItems = Array.isArray(body.items) ? body.items : []
  if (!requestedItems.length) {
    return NextResponse.json({ error: 'Your cart is empty.' }, { status: 400 })
  }

  // Load authoritative catalog and delivery data
  const [catalogData, deliveryData] = await Promise.all([
    loadCatalogDataset(auth.admin, false),
    loadDeliveryDataset(auth.admin, false),
  ])

  const area = deliveryData.zones.find(z => z.id === body.serviceAreaId && z.active && !z.archived)
  if (!area) {
    return NextResponse.json({ error: 'Selected delivery area is unavailable.' }, { status: 400 })
  }

  if (body.pin !== area.pin || typeof body.longitude !== 'number' || !isValidCoordinates(body.latitude, body.longitude) ||
      (area.boundaryGeometry && !isPointInGeoJsonPolygon(body.latitude, body.longitude, area.boundaryGeometry))) {
    return NextResponse.json({error: 'Confirm a doorstep within the selected delivery area.'}, {status: 400})
  }
  const locality = body.localityId
    ? deliveryData.localities.find(l => l.id === body.localityId && l.zoneId === area.id && l.active && !l.archived)
    : undefined
  if ((area.coverage === 'localities' || body.localityId) && !locality) {
    return NextResponse.json({ error: 'Select an approved locality for this PIN code.' }, { status: 400 })
  }

  const deliveryDate = String(body.deliveryDate ?? '').trim()
  const { data: activeOrdersForDates } = await auth.admin
    .from('orders')
    .select('service_area_id, delivery_date')
    .gte('delivery_date', new Date().toISOString().slice(0, 10))
    .neq('status', 'cancelled')

  const bookedByDateAndZone = new Map<string, number>()
  const bookedByDateTotal = new Map<string, number>()
  for (const row of activeOrdersForDates ?? []) {
    const key = `${row.delivery_date}:${row.service_area_id}`
    bookedByDateAndZone.set(key, (bookedByDateAndZone.get(key) ?? 0) + 1)
    bookedByDateTotal.set(row.delivery_date, (bookedByDateTotal.get(row.delivery_date) ?? 0) + 1)
  }

  const availableDates = getAvailableDatesForArea(
    deliveryData.operating,
    area,
    deliveryData.closures,
    deliveryData.capacityOverrides,
    bookedByDateAndZone,
    bookedByDateTotal,
    locality?.id
  )
  if (!availableDates.includes(deliveryDate)) {
    return NextResponse.json({ error: 'The selected delivery date is no longer available.' }, { status: 400 })
  }

  // Validate each item against live DB products, variants, stock, and prices
  const orderItemsPayload: Array<{
    product_id: string
    variant_id: string
    preparation: Record<string, unknown>
    gross_grams: number
    unit_price_paise: number
    quantity: number
    variantStockGrams: number
  }> = []

  let subtotalPaise = 0

  for (const reqItem of requestedItems) {
    const qty = Number(reqItem.quantity)
    const grams = Number(reqItem.grams)
    if (!Number.isInteger(qty) || qty < 1 || qty > 99 || !Number.isInteger(grams) || grams <= 0) {
      return NextResponse.json({ error: 'Invalid quantity or weight selection.' }, { status: 400 })
    }
    const product = catalogData.products.find(p => p.id === reqItem.productId || p.slug === reqItem.productId)
    if (!product || !product.active || product.archived || !product.inStock) {
      return NextResponse.json({ error: 'One or more products in your cart are unavailable.' }, { status: 400 })
    }

    const prepCode = String(reqItem.preparationCode || product.preparationCodes[0] || 'whole')
    const prepOption = catalogData.preparationOptions.find(p => p.code === prepCode)
    if (!prepOption?.active || !product.preparationCodes.includes(prepCode)) {
      return NextResponse.json({ error: `Invalid preparation selection for ${product.nameEn}.` }, { status: 400 })
    }
    const prepChargePaise =
      prepOption?.chargeType === 'fixed'
        ? prepOption.chargePaise
        : prepOption?.chargeType === 'per_kg'
        ? Math.round((prepOption.chargePaise * grams) / 1000)
        : 0

    const variant = product.variants.find(v => v.grams === grams && v.active)
    if (!variant) {
      return NextResponse.json({ error: `${grams}g weight is not available for ${product.nameEn}.` }, { status: 400 })
    }

    const requiredGrams = grams * qty
    if (variant.availableQuantityGrams < requiredGrams) {
      return NextResponse.json(
        { error: `Insufficient stock for ${product.nameEn} (${grams}g).` },
        { status: 400 }
      )
    }

    // Compute authoritative price per kg -> portion price in paise
    const perKgEffective =
      product.effectivePricePaise > 0
        ? product.effectivePricePaise
        : variant.sellingPricePaise > 0
        ? variant.sellingPricePaise
        : product.sellingPricePaise

    const baseUnitPaise = priceForWeight(perKgEffective, grams)
    if (baseUnitPaise == null || baseUnitPaise <= 0) {
      return NextResponse.json({ error: `Pricing is not configured for ${product.nameEn}.` }, { status: 400 })
    }
    const unitPricePaise = baseUnitPaise + prepChargePaise

    subtotalPaise += unitPricePaise * qty
    orderItemsPayload.push({
      product_id: product.id,
      variant_id: variant.id,
      preparation: {
        code: prepCode,
        label: reqItem.preparationLabel ?? prepCode,
      },
      gross_grams: grams,
      unit_price_paise: unitPricePaise,
      quantity: qty,
      variantStockGrams: variant.availableQuantityGrams,
    })
  }

  if (subtotalPaise < area.minimumOrderPaise) {
    return NextResponse.json(
      { error: `Minimum order for ${area.name} is ₹${Math.round(area.minimumOrderPaise / 100)}.` },
      { status: 400 }
    )
  }

  // Coupon discount validation
  let discountPaise = 0
  let appliedCouponId: string | null = null
  const couponCode = String(body.couponCode ?? '').trim().toUpperCase()
  if (couponCode) {
    const { data: coupon, error: couponErr } = await auth.admin
      .from('coupons')
      .select('*')
      .ilike('code', couponCode)
      .maybeSingle()

    if (couponErr && !isMissingTableError(couponErr)) {
      return NextResponse.json({ error: couponErr.message }, { status: 500 })
    }
    if (coupon && coupon.active) {
      const now = Date.now()
      const validWindow =
        (!coupon.starts_at || Date.parse(coupon.starts_at) <= now) &&
        (!coupon.ends_at || Date.parse(coupon.ends_at) >= now) &&
        (coupon.max_redemptions == null || coupon.redeemed_count < coupon.max_redemptions) &&
        subtotalPaise >= (coupon.minimum_order_paise ?? 0)

      if (!validWindow) {
        return NextResponse.json({ error: 'Applied coupon is no longer valid for this order.' }, { status: 400 })
      }
      const { data: redeemed } = await auth.admin
        .from('coupon_redemptions')
        .select('id')
        .eq('coupon_id', coupon.id)
        .eq('customer_id', auth.user.id)
        .maybeSingle()
      if (redeemed) {
        return NextResponse.json({ error: 'You have already used this coupon.' }, { status: 400 })
      }
      appliedCouponId = coupon.id
      discountPaise =
        coupon.discount_percent != null && coupon.discount_percent > 0
          ? Math.round((subtotalPaise * coupon.discount_percent) / 100)
          : Math.min(subtotalPaise, coupon.discount_paise ?? 0)
    } else if (!couponErr) {
      return NextResponse.json({ error: 'Coupon code is invalid or inactive.' }, { status: 400 })
    }
  }

  const netAfterDiscount = Math.max(0, subtotalPaise - discountPaise)
  const qualifiesFreeDelivery =
    area.freeDeliveryAbovePaise != null && netAfterDiscount >= area.freeDeliveryAbovePaise
  const deliveryFeePaise = qualifiesFreeDelivery ? 0 : area.deliveryFeePaise
  const totalPaise = netAfterDiscount + deliveryFeePaise

  // Ensure profile exists and update full_name & mobile
  await auth.admin.from('profiles').upsert(
    {
      id: auth.user.id,
      full_name: customerName,
      mobile_e164: mobile,
      updated_at: new Date().toISOString(),
    },
    { onConflict: 'id' }
  )

  // Resolve or create customer_address
  let addressId = body.addressId?.trim()
  let addressFields = body.address
  if (addressId) {
    const { data: existingAddr } = await auth.admin
      .from('customer_addresses')
      .select('*')
      .eq('id', addressId)
      .eq('customer_id', auth.user.id)
      .maybeSingle()
    if (!existingAddr || existingAddr.pin !== area.pin || existingAddr.service_area_id !== area.id || (locality && existingAddr.locality !== locality.name)) return NextResponse.json({error:'Select an address in this locality.'},{status:400})
    if (existingAddr.latitude != null && (Number(existingAddr.latitude)!==body.latitude || Number(existingAddr.longitude)!==body.longitude)) return NextResponse.json({error:'Confirm the pin for this saved address.'},{status:400})
    addressFields={house:existingAddr.house_no ?? existingAddr.address_line,building:existingAddr.building,street:existingAddr.street,landmark:existingAddr.landmark,instructions:existingAddr.instructions}

  }

  if (!addressId) {
    const house = String(body.address?.house ?? '').trim()
    const building = String(body.address?.building ?? '').trim()
    const street = String(body.address?.street ?? '').trim()
    const landmark = String(body.address?.landmark ?? '').trim()
    const instructions = String(body.address?.instructions ?? '').trim()
    if (!house || !street) {
      return NextResponse.json({ error: 'House/flat number and street are required.' }, { status: 400 })
    }
    const addressLine = [house, building, street, landmark, instructions ? `Note: ${instructions}` : '']
      .filter(Boolean)
      .join(', ')

    const { data: createdAddr, error: addrErr } = await auth.admin
      .from('customer_addresses')
      .insert({
        customer_id: auth.user.id,
        label: 'Home', latitude: body.latitude, longitude: body.longitude,
        gps_accuracy: Number.isFinite(body.gpsAccuracy) ? body.gpsAccuracy : null, confirmed_locality_key: locality?.id, location_confirmed_at: new Date().toISOString(),
        address_line: addressLine,
        locality: locality?.name ?? body.localityName ?? area.name,
        pin: area.pin,
        service_area_id: area.id,
        is_default: false,
      })
      .select('id')
      .single()

    if (addrErr || !createdAddr) {
      return NextResponse.json({ error: addrErr?.message ?? 'Could not save delivery address.' }, { status: 500 })
    }
    addressId = createdAddr.id
  }

  const slotStart = area.windowStart ?? deliveryData.operating.deliveryStart ?? '07:00'
  const slotEnd = area.windowEnd ?? deliveryData.operating.deliveryEnd ?? '11:00'
  const deliveryWindow = `[${deliveryDate}T${slotStart}:00+05:30,${deliveryDate}T${slotEnd}:00+05:30]`
  const reference = `TM-${new Date().toISOString().slice(2, 10).replaceAll('-', '')}-${Math.random()
    .toString(36)
    .slice(2, 7)
    .toUpperCase()}`

  const orderStatus = paymentMethod === 'online' ? 'confirmed' : 'confirmed'
  const paymentStatus = paymentMethod === 'online' ? 'authorized' : 'pending'

  const { data: orderRow, error: orderErr } = await auth.admin
    .from('orders')
    .insert({
      reference,
      customer_id: auth.user.id,
      address_id: addressId,
      service_area_id: area.id,
      delivery_date: deliveryDate,
      delivery_window: deliveryWindow,
      delivery_latitude: body.latitude, delivery_longitude: body.longitude, delivery_pincode: area.pin,
      delivery_address_snapshot: {...addressFields, area: locality?.name ?? area.name,
        pin: area.pin, city: area.city, state: area.state, customerName: body.customerName, phone: body.phone, paymentMethod},

      status: orderStatus,
      payment_status: paymentStatus,
      subtotal_paise: subtotalPaise,
      discount_paise: discountPaise,
      delivery_fee_paise: deliveryFeePaise,
      total_paise: totalPaise,
      idempotency_key: idempotencyKey,
    })
    .select('*')
    .single()

  if (orderErr || !orderRow) {
    return NextResponse.json({ error: orderErr?.message ?? 'Could not create order.' }, { status: 500 })
  }

  // Insert order items, status history, capacity reservation, payment, and update variant stock
  const { error: itemsErr } = await auth.admin.from('order_items').insert(
    orderItemsPayload.map(item => ({
      order_id: orderRow.id,
      product_id: item.product_id,
      variant_id: item.variant_id,
      preparation: item.preparation,
      gross_grams: item.gross_grams,
      unit_price_paise: item.unit_price_paise,
      quantity: item.quantity,
    }))
  )

  if (itemsErr) {
    return NextResponse.json({ error: itemsErr.message }, { status: 500 })
  }

  await Promise.all([
    auth.admin.from('order_status_history').insert({
      order_id: orderRow.id,
      from_status: null,
      to_status: orderStatus,
      actor_id: auth.user.id,
      note: couponCode ? `Order placed (coupon ${couponCode})` : 'Order placed via storefront',
    }),
    auth.admin.from('capacity_reservations').insert({
      service_area_id: area.id,
      delivery_date: deliveryDate,
      order_id: orderRow.id,
    }),
    auth.admin.from('payments').insert({
      order_id: orderRow.id,
      provider: paymentMethod === 'online' ? 'upi_manual' : 'cod',
      provider_payment_id: body.paymentReference?.trim() || null,
      amount_paise: totalPaise,
      status: paymentStatus,
    }),
    ...orderItemsPayload.map(item =>
      auth.admin
        .from('product_variants')
        .update({
          available_quantity_grams: Math.max(0, item.variantStockGrams - item.gross_grams * item.quantity),
        })
        .eq('id', item.variant_id)
    ),
  ])

  if (appliedCouponId) {
    await auth.admin.from('coupon_redemptions').insert({
      coupon_id: appliedCouponId,
      customer_id: auth.user.id,
      order_id: orderRow.id,
    })
    const { data: couponRow } = await auth.admin
      .from('coupons')
      .select('redeemed_count')
      .eq('id', appliedCouponId)
      .maybeSingle()
    await auth.admin
      .from('coupons')
      .update({ redeemed_count: (couponRow?.redeemed_count ?? 0) + 1 })
      .eq('id', appliedCouponId)
  }

  // Record notification if notifications table exists
  const notifRes = await auth.admin.from('notifications').insert({
    customer_id: auth.user.id,
    channel: 'web',
    template: 'order_confirmed',
    payload: {
      title: `Order ${reference} confirmed`,
      message: `Your order of ₹${Math.round(totalPaise / 100)} is scheduled for ${deliveryDate}.`,
      order_id: orderRow.id,
    },
    status: 'sent',
    sent_at: new Date().toISOString(),
  })
  if (notifRes.error && !isMissingTableError(notifRes.error)) {
    // Non-fatal
  }

  // Clear persistent cart items after successful order placement
  try {
    await auth.admin.from('cart_items').delete().eq('customer_id', auth.user.id)
  } catch {
    // Non-fatal if cart_items migration is pending
  }

  await writeAuditLog(auth.admin, auth.user.id, 'order.created', 'orders', orderRow.id, {
    reference,
    totalPaise,
    deliveryDate,
    serviceAreaId: area.id,
  })

  const { data: hydrated } = await auth.admin
    .from('orders')
    .select(
      '*, customer_addresses(*), service_areas(id,name,pin), profiles(id,full_name,mobile_e164), payments(*), order_status_history(*), order_items(*, products(id,slug,name,image_path))'
    )
    .eq('id', orderRow.id)
    .single()

  return NextResponse.json(
    { order: mapOrderRow((hydrated ?? orderRow) as Record<string, unknown>) },
    { status: 201 }
  )
}

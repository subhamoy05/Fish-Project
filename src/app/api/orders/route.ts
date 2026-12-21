import { mapOrderRow, orderDetailsSelect } from '../../../lib/order-details'
import { isPointInGeoJsonPolygon, isValidCoordinates } from '../../../lib/map-config'
import { NextResponse } from 'next/server'
import { normalizeIndianMobile, priceForWeight } from '../../../business'
import { defaultOperatingSettings, defaultPaymentSettings } from '../../../lib/platform-defaults'
import { loadCatalogDataset, loadDeliveryDataset } from '../../../lib/storefront-data'
import { isMissingTableError, requireAuthUser, writeAuditLog } from '../../../lib/supabase-server'

export const dynamic = 'force-dynamic'

export async function GET(request: Request) {
  const auth = await requireAuthUser(request)
  if (!auth.ok) return auth.response

  const orders: ReturnType<typeof mapOrderRow>[] = []
  const pageSize = 100
  for (let offset = 0; ; offset += pageSize) {
    const { data, error } = await auth.admin
      .from('orders')
      .select(orderDetailsSelect)
      .eq('customer_id', auth.user.id)
      .order('created_at', { ascending: false })
      .order('id', { ascending: false })
      .range(offset, offset + pageSize - 1)
    if (error) {
      console.error('Order history query failed', { code: error.code })
      return NextResponse.json({ error: 'Unable to load your orders.' }, { status: 500 })
    }
    orders.push(...(data ?? []).map((row) => mapOrderRow(row as Record<string, unknown>)))
    if (!data || data.length < pageSize) break
  }
  return NextResponse.json({ orders }, { headers: { 'Cache-Control': 'private, no-store' } })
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
  localityId?: string,
) {
  if (!operating.storeOpen || operating.suspended) return []
  const now = new Date()
  const ist = new Date(now.getTime() + 330 * 60000)
  const cutoff = area.cutoffTime ?? operating.cutoff
  const [ch, cm] = cutoff.split(':').map(Number)
  const boundary = new Date(ist)
  boundary.setUTCHours(Number.isFinite(ch) ? ch : 22, Number.isFinite(cm) ? cm : 0, 0, 0)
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
      (c) =>
        c.active &&
        c.start <= dateStr &&
        c.end >= dateStr &&
        (!c.zoneId || c.zoneId === area.id) &&
        (!c.localityId || !localityId || c.localityId === localityId),
    )
    if (closed) continue
    const zoneLimit =
      overrides.find((o) => o.zoneId === area.id && o.date === dateStr)?.limit ?? area.dailyCapacity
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

  const { data: customerProfile, error: profileError } = await auth.admin
    .from('profiles')
    .select('status')
    .eq('id', auth.user.id)
    .maybeSingle()

  if (profileError) return NextResponse.json({ error: 'Account lookup unavailable.' }, { status: 503 })
  if (customerProfile?.status === 'suspended') {
    return NextResponse.json(
      { error: 'Your account is currently suspended. Please contact customer support.' },
      { status: 403 },
    )
  }

  let body: PlaceOrderBody
  try {
    body = (await request.json()) as PlaceOrderBody
  } catch {
    return NextResponse.json({ error: 'Invalid JSON payload.' }, { status: 400 })
  }

  if (
    !body ||
    typeof body !== 'object' ||
    !Array.isArray(body.items) ||
    body.items.some((item) => !item || typeof item !== 'object')
  ) {
    return NextResponse.json({ error: 'Invalid order details.' }, { status: 400 })
  }
  if (body.paymentMethod !== undefined && body.paymentMethod !== 'cod') {
    return NextResponse.json({ error: 'Only Cash on Delivery is supported.' }, { status: 400 })
  }
  const idempotencyKey = String(body.idempotencyKey ?? '').trim()
  if (!idempotencyKey || idempotencyKey.length > 128) {
    return NextResponse.json({ error: 'Missing idempotency key.' }, { status: 400 })
  }

  // Idempotent replay protection
  const { data: existingOrder, error: lookupError } = await auth.admin
    .from('orders')
    .select(orderDetailsSelect)
    .eq('customer_id', auth.user.id)
    .eq('idempotency_key', idempotencyKey)
    .maybeSingle()

  if (lookupError) return NextResponse.json({ error: 'Could not confirm order history.' }, { status: 503 })
  if (existingOrder) {
    return NextResponse.json({
      order: mapOrderRow(existingOrder as Record<string, unknown>),
      idempotent: true,
    })
  }

  const customerName = String(body.customerName ?? '').trim()
  const mobile = normalizeIndianMobile(String(body.phone ?? ''))
  if (!customerName || !mobile) {
    return NextResponse.json(
      { error: 'Enter your full name and a valid 10-digit Indian mobile number.' },
      { status: 400 },
    )
  }

  const { data: revision, error: revisionError } = await auth.admin.rpc('checkout_revision')
  if (revisionError || !revision)
    return NextResponse.json({ error: 'Checkout temporarily unavailable.' }, { status: 503 })
  const { data: settings, error: settingsError } = await auth.admin
    .from('business_settings')
    .select('key,value')
    .in('key', ['payment_settings', 'operating_settings', 'delivery_extras'])
  if (settingsError) return NextResponse.json({ error: 'Checkout settings unavailable.' }, { status: 503 })
  const config = Object.fromEntries((settings ?? []).map((row) => [row.key, row.value]))
  const paymentSettings = { ...defaultPaymentSettings, ...config.payment_settings }
  const paymentMethod = 'cod'
  if (paymentSettings.codEnabled !== true) {
    return NextResponse.json({ error: 'Cash on Delivery is currently disabled.' }, { status: 400 })
  }

  const requestedItems = Array.isArray(body.items) ? body.items : []
  if (!requestedItems.length) {
    return NextResponse.json({ error: 'Your cart is empty.' }, { status: 400 })
  }

  // Load authoritative catalog and delivery data
  const [catalogData, deliveryData] = await Promise.all([
    loadCatalogDataset(auth.admin, false),
    loadDeliveryDataset(auth.admin, false, config),
  ])

  const area = deliveryData.zones.find((z) => z.id === body.serviceAreaId && z.active && !z.archived)
  if (!area) {
    return NextResponse.json({ error: 'Selected delivery area is unavailable.' }, { status: 400 })
  }

  if (
    body.pin !== area.pin ||
    typeof body.longitude !== 'number' ||
    !isValidCoordinates(body.latitude, body.longitude) ||
    (area.boundaryGeometry && !isPointInGeoJsonPolygon(body.latitude, body.longitude, area.boundaryGeometry))
  ) {
    return NextResponse.json(
      { error: 'Confirm a doorstep within the selected delivery area.' },
      { status: 400 },
    )
  }
  const locality = body.localityId
    ? deliveryData.localities.find(
        (l) => l.id === body.localityId && l.zoneId === area.id && l.active && !l.archived,
      )
    : undefined
  if ((area.coverage === 'localities' || body.localityId) && !locality) {
    return NextResponse.json({ error: 'Select an approved locality for this PIN code.' }, { status: 400 })
  }

  const deliveryDate = String(body.deliveryDate ?? '').trim()
  const { data: activeOrdersForDates, error: capacityError } = await auth.admin
    .from('orders')
    .select('service_area_id, delivery_date')
    .gte('delivery_date', new Date().toISOString().slice(0, 10))
    .neq('status', 'cancelled')

  if (capacityError) return NextResponse.json({ error: 'Delivery dates unavailable.' }, { status: 503 })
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
    locality?.id,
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
  }> = []

  let subtotalPaise = 0

  for (const reqItem of requestedItems) {
    const qty = Number(reqItem.quantity)
    const grams = Number(reqItem.grams)
    if (!Number.isInteger(qty) || qty < 1 || qty > 99 || !Number.isInteger(grams) || grams <= 0) {
      return NextResponse.json({ error: 'Invalid quantity or weight selection.' }, { status: 400 })
    }
    const product = catalogData.products.find(
      (p) => p.id === reqItem.productId || p.slug === reqItem.productId,
    )
    if (!product || !product.active || product.archived || !product.inStock) {
      return NextResponse.json(
        { error: 'One or more products in your cart are unavailable.' },
        { status: 400 },
      )
    }

    const prepCode = String(reqItem.preparationCode || product.preparationCodes[0] || 'whole')
    const prepOption = catalogData.preparationOptions.find((p) => p.code === prepCode)
    if (!prepOption?.active || !product.preparationCodes.includes(prepCode)) {
      return NextResponse.json(
        { error: `Invalid preparation selection for ${product.nameEn}.` },
        { status: 400 },
      )
    }
    const prepChargePaise =
      prepOption?.chargeType === 'fixed'
        ? prepOption.chargePaise
        : prepOption?.chargeType === 'per_kg'
          ? Math.round((prepOption.chargePaise * grams) / 1000)
          : 0

    const variant = product.variants.find((v) => v.grams === grams && v.active)
    if (!variant) {
      return NextResponse.json(
        { error: `${grams}g weight is not available for ${product.nameEn}.` },
        { status: 400 },
      )
    }

    const requiredGrams = grams * qty
    if (variant.availableQuantityGrams < requiredGrams) {
      return NextResponse.json(
        { error: `Insufficient stock for ${product.nameEn} (${grams}g).` },
        { status: 400 },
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
        product_snapshot: {
          id: product.id,
          slug: product.slug,
          name: { en: product.nameEn, bn: product.nameBn },
          image_path: product.imagePath,
        },
      },
      gross_grams: grams,
      unit_price_paise: unitPricePaise,
      quantity: qty,
    })
  }

  if (subtotalPaise < area.minimumOrderPaise) {
    return NextResponse.json(
      { error: `Minimum order for ${area.name} is ₹${Math.round(area.minimumOrderPaise / 100)}.` },
      { status: 400 },
    )
  }

  // Coupon discount validation
  let discountPaise = 0
  let appliedCouponId: string | null = null
  const couponCode = String(body.couponCode ?? '')
    .trim()
    .toUpperCase()
  if (couponCode) {
    const { data: coupon, error: couponErr } = await auth.admin
      .from('coupons')
      .select('*')
      .eq('code', couponCode)
      .maybeSingle()

    if (couponErr) {
      return NextResponse.json({ error: 'Coupon validation unavailable.' }, { status: 500 })
    }
    if (coupon && coupon.active) {
      const now = Date.now()
      const validWindow =
        (!coupon.starts_at || Date.parse(coupon.starts_at) <= now) &&
        (!coupon.ends_at || Date.parse(coupon.ends_at) >= now) &&
        (coupon.max_redemptions == null || coupon.redeemed_count < coupon.max_redemptions) &&
        subtotalPaise >= (coupon.minimum_order_paise ?? 0)

      if (!validWindow) {
        return NextResponse.json(
          { error: 'Applied coupon is no longer valid for this order.' },
          { status: 400 },
        )
      }
      const { data: redeemed, error: redemptionError } = await auth.admin
        .from('coupon_redemptions')
        .select('id')
        .eq('coupon_id', coupon.id)
        .eq('customer_id', auth.user.id)
        .maybeSingle()
      if (redemptionError) return NextResponse.json({ error: 'Coupon lookup unavailable.' }, { status: 503 })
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

  let addressVersion
  let newAddress
  const addressId = String(body.addressId ?? '').trim()
  let addressFields = body.address
  if (addressId) {
    const { data: existingAddr } = await auth.admin
      .from('customer_addresses')
      .select('*')
      .eq('id', addressId)
      .eq('customer_id', auth.user.id)
      .maybeSingle()
    if (
      !existingAddr ||
      existingAddr.pin !== area.pin ||
      existingAddr.service_area_id !== area.id ||
      (locality && existingAddr.locality !== locality.name)
    )
      return NextResponse.json({ error: 'Select an address in this locality.' }, { status: 400 })
    if (
      existingAddr.latitude != null &&
      (Number(existingAddr.latitude) !== body.latitude || Number(existingAddr.longitude) !== body.longitude)
    )
      return NextResponse.json({ error: 'Confirm the pin for this saved address.' }, { status: 400 })
    addressVersion = existingAddr.updated_at
    addressFields = {
      house: existingAddr.house_no ?? existingAddr.address_line,
      building: existingAddr.building,
      street: existingAddr.street,
      landmark: existingAddr.landmark,
      instructions: existingAddr.instructions,
    }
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

    newAddress = {
      customer_id: auth.user.id,
      label: 'Home',
      latitude: body.latitude,
      longitude: body.longitude,
      gps_accuracy: Number.isFinite(body.gpsAccuracy) ? body.gpsAccuracy : null,
      confirmed_locality_key: locality?.id,
      location_confirmed_at: new Date().toISOString(),
      address_line: addressLine,
      locality: locality?.name ?? body.localityName ?? area.name,
      pin: area.pin,
      service_area_id: area.id,
      is_default: false,
    }
  }

  const slotStart = (area.windowStart ?? deliveryData.operating.deliveryStart ?? '07:00').slice(0, 5)
  const slotEnd = (area.windowEnd ?? deliveryData.operating.deliveryEnd ?? '11:00').slice(0, 5)
  const deliveryWindow = `[${deliveryDate}T${slotStart}:00+05:30,${deliveryDate}T${slotEnd}:00+05:30]`
  const reference = `TM-${new Date().toISOString().slice(2, 10).replaceAll('-', '')}-${Math.random()
    .toString(36)
    .slice(2, 7)
    .toUpperCase()}`

  const quote = {
    reference,
    customer_id: auth.user.id,
    address_id: addressId || null,
    address_version: addressVersion,
    service_area_id: area.id,
    delivery_date: deliveryDate,
    delivery_window: deliveryWindow,
    delivery_latitude: body.latitude,
    delivery_longitude: body.longitude,
    delivery_pincode: area.pin,
    delivery_address_snapshot: {
      ...addressFields,
      area: locality?.name ?? area.name,
      pin: area.pin,
      city: area.city,
      state: area.state,
      customerName: body.customerName,
      phone: body.phone,
      paymentMethod,
    },

    status: 'confirmed',
    payment_status: 'pending',
    subtotal_paise: subtotalPaise,
    discount_paise: discountPaise,
    delivery_fee_paise: deliveryFeePaise,
    total_paise: totalPaise,
    idempotency_key: idempotencyKey,
  }
  const zoneLimit =
    deliveryData.capacityOverrides.find((o) => o.zoneId === area.id && o.date === deliveryDate)?.limit ??
    area.dailyCapacity
  const { data: receipt, error: checkoutError } = await auth.admin.rpc('checkout_cod', {
    customer: auth.user.id,
    expected_revision: revision,
    quote,
    lines: orderItemsPayload,
    new_address: newAddress ?? null,
    coupon: appliedCouponId,
    zone_limit: zoneLimit,
    day_limit: deliveryData.operating.dailyCapacity,
    full_name_input: customerName,
    mobile_input: mobile,
    minimum_input: area.minimumOrderPaise,
    free_input: area.freeDeliveryAbovePaise ?? null,
  })
  if (checkoutError || !receipt?.id) {
    console.error('Checkout failed', checkoutError?.code)
    return NextResponse.json(
      { error: 'Could not confirm checkout. Check My Orders and refresh availability.' },
      { status: 409 },
    )
  }
  const orderRow = receipt
  if (!receipt.replayed) {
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
  }
  const { data: hydrated } = await auth.admin
    .from('orders')
    .select(orderDetailsSelect)
    .eq('id', orderRow.id)
    .single()

  if (!hydrated) return NextResponse.json({ error: 'Check My Orders for confirmation.' }, { status: 503 })
  return NextResponse.json({ order: mapOrderRow(hydrated as Record<string, unknown>) }, { status: 201 })
}

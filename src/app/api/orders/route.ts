import { getAvailableDatesForArea } from '@/lib/delivery-dates'
import { portionPaise } from '@/lib/portion'
import { mapOrderRow, orderDetailsSelect } from '../../../lib/order-details'
import { isPointInGeoJsonPolygon, isValidCoordinates } from '../../../lib/map-config'
import { isPostalPin, supportedPins } from '@/lib/address-resolution'
import { resolveApprovedLocality } from '@/lib/approved-locality'
import { NextResponse } from 'next/server'
import { businessDate, normalizeIndianMobile } from '../../../business'
import { defaultPaymentSettings } from '../../../lib/platform-defaults'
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
    locality?: string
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

  // Saved addresses belong to the authenticated customer. Use their stored
  // coordinates and locality for all subsequent pricing and eligibility checks.
  const addressId = String(body.addressId ?? '').trim()
  let existingAddr: Record<string, unknown> | null = null
  if (addressId) {
    const { data, error } = await auth.admin.from('customer_addresses').select('*')
      .eq('id', addressId).eq('customer_id', auth.user.id).is('deleted_at', null).maybeSingle()
    if (error || !data) return NextResponse.json({ error: 'Select a valid saved address.' }, { status: 400 })
    existingAddr = data
    body = { ...body, serviceAreaId: String(data.service_area_id ?? ''), pin: String(data.pin ?? ''),
      latitude: data.latitude == null ? undefined : Number(data.latitude),
      longitude: data.longitude == null ? undefined : Number(data.longitude),
      localityId: String(data.confirmed_locality_key ?? data.locality_id ?? '') || undefined,
      localityName: String(data.locality ?? ''),
    }
  }

  const area = deliveryData.zones.find((z) => z.id === body.serviceAreaId && z.active && !z.archived)
  if (!area) {
    return NextResponse.json({ error: 'Selected delivery area is unavailable.' }, { status: 400 })
  }
  const postalPin = String(body.pin ?? '').trim() || (supportedPins(area).length === 1 ? area.pin : '')
  if (!isPostalPin(postalPin)) {
    return NextResponse.json({ error: 'Confirm a six-digit postal PIN code.' }, { status: 400 })
  }
  if (!supportedPins(area).includes(postalPin)) {
    return NextResponse.json({ error: 'This PIN is not approved for the selected delivery area.' }, { status: 400 })
  }
  let postalLocality = String(body.localityName || body.address?.locality || area.name).trim().slice(0, 140) || area.name

  if (
    typeof body.longitude !== 'number' ||
    !isValidCoordinates(body.latitude, body.longitude) ||
    !area.boundaryGeometry ||
    !isPointInGeoJsonPolygon(body.latitude, body.longitude, area.boundaryGeometry)
  ) {
    return NextResponse.json(
      { error: 'Confirm a doorstep within the selected delivery area.' },
      { status: 400 },
    )
  }
  if ((body.localityId != null && typeof body.localityId !== 'string') ||
      (body.localityName != null && typeof body.localityName !== 'string'))
      return NextResponse.json({ eligible:false, code:'INVALID_LOCALITY', error:'Invalid locality selection.' }, { status:400 })
  const locality = resolveApprovedLocality(deliveryData.localities, area.id, body.localityId, body.localityName, postalPin)
  if ((area.coverage === 'localities' || body.localityId) && !locality) {
    return NextResponse.json({ error: 'Select an approved locality for this PIN code.' }, { status: 400 })
  }

  const deliveryDate = String(body.deliveryDate ?? '').trim()
  const { data: activeOrdersForDates, error: capacityError } = await auth.admin.rpc('upcoming_capacity')

  if (capacityError) return NextResponse.json({ error: 'Delivery dates unavailable.' }, { status: 503 })
  const bookedByDateAndZone = new Map<string, number>()
  const bookedByDateTotal = new Map<string, number>()
  for (const row of activeOrdersForDates ?? []) {
    const key = `${row.delivery_date}:${row.service_area_id}`
    bookedByDateAndZone.set(key, (bookedByDateAndZone.get(key) ?? 0) + row.booked)
    bookedByDateTotal.set(row.delivery_date, (bookedByDateTotal.get(row.delivery_date) ?? 0) + row.booked)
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
    const variant = product.variants.find((v) => v.grams === grams && v.active)
    if (!variant || (variant.availableFrom && variant.availableFrom > deliveryDate)) {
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

    if (!Number.isSafeInteger(perKgEffective) || Math.round(perKgEffective * grams / 1000) <= 0) {
      return NextResponse.json({ error: 'Invalid portion price.' }, { status: 400 })
    }
    const unitPricePaise = portionPaise(perKgEffective, grams, prepOption)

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
  let addressFields = body.address
  if (existingAddr) {
    addressVersion = existingAddr.updated_at
    postalLocality = String(existingAddr.locality || postalLocality)
    addressFields = {
      house: String(existingAddr.house_no || existingAddr.address_line || ''),
      building: String(existingAddr.building || ''),
      street: String(existingAddr.street || ''),
      landmark: String(existingAddr.landmark || ''),
      instructions: String(existingAddr.instructions || ''),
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
      house_no: house,
      building,
      street,
      landmark,
      instructions,
      city: area.city,
      state: area.state,
      locality: postalLocality,
      pin: postalPin,
      service_area_id: area.id,
      is_default: false,
    }
  }

  const slotStart = (area.windowStart ?? deliveryData.operating.deliveryStart ?? '07:00').slice(0, 5)
  const slotEnd = (area.windowEnd ?? deliveryData.operating.deliveryEnd ?? '11:00').slice(0, 5)
  const deliveryWindow = `[${deliveryDate}T${slotStart}:00+05:30,${deliveryDate}T${slotEnd}:00+05:30]`
  const reference = `TM-${businessDate().slice(2).replaceAll('-', '')}-${Math.random()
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
    delivery_pincode: postalPin,
    delivery_address_snapshot: {
      ...addressFields,
      address_line: existingAddr?.address_line || newAddress?.address_line,
      area: area.name,
      locality: postalLocality,
      pin: postalPin,
      city: existingAddr?.city || area.city,
      state: existingAddr?.state || area.state,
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
    .eq('customer_id', auth.user.id)
    .single()

  if (!hydrated) {
    const { data: confirmed } = await auth.admin.from('orders').select('reference')
      .eq('id', orderRow.id).eq('customer_id', auth.user.id).maybeSingle()
    if (confirmed?.reference) return NextResponse.json({ order: { reference: confirmed.reference } }, { status: 201 })
    return NextResponse.json({ error: 'Check My Orders for confirmation.' }, { status: 503 })
  }
  return NextResponse.json({ order: mapOrderRow(hydrated as Record<string, unknown>) }, { status: 201 })
}

type Row = Record<string, unknown>

export function formatOrderWindow(value?: string | null) {
  if (!value) return null
  const bounds = value.match(/\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}(?::?\d{2})?)/g)
  if (bounds?.length !== 2) return null
  const dates = bounds.map(s => new Date(s.replace(' ', 'T').replace(/([+-]\d{2})$/, '$1:00')))
  if (dates.some(d => !Number.isFinite(d.getTime()))) return null
  const format = new Intl.DateTimeFormat('en-IN', { timeZone: 'Asia/Kolkata', hour: 'numeric', minute: '2-digit', hour12: true })
  return dates.map(d => format.format(d)).join(' – ') + ' IST'
}

function object(value: unknown): Row {
  return value && typeof value === 'object' && !Array.isArray(value) ? value as Row : {}
}

function related(value: unknown): Row {
  return object(Array.isArray(value) ? value[0] : value)
}

function text(value: unknown): string | undefined {
  return typeof value === 'string' && value.trim() ? value : undefined
}

function rows(value: unknown): Row[] {
  return Array.isArray(value) ? value.filter(v => v && typeof v === 'object' && !Array.isArray(v)) : []
}

// Prices, quantities and totals always come from the order, including for legacy rows.
export function mapOrderRow(row: Row) {
  const snapshot = object(row.delivery_address_snapshot)
  const address = related(row.customer_addresses)
  const addressSource = Object.keys(snapshot).length ? snapshot : address
  const addressLine = text(addressSource.address_line) ??
    [addressSource.house, addressSource.house_no, addressSource.building, addressSource.street].filter(v => text(v)).join(', ')
  return {
    id: row.id,
    reference: row.reference,
    status: text(row.status) ?? 'unknown',
    paymentStatus: text(row.payment_status) ?? 'unknown',
    deliveryDate: text(row.delivery_date) ?? null,
    deliveryWindow: row.delivery_window ?? null,
    subtotalPaise: row.subtotal_paise,
    discountPaise: row.discount_paise ?? 0,
    deliveryFeePaise: row.delivery_fee_paise,
    totalPaise: row.total_paise,
    createdAt: text(row.created_at),
    updatedAt: text(row.updated_at),
    cancelledAt: text(row.cancelled_at),
    cancellationReason: text(row.cancellation_reason),
    refundStatus: text(row.refund_status),
    refundAmountPaise: row.refund_amount_paise ?? null,
    deliveryStatus: text(row.delivery_status),
    customer: related(row.profiles),
    address: {
      address_line: addressLine || undefined,
      locality: text(addressSource.locality) ?? text(addressSource.area),
      pin: text(addressSource.pin) ?? text(addressSource.pincode) ?? text(row.delivery_pincode),
      landmark: text(addressSource.landmark),
    },
    serviceArea: related(row.service_areas),
    payments: rows(row.payments),
    history: rows(row.order_status_history),
    items: rows(row.order_items).map(item => {
      const preparation = object(item.preparation)
      const snapshot = object(item.product_snapshot ?? preparation.product_snapshot)
      const linked = related(item.products)
      // Legacy orders may only have a product FK. Use it for display identity when
      // no snapshot exists; never use catalog prices for an order.
      const source = Object.keys(snapshot).length ? snapshot : linked
      const rawName = source.name
      const name = text(snapshot.name) ?? text(object(snapshot.name).en) ?? text(snapshot.nameEn) ??
        text(item.product_name) ?? text(rawName) ?? text(object(rawName).en) ?? text(source.nameEn)
      return {
        id: item.id,
        productId: item.product_id,
        variantId: item.variant_id,
        preparation: { code: text(preparation.code), label: text(preparation.label) },
        grossGrams: item.gross_grams,
        unitPricePaise: item.unit_price_paise,
        quantity: item.quantity,
        product: {
          id: text(source.id) ?? text(item.product_id),
          slug: text(source.slug),
          name: { en: name ?? 'Fresh Fish' },
          image_path: text(snapshot.image_path) ?? text(snapshot.imagePath) ?? text(item.image_url) ??
            text(source.image_path) ?? text(source.imagePath) ?? null,
        },
      }
    }),
  }
}

export const orderDetailsSelect =
  '*, customer_addresses(*), service_areas(id,name,pin), profiles(id,full_name,mobile_e164), payments(*), order_status_history(*), order_items(*, products(id,slug,name,image_path))'

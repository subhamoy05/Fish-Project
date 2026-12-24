import assert from 'node:assert/strict'
import test from 'node:test'
import { formatOrderWindow, mapOrderRow } from '../src/lib/order-details.ts'
import { getCancellationDeadlineInfo } from '../src/lib/cancellation.ts'

test('formats stored PostgreSQL delivery ranges in IST without inventing a slot', () => {
  const window = formatOrderWindow('["2026-12-26 01:30:00+00","2026-12-26 05:30:00+00")')
  assert.match(window, /7:00\s*am.*11:00\s*am.*IST/i)
  assert.equal(formatOrderWindow(null), null)
  assert.equal(formatOrderWindow('invalid'), null)
})

test('all database statuses survive mapping with missing optional relations', () => {
  for (const status of ['pending_payment', 'confirmed', 'procurement_pending', 'procured',
    'preparing', 'packed', 'assigned', 'out_for_delivery', 'delivered', 'delivery_failed', 'cancelled']) {
    const order = mapOrderRow({
      reference: 'TM-OLD', status, payment_status: null, delivery_date: null,
      created_at: null, customer_addresses: null, order_items: null,
      payments: null, order_status_history: null, total_paise: 12345,
    })
    assert.equal(order.status, status)
    assert.equal(order.paymentStatus, 'unknown')
    assert.equal(order.totalPaise, 12345)
    assert.equal(order.deliveryDate, null)
    assert.deepEqual(order.items, [])
    assert.deepEqual(order.payments, [])
    assert.deepEqual(order.history, [])
  }
})

test('snapshots and recorded financial values take precedence over the catalog', () => {
  const order = mapOrderRow({
    status: 'cancelled', cancellation_reason: 'Changed my mind', refund_status: 'pending',
    delivery_address_snapshot: { house: '12', street: 'Lake Road', area: 'Kolkata', pin: '700001' },
    customer_addresses: { address_line: 'New address' },
    subtotal_paise: 20000, discount_paise: 500, delivery_fee_paise: 1000, total_paise: 20500,
    payments: [{ provider: 'online', amount_paise: 20500 }],
    order_items: [{
      id: 'item', quantity: 2, unit_price_paise: 10000, gross_grams: 500,
      preparation: { label: 'Curry Cut', product_snapshot: {
        name: { en: 'Rohu' }, slug: 'rohu', image_path: '/old.webp',
      } },
      products: { name: { en: 'Changed name' }, image_path: '/new.webp', price: 99999 },
    }],
  })
  assert.equal(order.items[0].product.name.en, 'Rohu')
  assert.equal(order.items[0].product.image_path, '/old.webp')
  assert.equal(order.items[0].unitPricePaise, 10000)
  assert.equal(order.items[0].quantity, 2)
  assert.equal(order.totalPaise, 20500)
  assert.equal(order.payments[0].amount_paise, 20500)
  assert.equal(order.address.address_line, '12, Lake Road')
  assert.equal(order.cancellationReason, 'Changed my mind')
})

test('legacy items remain viewable after a product disappears', () => {
  const order = mapOrderRow({
    status: null, delivery_address_snapshot: {},
    customer_addresses: [{ address_line: 'Old address', locality: 'Area', pin: '700001' }],
    order_items: [{ id: 'old', product_id: null, products: null, preparation: null,
      quantity: 3, unit_price_paise: 12500 }],
  })
  assert.equal(order.status, 'unknown')
  assert.equal(order.items[0].product.name.en, 'Fresh Fish')
  assert.equal(order.items[0].unitPricePaise, 12500)
  assert.equal(order.address.address_line, 'Old address')
})

test('invalid cancellation dates and cutoff times do not crash rendering', () => {
  assert.doesNotThrow(() => getCancellationDeadlineInfo({ deliveryDate: '2026-99-99', cutoffTime: '99:99' }))
  assert.equal(getCancellationDeadlineInfo({ deliveryDate: '2026-99-99' }).allowed, false)
})

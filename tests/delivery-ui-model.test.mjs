import test from 'node:test'
import assert from 'node:assert/strict'
import { activeOrder, dayKey, eventLabel, money, statusGroup, translateDelivery } from '../src/components/delivery/delivery-model.ts'

test('delivery display uses Kolkata dates and Indian rupee formatting', () => {
  assert.equal(dayKey(new Date('2026-12-24T19:00:00Z')), '2026-12-25')
  assert.equal(dayKey(new Date('invalid')), '')
  assert.equal(money(12450000), '₹1,24,500')
})

test('delivery filters distinguish active, completed and failed stops', () => {
  const row = (status, stage) => ({ status, stage })
  assert.equal(activeOrder(row('assigned', 'assigned')), true)
  assert.equal(statusGroup(row('assigned', 'accepted')), 'Assigned')
  assert.equal(statusGroup(row('out_for_delivery', 'moving')), 'In progress')
  assert.equal(statusGroup(row('delivered', 'delivered')), 'Delivered')
  assert.equal(statusGroup(row('delivery_failed', 'failed')), 'Failed')
  assert.equal(statusGroup(row('cancelled', 'cancelled')), 'Cancelled')
})

test('delivery labels localize interface text while preserving unknown values', () => {
  assert.equal(translateDelivery('bn', 'Home'), 'হোম')
  assert.equal(translateDelivery('en', 'Home'), 'Home')
  assert.equal(translateDelivery('bn', 'Customer name'), 'Customer name')
  assert.equal(eventLabel('delivery.confirm'), 'Cash confirmed')
})

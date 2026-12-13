import assert from 'node:assert/strict'
import test from 'node:test'
import { catalog, delivery, deliveryFee, lineTotal, nextSlot, sampleOrders, windowLabel } from '../src/store.ts'

const settings = { open: true, cutoff: '22:00', fee: 49 }
const before = new Date('2026-12-31T16:29:59Z')
const cutoff = new Date('2026-12-31T16:30:00Z')

test('IST cutoff and year boundary preserve the original delivery rule', () => {
  assert.deepEqual(delivery(before, settings.cutoff), { today: '2026-12-31', date: '2027-01-01', remaining: 1 })
  assert.deepEqual(delivery(cutoff, settings.cutoff), { today: '2026-12-31', date: '2027-01-02', remaining: 86400 })
  assert.equal(delivery(new Date('2026-12-31T18:30:00Z'), settings.cutoff).date, '2027-01-02')
  assert.equal(nextSlot(before, settings, []).date, '2027-01-01')
})

test('holidays and booked capacity advance delivery without changing the cutoff', () => {
  const order = { ...sampleOrders()[0], date: '2027-01-02' }
  const configured = { ...settings, holidays: ['2027-01-01'], capacity: 1 }
  assert.equal(nextSlot(before, configured, [order]).date, '2027-01-03')
  assert.equal(nextSlot(before, configured, [order]).remaining, 1)
  assert.equal(nextSlot(before, configured, [{ ...order, status: 'Cancelled' }]).date, '2027-01-02')
})

test('old records keep the default window, fees, and quantity pricing', () => {
  assert.equal(windowLabel(settings), '6 AM – 10 AM IST')
  assert.equal(windowLabel({ ...settings, start: '07:15', end: '11:30' }), '7:15 AM – 11:30 AM IST')
  assert.equal(lineTotal({ product: catalog[2], grams: 250, qty: 3 }), 975)
  assert.equal(deliveryFee(998.99, 49), 49)
  assert.equal(deliveryFee(999, 49), 0)
  assert.equal(deliveryFee(999, 49, 1200), 49)
})

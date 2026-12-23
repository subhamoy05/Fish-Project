import assert from 'node:assert/strict'
import test from 'node:test'
import {
  CANCELLATION_REASONS,
  getCancellationDeadlineInfo,
  getCustomerCancellationEligibility,
  validateCancellationInput,
} from '../src/lib/cancellation.ts'

test('scheduled delivery midnight IST is exclusive across device timezones', () => {
  const before = new Date('2026-12-23T23:59:59+05:30')
  const at = new Date('2026-12-23T18:30:00Z')
  const after = new Date('2026-12-24T00:00:01+05:30')

  const resBefore = getCancellationDeadlineInfo({
    deliveryDate: '2026-12-24',
    cutoffEnabled: true,
    cutoffTime: '21:00',
    now: before,
  })
  assert.equal(resBefore.allowed, true)

  const resAfter = getCancellationDeadlineInfo({
    deliveryDate: '2026-12-24',
    cutoffEnabled: true,
    cutoffTime: '21:00',
    now: after,
  })
  assert.equal(resAfter.allowed, false)
  assert.equal(getCancellationDeadlineInfo({ deliveryDate: '2026-12-24', now: at }).allowed, false)
  assert.equal(getCancellationDeadlineInfo({ deliveryDate: '2026-12-24', now: new Date('2026-12-23T13:29:59-05:00') }).allowed, true)
  assert.match(resAfter.reason ?? '', /deadline/i)
})

test('Customer cancellation eligibility allows pending/confirmed and blocks preparing/delivered', () => {
  const now = new Date('2026-12-19T10:00:00+05:30')
  assert.equal(
    getCustomerCancellationEligibility({ status: 'confirmed', deliveryDate: '2026-12-20', now }).eligible,
    true
  )
  assert.equal(
    getCustomerCancellationEligibility({ status: 'pending_payment', deliveryDate: '2026-12-20', now }).eligible,
    true
  )
  const preparing = getCustomerCancellationEligibility({ status: 'preparing', deliveryDate: '2026-12-20', now })
  assert.equal(preparing.eligible, false)
  assert.match(preparing.reason ?? '', /prepared|eligible|cancellation/i)
})

test('validateCancellationInput requires comment when Other is selected', () => {
  assert.equal(validateCancellationInput({ reason: CANCELLATION_REASONS[0] }).ok, true)
  assert.equal(validateCancellationInput({ reason: 'Other', note: '' }).ok, false)
  assert.equal(validateCancellationInput({ reason: 'Other', note: 'Ordered wrong cut' }).ok, true)
})

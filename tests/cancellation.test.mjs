import assert from 'node:assert/strict'
import test from 'node:test'
import {
  CANCELLATION_REASONS,
  getCancellationDeadlineInfo,
  getCustomerCancellationEligibility,
  validateCancellationInput,
} from '../src/lib/cancellation.ts'

test('Asia/Kolkata cancellation deadline allows before 21:00 IST prior day and blocks after', () => {
  const before = new Date('2026-12-19T15:00:00+05:30')
  const after = new Date('2026-12-19T21:05:00+05:30')

  const resBefore = getCancellationDeadlineInfo({
    deliveryDate: '2026-12-20',
    cutoffEnabled: true,
    cutoffTime: '21:00',
    now: before,
  })
  assert.equal(resBefore.allowed, true)

  const resAfter = getCancellationDeadlineInfo({
    deliveryDate: '2026-12-20',
    cutoffEnabled: true,
    cutoffTime: '21:00',
    now: after,
  })
  assert.equal(resAfter.allowed, false)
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
  assert.match(preparing.reason ?? '', /preparation|cutting|packaging|delivery/i)
})

test('validateCancellationInput requires comment when Other is selected', () => {
  assert.equal(validateCancellationInput({ reason: CANCELLATION_REASONS[0] }).ok, true)
  assert.equal(validateCancellationInput({ reason: 'Other', note: '' }).ok, false)
  assert.equal(validateCancellationInput({ reason: 'Other', note: 'Ordered wrong cut' }).ok, true)
})

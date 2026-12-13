import test from 'node:test'
import assert from 'node:assert/strict'
import { approvedPins, businessRules, isApprovedPin, normalizeIndianMobile, priceForWeight, validPreparation } from '../src/business.ts'

test('approved launch service area and rules are explicit', () => {
  assert.deepEqual(approvedPins, ['700109', '700058'])
  assert.equal(isApprovedPin(' 700109 '), true)
  assert.equal(isApprovedPin('700110'), false)
  assert.equal(businessRules.dailyCapacity, 30)
  assert.equal(businessRules.minimumOrderPaise, 9900)
})
test('mobile numbers normalize to verified Indian E.164 candidates', () => {
  assert.equal(normalizeIndianMobile('09876543210'), '+919876543210')
  assert.equal(normalizeIndianMobile('+91 98765 43210'), '+919876543210')
  assert.equal(normalizeIndianMobile('12345'), null)
})
test('preparation and integer paise rules reject invalid combinations', () => {
  assert.equal(validPreparation('whole', 'included'), true)
  assert.equal(validPreparation('whole', 'removed'), false)
  assert.equal(validPreparation('curry_cut', 'removed', true), true)
  assert.equal(validPreparation('cleaned_whole', 'included', true), false)
  assert.equal(priceForWeight(32000, 250), 8000)
})

import test from 'node:test'
import assert from 'node:assert/strict'
import {
  formatIndianPhone10,
  normalizeIndianPhoneOrNull,
  sanitizeRedirectPath,
} from '../src/lib/auth-utils.ts'

test('sanitizeRedirectPath blocks open redirects and preserves safe local paths', () => {
  assert.equal(sanitizeRedirectPath('/checkout'), '/checkout')
  assert.equal(sanitizeRedirectPath('/account?tab=orders'), '/account?tab=orders')
  assert.equal(sanitizeRedirectPath('https://evil.example/phish'), '/')
  assert.equal(sanitizeRedirectPath('//evil.example/phish'), '/')
  assert.equal(sanitizeRedirectPath('/\\evil.example'), '/')
  assert.equal(sanitizeRedirectPath('', '/account'), '/account')
})

test('formatIndianPhone10 and normalizeIndianPhoneOrNull normalize +91 Indian numbers', () => {
  assert.equal(formatIndianPhone10('+91 98765 43210'), '9876543210')
  assert.equal(formatIndianPhone10('09876543210'), '9876543210')
  assert.equal(normalizeIndianPhoneOrNull('9876543210'), '+919876543210')
  assert.equal(normalizeIndianPhoneOrNull('+919876543210'), '+919876543210')
  assert.equal(normalizeIndianPhoneOrNull('1234567890'), null)
})

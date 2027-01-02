import test from 'node:test'
import assert from 'node:assert/strict'
import { businessClock, businessDate } from '../src/business.ts'

test('Kolkata calendar and scheduling agree across UTC boundaries', () => {
  for (const [utc, local] of [
    ['2026-12-31T18:29:59', '2026-12-31T23:59:59'],
    ['2026-12-31T18:30:00', '2027-01-01T00:00:00'],
    ['2026-12-31T23:30:00', '2027-01-01T05:00:00'],
    ['2027-01-01T18:29:00', '2027-01-01T23:59:00'],
    ['2027-01-01T18:31:00', '2027-01-02T00:01:00'],
  ]) {
    const now = new Date(utc + 'Z')
    assert.equal(businessDate(now), local.slice(0, 10))
    assert.equal(businessClock(now).toISOString(), local + '.000Z')
  }
})

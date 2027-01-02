import test from 'node:test'
import assert from 'node:assert/strict'
import { loadStorefrontCapacity } from '../src/lib/storefront-capacity.ts'

test('uses the capacity RPC when available', async () => {
  const rows = [{ delivery_date: '2027-01-02', service_area_id: 'zone', booked: 3 }]
  const db = { rpc: async () => ({ data: rows, error: null }) }
  assert.deepEqual(await loadStorefrontCapacity(db, '2027-01-01'), rows)
})

test('legacy display counts paginate and use the upcoming business dates', async () => {
  const calls = []
  const db = {
    rpc: async () => ({ error: { code: 'PGRST202', message: 'upcoming_capacity missing' } }),
    from(table) {
      assert.equal(table, 'orders')
      const query = {
        select() { return this },
        gte(column, value) { calls.push([column, value]); return this },
        lte(column, value) { calls.push([column, value]); return this },
        neq(column, value) { calls.push([column, value]); return this },
        order() { return this },
        async range(start, end) {
          assert.equal(end, start + 999)
          return { data: Array.from({ length: start === 0 ? 1000 : 1 }, () => ({
            delivery_date: '2027-01-02', service_area_id: 'zone',
          })), error: null }
        },
      }
      return query
    },
  }
  assert.deepEqual(await loadStorefrontCapacity(db, '2027-01-01'), [
    { delivery_date: '2027-01-02', service_area_id: 'zone', booked: 1001 },
  ])
  assert.deepEqual(calls.slice(0, 3), [
    ['delivery_date', '2027-01-02'], ['delivery_date', '2027-02-01'], ['status', 'cancelled'],
  ])
})

test('does not hide permission or internal RPC errors', async () => {
  const error = { code: '42501', message: 'permission denied for upcoming_capacity' }
  await assert.rejects(loadStorefrontCapacity({ rpc: async () => ({ error }) }, '2027-01-01'), e => e === error)
})

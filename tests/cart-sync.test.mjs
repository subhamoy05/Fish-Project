import test from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'node:net'
import { prepareMerge, retryMerge } from '../src/lib/cart-sync.ts'

test('persisted pending merge survives reload and confirmed units are excluded', () => {
  const item = { productId: crypto.randomUUID(), grams: 500, preparationLabel: 'Curry Cut', quantity: 2 }
  const job = prepareMerge(null, [item])
  assert.deepEqual(prepareMerge(JSON.parse(JSON.stringify(job)), []), job)
  const confirmed = { ...job, confirmed: true }
  assert.equal(prepareMerge(confirmed, [item]), null)
  const extra = prepareMerge(confirmed, [{ ...item, quantity: 3 }])
  assert.equal(extra.items[0].quantity, 1)
  assert.notEqual(extra.requestId, job.requestId)
})

test('connection loss exhausts four attempts with increasing delays', async t => {
  const server = createServer(socket => socket.destroy())
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
  t.after(() => server.close())
  const times = []
  await assert.rejects(retryMerge(() => {
    times.push(Date.now())
    return fetch('http://127.0.0.1:' + server.address().port, { method: 'POST' })
  }, crypto.randomUUID(), new AbortController().signal), /Cart sync failed/)
  assert.equal(times.length, 4)
  for (let i = 1; i < 4; i++) assert.ok(times[i] - times[i-1] >= 500 * 2 ** (i-1) - 10)
})

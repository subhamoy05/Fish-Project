import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { randomBytes } from 'node:crypto'
import ts from 'typescript'

test('refund destinations validate, encrypt and mask without exposing banking details', async () => {
  const source = readFileSync('src/lib/refund-destination.ts', 'utf8').replace("import 'server-only'", '')
  const js = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText
  const { protectRefundDestination, revealRefundDestination } = await import('data:text/javascript;base64,' + Buffer.from(js).toString('base64'))
  const previous = process.env.REFUND_DESTINATION_KEY
  try {
    process.env.REFUND_DESTINATION_KEY = randomBytes(32).toString('base64')
    const bank = protectRefundDestination('bank', { holder: 'Test User', account: '123456789012', confirm: '123456789012', ifsc: 'TEST0123456' })
    assert.equal(bank.mask, 'Bank ••••9012')
    assert.ok(!bank.ciphertext.includes('123456789012'))
    assert.equal(revealRefundDestination(bank.ciphertext).account, '123456789012')
    const upi = protectRefundDestination('upi', { upi: 'test@bank', confirm: 'test@bank' })
    assert.equal(revealRefundDestination(upi.ciphertext).upi, 'test@bank')
    assert.throws(() => protectRefundDestination('upi', { upi: 'test@bank', confirm: 'other@bank' }))
    assert.throws(() => protectRefundDestination('bank', { account: '123', confirm: '123' }))
    process.env.REFUND_DESTINATION_KEY = ''
    assert.throws(() => protectRefundDestination('upi', { upi: 'test@bank', confirm: 'test@bank' }))
  } finally {
    if (previous === undefined) delete process.env.REFUND_DESTINATION_KEY
    else process.env.REFUND_DESTINATION_KEY = previous
  }
})

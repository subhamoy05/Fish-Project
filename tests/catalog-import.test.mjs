import { variantBatch } from '../src/lib/variant-batch.ts'
import test from 'node:test'
import assert from 'node:assert/strict'
import { importReport, paise, parseProducts, validateProducts } from '../src/lib/catalog-import.ts'

test('positive integer paise without floating point rounding', () => {
  for (const value of [undefined, null, '', false, NaN, Infinity, '-3', '1e3', 0, '0.00', '1.001', '21474836.48'])
    assert.equal(paise(value), null)
  assert.equal(paise('1.15'), 115)
  assert.equal(paise(0, true), 0)
})

const header = 'SKU,English Name,Selling INR/kg\n'
const read = (csv) => validateProducts(parseProducts(csv))
test('quoted CSV, validation, malformed headers and records', () => {
  const { batch } = read(header + 'ABC,"Fish, ""Fresh""",123.45')
  assert.equal(batch[0].name.en, 'Fish, "Fresh"')
  assert.equal(batch[0].sell, 12345)
  assert.throws(() => read('SKU,English Name\nabc,fish'))
  assert.throws(() => read(header + 'abc,"bad,12'))
  assert.throws(() => read(header + 'abc,fish'))
  for (const v of ['', '0', '-1', 'NaN', 'Infinity', 'invalid'])
    assert.match(read(header + 'abc,fish,' + v).errors[0], /Row 2/)
  assert.match(read(header + 'abc,fish,12\nABC,other,13').errors[0], /Row 3/)
})
test('large bounded import', () => {
  const csv = header + Array.from({ length: 10000 }, (_, i) => i + ',Fish ' + i + ',1.15').join('\n')
  assert.equal(read(csv).batch.length, 10000)
  assert.throws(() => read(csv + '\nextra,extra,1'))
})

test('reject invalid quantities and duplicate variants before writing', () => {
  const variant = { grams: 1000, availableQuantityGrams: 0 }
  assert.equal(variantBatch([variant])[0].stock, 0)
  assert.equal(variantBatch([variant, variant]), null)
  for (const availableQuantityGrams of [null, undefined, '', -1, 0.5, NaN, Infinity])
    assert.equal(variantBatch([variant, { grams: 500, availableQuantityGrams }]), null)
})

test('CSV counts distinguish validation skips from transaction rollback', () => {
  assert.throws(() => read(''))
  const mixed = read(header + 'a,Fish,10\nb,Other,bad\na,Third,10')
  const result = importReport(3, mixed.errors)
  assert.deepEqual(result.errors.map(e => e.row), [3, 4])
  assert.deepEqual([result.status,result.successCount,result.failedCount,result.skippedCount], ['failed',0,2,1])
  assert.equal(importReport(2, ['Rolled back'], 0, true).failedCount, 2)
  assert.equal(importReport(2, []).successCount, 2)
})

test('CSV errors include blank lines in source numbering', () => {
  assert.match(read(header + '\na,Fish,bad').errors[0], /Row 3/)
})

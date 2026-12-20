import test from 'node:test'
import assert from 'node:assert/strict'
import { matchesFish } from '../src/lib/fish-search.ts'

test('Bengali and English names match the same fish without stored aliases', () => {
  const products = ['Catla','Rohu','Hilsa','Prawns','Bhetki'].map(name => ({ name, aliases:[], note:'', category:'Fish' }))
  for (const [index, query] of ['কাতলা','রুই','ইলিশ','চিংড়ি','ভেটকি'].entries()) {
    assert.deepEqual(products.filter(p => matchesFish(p, query)), [products[index]])
  }
  assert.ok(matchesFish(products[0], ' Katla '))
})

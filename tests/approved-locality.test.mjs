import test from 'node:test'
import assert from 'node:assert/strict'
import { resolveApprovedLocality } from '../src/lib/approved-locality.ts'

const localities = [
  { id: 'a', zoneId: 'agarpara', name: 'Nilgunj', aliases: ['Nilgunj playground'], active: true },
  { id: 'b', zoneId: 'agarpara', name: 'Other locality', aliases: [], active: true },
  { id: 'c', zoneId: 'another', name: 'Nilgunj', aliases: [], active: true },
  { id: 'd', zoneId: 'agarpara', name: 'Old locality', aliases: [], active: false },
]

test('legacy saved addresses resolve only an unambiguous approved name or alias in their zone', () => {
  assert.equal(resolveApprovedLocality(localities, 'agarpara', null, '  NILGUNJ   playground ')?.id, 'a')
  assert.equal(resolveApprovedLocality(localities, 'agarpara', null, 'Nilgunj')?.id, 'a')
  assert.equal(resolveApprovedLocality(localities, 'agarpara', null, '700109'), undefined)
  assert.equal(resolveApprovedLocality(localities, 'agarpara', null, 'Old locality'), undefined)
  assert.equal(resolveApprovedLocality(localities, 'agarpara', 'c', 'Nilgunj'), undefined)
  assert.equal(resolveApprovedLocality([...localities, { ...localities[0], id: 'duplicate' }], 'agarpara', null, 'Nilgunj'), undefined)
})

test('explicit selection must be active and belong to the selected zone', () => {
  assert.equal(resolveApprovedLocality(localities, 'agarpara', 'b', 'Nilgunj')?.id, 'b')
  assert.equal(resolveApprovedLocality(localities, 'agarpara', 'd'), undefined)
  assert.equal(resolveApprovedLocality(localities, 'agarpara', null, 'Unknown'), undefined)
})

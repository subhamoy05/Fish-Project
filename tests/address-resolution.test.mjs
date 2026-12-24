import test from 'node:test'
import assert from 'node:assert/strict'
import { decodePlusCode, expandLocalityQuery, postalAddress, supportedPins } from '../src/lib/address-resolution.ts'

test('postal fields remain separate from the delivery zone', () => {
  assert.deepEqual(postalAddress({ road: 'Nilgunj Road', suburb: 'Sodepur', town: 'Kamarhati', postcode: '700110', state: 'West Bengal' }), {
    road: 'Nilgunj Road', locality: 'Sodepur', municipality: 'Kamarhati', pin: '700110', houseNumber: undefined, state: 'West Bengal',
  })
  assert.deepEqual(supportedPins({ pin: '700109', supportedPins: ['700109', '700110', 'bad'] }), ['700109', '700110'])
})

test('locality aliases support Bengali and avoid ambiguous matches', () => {
  const entries = [{ name: 'Agarpara', aliases: ['আগরপাড়া'] }, { name: 'Sodepur', aliases: ['shared'] }, { name: 'Kamarhati', aliases: ['shared'] }]
  assert.equal(expandLocalityQuery('আগরপাড়া', entries), 'Agarpara')
  assert.equal(expandLocalityQuery('shared', entries), 'shared')
})

test('full Plus Codes decode locally and short codes require a reference', () => {
  const full = decodePlusCode('849VCWC8+R9')
  assert.ok(full)
  assert.ok(Math.abs(full.lat - 37.4220625) < 0.000001)
  assert.ok(Math.abs(full.lng + 122.0840625) < 0.000001)
  assert.equal(decodePlusCode('C8+R9'), null)
  const recovered = decodePlusCode('C8+R9', { lat: 37.422, lng: -122.084 })
  assert.ok(Math.abs(recovered.lat - full.lat) < 0.000001)
  assert.ok(Math.abs(recovered.lng - full.lng) < 0.000001)
  assert.equal(decodePlusCode('invalid'), null)
  assert.equal(decodePlusCode('849VCWC8+R'), null)
  assert.equal(decodePlusCode('C8+R9', { lat: 100, lng: 0 }), null)
})

test('Geoapify addresses use longitude first and preserve the selected reverse point', async () => {
  const { geoapifyPlace } = await import('../src/lib/address-resolution.ts')
  assert.equal(geoapifyPlace({ properties: { formatted: 'Agarpara' } }), null)
  assert.equal(geoapifyPlace({ geometry: { coordinates: ['', 22] }, properties: { formatted: 'Invalid' } }), null)
  const place = geoapifyPlace({ geometry: { coordinates: [88.38, 22.68] }, properties: {
    formatted: 'Road, Agarpara', street: 'Road', suburb: 'Agarpara', postcode: '700109', state: 'West Bengal'
  } })
  assert.equal(place.address.pin, '700109')
  assert.equal(place.address.state, 'West Bengal')
  assert.equal(place.lat, 22.68)
  const reverse = geoapifyPlace({ geometry: { coordinates: [2, 1] }, properties: { formatted: 'Road' } }, { lat: 22.68, lng: 88.38 })
  assert.equal(reverse.lat, 22.68)
  assert.equal(reverse.lng, 88.38)
  assert.equal(reverse.approximate, false)
})

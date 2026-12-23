import assert from 'node:assert/strict'
import test from 'node:test'
import { isValidCoordinates, isValidPolygon, isPointInGeoJsonPolygon, startNavigation } from '../src/lib/map-config.ts'

const polygon = {
  type: 'Polygon',
  coordinates: [
    [[1,1],[5,1],[5,5],[1,5],[1,1]],
    [[2,2],[3,2],[3,3],[2,3],[2,2]],
  ],
}

test('rejects missing, non-numeric and out-of-range destinations', () => {
  for (const pair of [[null,0],[0,undefined],[91,0],[0,-181],[NaN,0],[0,Infinity],['0',0]]) {
    assert.equal(isValidCoordinates(...pair),false)
  }
  assert.equal(isValidCoordinates(0,0),true)
})

test('validates the selected destination against a closed polygon, including excluded areas', () => {
  assert.equal(isValidPolygon(polygon),true)
  assert.equal(isPointInGeoJsonPolygon(4,4,polygon),true)
  assert.equal(isPointInGeoJsonPolygon(6,4,polygon),false)
  assert.equal(isPointInGeoJsonPolygon(2.5,2.5,polygon),false)
  assert.equal(isValidPolygon({type:'Polygon',coordinates:[[[1,1],[5,1],[5,5]]]}),false)
})

test('external navigation uses destination only, supports legacy addresses and rejects empty input', t => {
  const calls=[]
  globalThis.window={open:(...args)=>calls.push(args)}
  t.after(()=>{delete globalThis.window})
  startNavigation(22.68,88.38)
  startNavigation(null,null,'12 Example Road')
  assert.throws(()=>startNavigation(null,null))
  const url=new URL(calls[0][0])
  assert.ok(calls[0][0].includes('22.68'))
  assert.ok(calls[0][0].includes('88.38'))
  assert.ok(['geo:', 'https:'].includes(url.protocol))
  assert.equal(new URL(calls[1][0]).searchParams.get('query'),'12 Example Road')
  assert.deepEqual(calls[0].slice(1),['_blank','noopener,noreferrer'])
})

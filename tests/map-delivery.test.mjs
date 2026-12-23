import assert from 'node:assert/strict'
import test from 'node:test'
import { isValidCoordinates, isValidPolygon, isPointInGeoJsonPolygon, nearAreaBoundary, matchingDeliveryZones, startNavigation } from '../src/lib/map-config.ts'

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

test('GeoJSON multipolygons, holes and boundary points use longitude first', () => {
  const multi = { type: 'MultiPolygon', coordinates: [
    [[[88,22],[89,22],[89,23],[88,23],[88,22]], [[88.2,22.2],[88.4,22.2],[88.4,22.4],[88.2,22.4],[88.2,22.2]]],
    [[[90,22],[91,22],[91,23],[90,23],[90,22]]],
  ] }
  assert.equal(isValidPolygon(multi), true)
  assert.equal(isPointInGeoJsonPolygon(22.5,88.5,multi), true)
  assert.equal(isPointInGeoJsonPolygon(22.3,88.3,multi), false)
  assert.equal(isPointInGeoJsonPolygon(22,88.5,multi), true)
  assert.equal(isPointInGeoJsonPolygon(22.5,90.5,multi), true)
  assert.equal(isPointInGeoJsonPolygon(22.5,89.5,multi), false)
  assert.equal(nearAreaBoundary(22,88.5,multi,73), true)
  assert.equal(nearAreaBoundary(22.5,88.5,multi,73), false)
})

test('rejects malformed, self-crossing and overlapping boundaries', () => {
  const square = [[88,22],[89,22],[89,23],[88,23],[88,22]]
  assert.equal(isValidPolygon({type:'Polygon',coordinates:[square.slice(0,-1)]}),false)
  assert.equal(isValidPolygon({type:'Polygon',coordinates:[[[88,22],[89,23],[88,23],[89,22],[88,22]]]}),false)
  assert.equal(isValidPolygon({type:'Polygon',coordinates:[[[88,222],[89,222],[89,223],[88,222]]]}),false)
  const swapped = {type:'Polygon',coordinates:[[[22,88],[23,88],[23,89],[22,88]]]}
  assert.equal(isPointInGeoJsonPolygon(22.5,88.5,swapped),false)
  assert.equal(isValidPolygon({type:'MultiPolygon',coordinates:[[square],[square]]}),false)
})

test('synthetic zones keep their own coordinates and never use a neighboring polygon', () => {
  const zones = ['Agarpara','Sodepur','Kamarhati','Belgharia'].map((name,i) => {
    const x=88+i*.01
    return {name, geometry:{type:'Polygon',coordinates:[[[x,22],[x+.004,22],[x+.004,22.004],[x,22.004],[x,22]]]}}
  })
  for (const [i, zone] of zones.entries()) {
    const x=88+i*.01
    assert.equal(isPointInGeoJsonPolygon(22.002,x+.002,zone.geometry),true)
    assert.equal(isPointInGeoJsonPolygon(22.002,x+.007,zone.geometry),false)
    assert.deepEqual(zones.filter(z=>isPointInGeoJsonPolygon(22.002,x+.002,z.geometry)).map(z=>z.name),[zone.name])
  }
})

test('only active, configured zones match regardless of names, PINs or GPS accuracy', () => {
  const boundaryGeometry = {type:'Polygon',coordinates:[[[88,22],[89,22],[89,23],[88,23],[88,22]]]}
  const zones = [
    {name:'Agarpara',pin:'700109',active:true,boundaryGeometry},
    {name:'Sodepur',pin:'700109',active:false,boundaryGeometry},
    {name:'Kamarhati',active:true,archived:true,boundaryGeometry},
    {name:'Belgharia',active:true,boundaryGeometry:null},
  ]
  assert.deepEqual(matchingDeliveryZones(22.5,88.5,zones).map(z=>z.name),['Agarpara'])
  assert.deepEqual(matchingDeliveryZones(22,88.5,zones).map(z=>z.name),['Agarpara'])
  assert.deepEqual(matchingDeliveryZones(23.1,88.5,zones),[])
  for (const accuracy of [5,73,500]) {
    assert.equal(typeof nearAreaBoundary(22.0005,88.5,boundaryGeometry,accuracy),'boolean')
    assert.equal(matchingDeliveryZones(22.0005,88.5,zones).length,1)
  }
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

test('shared Geoapify credit reservations enforce daily, staff and per-second limits', async (t) => {
  const { PGlite } = await import('@electric-sql/pglite')
  const { readFileSync } = await import('node:fs')
  const db = new PGlite()
  t.after(() => db.close())
  await db.exec(`create role anon; create role authenticated; create role service_role;
    create table public.map_request_slots(provider text primary key, reserved_at timestamptz not null);
    alter table public.map_request_slots enable row level security;`)
  await db.exec(readFileSync('supabase/migrations/20261223174000_geoapify_credits.sql', 'utf8'))
  const reserve = async (units, priority, daily, reserved, rate) =>
    (await db.query('select public.reserve_geoapify_credits($1,$2,$3,$4,$5) ok', [units, priority, daily, reserved, rate])).rows[0].ok
  assert.equal(await reserve(4, false, 2, 1, 100), true)
  assert.equal(await reserve(1, false, 2, 1, 100), false)
  assert.equal(await reserve(4, true, 2, 1, 100), true)
  assert.equal(await reserve(1, true, 2, 1, 100), false)
  assert.equal(await reserve(4, true, 100, 0, 1), false)
  await db.exec('select public.record_geoapify_route_surcharge(2)')
  assert.equal(Number((await db.query("select credit_units from public.map_request_slots where provider like 'geoapify:day:%'")).rows[0].credit_units), 16)
  const access = await db.query("select has_function_privilege('authenticated','public.reserve_geoapify_credits(integer,boolean,integer,integer,integer)','execute') allowed")
  assert.equal(access.rows[0].allowed, false)
})

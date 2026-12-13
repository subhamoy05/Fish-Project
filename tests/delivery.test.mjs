import assert from 'node:assert/strict'
import test from 'node:test'
import { catalog } from '../src/store.ts'
import { charge, defaults, isPin, resolveDestination, schedule, seedDelivery, validateOrder, zoneForPin } from '../src/delivery.ts'

const before = new Date('2026-12-31T16:29:59Z')
const cutoff = new Date('2026-12-31T16:30:00Z')
const base = seedDelivery()
const sodepur = base.zones[0]
const locality = base.localities[0]
const selection = {zoneId:sodepur.id,localityId:locality.id,pin:sodepur.pin,area:'Untrusted display',confirmed:true,validatedAt:before.toISOString()}
const resolved = resolveDestination(base,selection)
const line = {id:'fish',product:catalog[0],grams:1000,qty:1,cut:'Whole Fish'}
const request = {ref:'FC-TEST',customer:'Test Customer',phone:'9876543210',email:'',destination:selection,address:{house:'14',street:'Demo Road',building:'',landmark:'',instructions:'Side entrance'},date:'2027-01-01',payment:'Cash on Delivery',lines:[line],reviewedTotal:340,reviewedFee:20,reviewedWindow:'6 AM – 10 AM IST'}
const validate = (draft = request, config = base, orders = [], products = catalog) => validateOrder(draft,config,defaults,orders,products,before)

test('checks four seeded PINs and rejects unrelated or malformed PINs', () => {
  for (const pin of ['700110','700109','700058','700056']) assert(zoneForPin(base,' '+pin+' '))
  for (const pin of ['700001','110001','70011','70011A','']) assert.equal(zoneForPin(base,pin),undefined)
  for (const pin of ['70011','70 0110','70011A','']) assert.equal(isPin(pin),false)
  assert.equal(isPin(' 700110 '),true)
})

test('revalidates saved locality, overrides it with inactive parent, and supports entire PIN only by explicit choice', () => {
  assert.equal(resolved.area,'Sodepur')
  assert.equal(resolveDestination(base,{...selection,localityId:'unapproved'}),undefined)
  assert.equal(resolveDestination(base,{...selection,pin:'700001'}),undefined)
  const inactiveLocality = {...base,localities:base.localities.map(item=>item.id===locality.id?{...item,active:false}:item)}
  assert.equal(resolveDestination(inactiveLocality,selection),undefined)
  const full = {...inactiveLocality,zones:base.zones.map(zone=>zone.id===sodepur.id?{...zone,coverage:'full'}:zone)}
  assert.equal(resolveDestination(full,{...selection,localityId:undefined}).zone.pin,'700110')
  const inactiveZone = {...full,zones:full.zones.map(zone=>zone.id===sodepur.id?{...zone,active:false}:zone)}
  assert.equal(resolveDestination(inactiveZone,selection),undefined)
})

test('prices each zone, enforces minimum, and honors exact free-delivery threshold', () => {
  assert.deepEqual(charge([line],sodepur),{amount:320,fee:20,total:340,savings:0,minimumRemaining:0})
  assert.equal(charge([line],base.zones[2]).fee,30)
  assert.equal(charge([{...line,grams:500}],sodepur).minimumRemaining,39)
  const threshold = {...line,product:{...line.product,price:499}}
  assert.equal(charge([threshold],sodepur).fee,0)
  assert.equal(charge([threshold],sodepur).savings,20)
})

test('combines cutoff, global and locality closures, weekdays, date overrides and suspension', () => {
  assert.equal(schedule(base,defaults,[],before,resolved).dates[0],'2027-01-01')
  assert.equal(schedule(base,defaults,[],cutoff,resolved).dates[0],'2027-01-02')
  const config = {...base,closures:[{id:'close-fri',start:'2027-01-01',end:'2027-01-01',active:true,reason:'Holiday'},
    {id:'close-sat',zoneId:sodepur.id,localityId:locality.id,start:'2027-01-02',end:'2027-01-02',active:true,reason:'Rain'}],
    capacity:[{zoneId:sodepur.id,date:'2027-01-04',limit:0}],weekdays:[1,2,3,4,5,6]}
  assert.equal(schedule(config,defaults,[],before,resolved).dates[0],'2027-01-05')
  const full = {...base,zones:base.zones.map(zone=>zone.id===sodepur.id?{...zone,coverage:'full'}:zone),
    closures:[{id:'local',zoneId:sodepur.id,localityId:locality.id,start:'2027-01-01',end:'2027-01-01',reason:'Rain',active:true}]}
  assert.equal(schedule(full,defaults,[],before,resolveDestination(full,{...selection,localityId:undefined})).dates[0],'2027-01-02')
  assert.equal(schedule({...config,suspended:true},defaults,[],before,resolved).dates.length,0)
  assert.equal(schedule(base,defaults,[],before,undefined).dates.length,0)
})

test('validates authoritative demo pricing and snapshots; repeated request and cancelled reservations behave consistently', () => {
  const result = validate()
  assert(result.order)
  assert.equal(result.order.destination.address.instructions,'Side entrance')
  assert.equal(result.order.destination.zoneId,'sodepur')
  assert.equal(result.order.total,340)
  assert(validate({...request,reviewedFee:0}).error)
  assert(validate({...request,date:'2026-12-31'}).error)
  assert(validate({...request,lines:[{...line,grams:500}]}).error)
  assert(validate({...request,destination:{...selection,pin:'110001'}}).error)
  assert(validate(request,base,[],catalog.slice(1)).error)
  const capped = {...base,capacity:[{zoneId:sodepur.id,date:request.date,limit:1}]}
  assert.equal(validate(request,capped,[result.order]).order.ref,request.ref)
  assert.match(validate({...request,ref:'FC-SECOND'},capped,[result.order]).error,/no longer available/)
  assert(validate({...request,ref:'FC-SECOND'},capped,[{...result.order,status:'Cancelled'}]).order)
})

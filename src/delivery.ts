import { delivery, subtotal, weights, cuts, windowLabel } from './store.ts'
import type { Line, Order, Product, Settings } from './store.ts'

export type Zone = {
  id: string; name: string; pin: string; city: string; state: string; country: string
  coverage: 'localities' | 'full'; active: boolean; archived?: boolean
  fee: number; minimum: number; freeAt: number | null; limit: number
  cutoff?: string; start?: string; end?: string; notes?: string
}
export type Locality = { id: string; zoneId: string; name: string; aliases: string[]; active: boolean; archived?: boolean; verified?: boolean }
export type Closure = { id: string; zoneId?: string; localityId?: string; start: string; end: string; reason: string; active: boolean }
export type Capacity = { zoneId: string; date: string; limit: number }
export type DeliveryConfig = { zones: Zone[]; localities: Locality[]; closures: Closure[]; capacity: Capacity[]; weekdays: number[]; suspended: boolean }
export type Destination = { zoneId: string; localityId?: string; pin: string; area: string; confirmed: boolean; validatedAt: string }
export type Address = { house: string; building: string; street: string; landmark: string; instructions: string }
export type DeliverySnapshot = { zoneId: string; localityId?: string; zone: string; area: string; pin: string; city: string; state: string; country: string; address: Address; slotStart: string; slotEnd: string }
export const isPin = (pin: string) => /^[0-9]{6}$/.test(pin.trim())
export const clockPattern = /^([01][0-9]|2[0-3]):[0-5][0-9]$/
export const datePattern = /^\d{4}-\d{2}-\d{2}$/
export function validDate(date: string) {
  if (!datePattern.test(date)) return false
  const value = new Date(date + 'T00:00:00Z')
  return Number.isFinite(+value) && value.toISOString().slice(0,10) === date
}
export function shiftDate(date: string, days: number) {
  const result = new Date(date + 'T00:00:00Z')
  result.setUTCDate(result.getUTCDate() + days)
  return result.toISOString().slice(0,10)
}
const rows = [
  ['sodepur','Sodepur','700110',20,499,50,['Sodepur','H.B. Town','Bijoypur','Ramchandrapur','Tirtha Bharati','Sodepur Government Housing Estate']],
  ['agarpara','Agarpara','700109',25,499,30,['Agarpara']],
  ['kamarhati','Kamarhati','700058',30,599,30,['Kamarhati','Elias Road']],
  ['belgharia','Belgharia','700056',30,599,40,['Belgharia','South Belgharia','Rathtala','Rani Park','Texmaco','Mohini Mills']],
] as const
export function seedDelivery(): DeliveryConfig {
  return {
    zones: rows.map(([id,name,pin,fee,freeAt,limit]) => ({ id,name,pin,fee,freeAt,limit,minimum:199,city:'Kolkata',state:'West Bengal',country:'India',coverage:'localities',active:true })),
    localities: rows.flatMap(([zoneId,,,,,,names]) => names.map((name,index) => ({ id: zoneId + '-' + index,zoneId,name,aliases:[],active:true }))),
    closures: [], capacity: [], weekdays: [0,1,2,3,4,5,6], suspended: false,
  }
}
// Legacy demo defaults remain for backwards-compatible fixtures. Production settings
// must be loaded from the business_settings table and set to the approved TazaMachh values.
export const defaults: Settings = { open: true, cutoff: '22:00', fee: 49 }
export const activeZone = (zone: Zone) => zone.active && !zone.archived
export const localitiesFor = (config: DeliveryConfig, zoneId: string) => config.localities.filter(item => item.zoneId === zoneId && item.active && !item.archived)
export const zoneForPin = (config: DeliveryConfig, pin: string) => config.zones.find(zone => activeZone(zone) && zone.pin === pin.trim())

export function resolveDestination(config: DeliveryConfig, destination?: Destination | null) {
  if (!destination?.confirmed) return
  const zone = config.zones.find(item => item.id === destination.zoneId && item.pin === destination.pin && activeZone(item))
  if (!zone) return
  const locality = localitiesFor(config,zone.id).find(item => item.id === destination.localityId)
  if (zone.coverage === 'localities' && !locality) return
  return { zone, locality, area: locality?.name ?? zone.name }
}
export function zoneSettings(settings: Settings, zone?: Zone): Settings {
  return { ...settings, cutoff: zone?.cutoff ?? settings.cutoff, start: zone?.start ?? settings.start, end: zone?.end ?? settings.end }
}

export const consumesCapacity = (order: Order) => !order.sample && order.status !== 'Cancelled' && order.status !== 'Expired'
export function countsForDate(orders: Order[], date: string, zoneId: string) {
  const booked = orders.filter(order => order.date === date && consumesCapacity(order))
  return { total: booked.length, zone: booked.filter(order => order.destination?.zoneId === zoneId).length }
}
export function capacityFor(config: DeliveryConfig, zone: Zone, date: string) {
  return config.capacity.find(entry => entry.zoneId === zone.id && entry.date === date)?.limit ?? (zone.limit || Infinity)
}

export function schedule(config: DeliveryConfig, settings: Settings, orders: Order[], now: Date, destination?: ReturnType<typeof resolveDestination>) {
  const timing = delivery(now, destination?.zone.cutoff ?? settings.cutoff)
  const effective = zoneSettings(settings,destination?.zone)
  const result = { today:timing.today, remaining:timing.remaining, window:windowLabel(effective), dates:[] as string[], reason:'' }
  if (!destination) return { ...result, reason: 'Select an eligible delivery location.' }
  if (!settings.open || config.suspended) return { ...result, reason: 'Delivery is temporarily unavailable.' }
  const { zone, locality } = destination
  for (let offset = 0; offset < 366 && result.dates.length < 7; offset++) {
    const date = shiftDate(timing.date,offset)
    const closure = config.closures.find(item => item.active && item.start <= date && item.end >= date &&
      (!item.zoneId || item.zoneId === zone.id) && (!item.localityId || !locality || item.localityId === locality.id))
    const count = countsForDate(orders,date,zone.id)
    const reason = closure?.reason || (settings.holidays?.includes(date) ? 'Holiday closure' :
      !config.weekdays.includes(new Date(date + 'T00:00:00Z').getUTCDay()) ? 'No deliveries scheduled' :
      count.zone >= capacityFor(config,zone,date) || (settings.capacity && count.total >= settings.capacity) ? 'Delivery slots are full' : '')
    if (reason) { if (offset === 0) result.reason = reason; continue }
    result.dates.push(date)
  }
  if (!result.dates.length) result.reason ||= 'No delivery appointments are currently available.'
  return result
}

export function charge(lines: Line[], zone?: Zone) {
  const amount = Math.round(subtotal(lines)*100)/100
  const qualifies = zone?.freeAt !== null && zone?.freeAt !== undefined && amount >= zone.freeAt
  const fee = amount && zone && !qualifies ? zone.fee : 0
  return { amount, fee, total: Math.round((amount+fee)*100)/100, savings: amount && qualifies ? zone?.fee ?? 0 : 0,
    minimumRemaining: zone ? Math.max(0,Math.round((zone.minimum-amount)*100)/100) : 0 }
}

export type OrderRequest = { ref: string; customer: string; phone: string; email: string; destination: Destination | null; address: Address; date: string; payment: string; lines: Line[]; reviewedTotal: number; reviewedFee: number; reviewedWindow: string }
export function validateOrder(request: OrderRequest, config: DeliveryConfig, settings: Settings, orders: Order[], products: Product[], now: Date): { order: Order } | { error: string } {
  const existing = orders.find(order => order.ref === request.ref)
  if (existing) return { order: existing }
  const destination = resolveDestination(config,request.destination)
  if (!destination) return { error:'Choose an active delivery zone and an approved locality.' }
  if (!request.address.house.trim() || !request.address.street.trim() || !request.customer.trim() || !/^[6-9]\d{9}$/.test(request.phone) ||
      !['Cash on Delivery','UPI (simulated)'].includes(request.payment)) return { error:'Complete your contact details, payment selection and street address.' }
  const scheduleResult = schedule(config,settings,orders,now,destination)
  if (!scheduleResult.dates.includes(request.date)) return { error:'That delivery date is no longer available. Review the available dates and try again.' }
  const items: Line[] = []
  for (const item of request.lines) {
    const product = products.find(entry => entry.id === item.product.id)
    if (!product || !weights.includes(item.grams) || !cuts.includes(item.cut) || !Number.isInteger(item.qty) || item.qty < 1 || item.qty > 99)
      return { error:'A cart item is unavailable or has an invalid selection. Update your cart.' }
    items.push({ ...item, product })
    if (product.price !== item.product.price) return { error:'A fish price changed. Review the updated cart total before ordering.' }
  }
  if (!items.length) return { error:'Add fish to your cart before placing an order.' }
  const pricing = charge(items,destination.zone)
  if (pricing.minimumRemaining) return { error:'Your cart is below the minimum order for this zone.' }
  if (pricing.total !== request.reviewedTotal || pricing.fee !== request.reviewedFee || scheduleResult.window !== request.reviewedWindow) return { error:'Delivery charges or timing changed. Review the updated summary before placing the order.' }
  const { zone,locality,area } = destination
  const effective = zoneSettings(settings,zone)
  const address = request.address
  return { order:{ ref:request.ref,customer:request.customer.trim(),phone:request.phone,email:request.email.trim(),address:[address.house,address.building,address.street].filter(Boolean).join(', '),
    landmark:address.landmark,area,pin:zone.pin,lines:items,total:pricing.total,fee:pricing.fee,date:request.date,window:scheduleResult.window,
    created:now.toISOString(),payment:request.payment,status:'Placed',paymentStatus:request.payment === 'UPI (simulated)' ? 'Simulated' : 'Due at delivery',
    destination:{zoneId:zone.id,localityId:locality?.id,zone:zone.name,area,pin:zone.pin,city:zone.city,state:zone.state,country:zone.country,address,slotStart:effective.start ?? '06:00',slotEnd:effective.end ?? '10:00'} } }
}

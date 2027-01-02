export const approvedPins = ['700109', '700058'] as const
export const businessRules = {
  timezone: 'Asia/Kolkata', cutoff: '23:59', deliveryStart: '07:00', deliveryEnd: '11:00',
  dailyCapacity: 30, minimumOrderPaise: 9900, deliveryFeePaise: 200, firstOrderDiscountPercent: 10,
} as const

export function normalizeIndianMobile(value: string) {
  const compact = value.trim().replace(/[\s()-]/g, '')
  const normalized = compact.startsWith('+91') ? compact : compact.startsWith('91') && compact.length === 12 ? '+' + compact : '+91' + compact.replace(/^0/, '')
  return /^\+91[6-9]\d{9}$/.test(normalized) ? normalized : null
}

export function isApprovedPin(value: string) {
  return (approvedPins as readonly string[]).includes(value.trim())
}

export const preparationCodes = ['whole', 'cleaned_whole', 'curry_cut', 'small_pieces', 'large_pieces'] as const
export type PreparationCode = typeof preparationCodes[number]
export function validPreparation(code: string, head: 'included' | 'removed', boneless = false) {
  if (!(preparationCodes as readonly string[]).includes(code)) return false
  if (boneless && code !== 'curry_cut' && code !== 'small_pieces') return false
  return code === 'whole' ? head === 'included' : true
}

export function priceForWeight(pricePerKgPaise: number, grossGrams: number) {
  if (!Number.isInteger(pricePerKgPaise) || pricePerKgPaise < 0 || !Number.isInteger(grossGrams) || grossGrams <= 0) return null
  return Math.round(pricePerKgPaise * grossGrams / 1000)
}

const calendar = new Intl.DateTimeFormat('sv-SE', {
  timeZone: businessRules.timezone, year: 'numeric', month: '2-digit', day: '2-digit',
})
export function businessDate(now = new Date()) {
  return calendar.format(now)
}

// A calendar value for UTC-field arithmetic only. Never persist as an instant.
export function businessClock(now: Date) {
  const time = new Intl.DateTimeFormat('en-GB', {
    timeZone: businessRules.timezone, timeStyle: 'medium', hourCycle: 'h23',
  }).format(now)
  return new Date(Date.parse(businessDate(now) + 'T' + time + 'Z') + now.getUTCMilliseconds())
}

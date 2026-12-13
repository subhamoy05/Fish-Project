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

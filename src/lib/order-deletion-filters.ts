export type OrderDeletionFilters = Partial<Record<
  'from' | 'to' | 'before' | 'deliveryDate' | 'search' | 'status' | 'paymentStatus' | 'method' | 'customer' | 'partner' | 'zone' | 'order', string
>>
const keys = ['from','to','before','deliveryDate','search','status','paymentStatus','method','customer','partner','zone','order']
const uuid = /^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i
export function validOrderFilters(value: unknown): value is OrderDeletionFilters {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false
  return Object.entries(value).every(([key, v]) => {
    if (!keys.includes(key) || typeof v !== 'string' || !v.trim() || v.length > 100) return false
    if (['customer','partner','zone'].includes(key)) return uuid.test(v)
    if (['from','to','before','deliveryDate'].includes(key)) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) return false
      const date = new Date(v + 'T00:00:00Z')
      return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === v
    }
    if (key === 'method') return ['cod','online','card','upi','wallet'].includes(v)
    return true
  }) && (!(value as OrderDeletionFilters).from || !(value as OrderDeletionFilters).to ||
    (value as OrderDeletionFilters).from! <= (value as OrderDeletionFilters).to!)
}
export function orderSearchTerm(value: string) {
  return value.trim().slice(0, 80).replace(/[^\p{L}\p{N} @+.-]/gu, '')
}
export function combinedOrderFilters(advanced: OrderDeletionFilters, search: string, status: string, date: string) {
  const result = { ...advanced }
  const term = orderSearchTerm(search)
  if (term) result.search = term
  if (status) result.status = status
  if (date) result.deliveryDate = date
  return result
}

export function businessDay(offset = 0) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit',
  }).formatToParts(new Date())
  const part = (name: string) => parts.find(p => p.type === name)!.value
  const date = new Date(Date.UTC(Number(part('year')), Number(part('month')) - 1, Number(part('day')) + offset))
  return date.toISOString().slice(0, 10)
}
export function addBusinessMonths(day: string, months: number) {
  const [year, month, date] = day.split('-').map(Number)
  const first = new Date(Date.UTC(year, month - 1 + months, 1))
  const last = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).getUTCDate()
  first.setUTCDate(Math.min(date, last))
  return first.toISOString().slice(0, 10)
}
export function businessMidnight(day: string) {
  return new Date(day + 'T00:00:00+05:30').toISOString()
}

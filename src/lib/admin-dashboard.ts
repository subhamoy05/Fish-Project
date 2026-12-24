export type DashboardSummary = {
  orders: number
  paidPaise: number
  authorizedPaise: number
  pending: number
  tomorrow: number
  products: number
  customers: number
  serviceAreas: number
  lowStock: number
  pendingRefunds: number
  stockAlerts: { id: string; name: { en?: string }; grams: number }[]
  status: { status: string; count: number }[]
  daily: { day: string; revenue: number }[]
  recent: { id: string; reference: string; status: string; payment_status: string; total_paise: number; delivery_date: string; created_at: string }[]
}

export const datePresets = ['Today', 'Yesterday', 'Last 7 days', 'Last 30 days', 'This month', 'Custom range'] as const
export type DatePreset = typeof datePresets[number]
export function statusTone(status: string) {
  if (['pending_payment','pending','requested'].includes(status)) return 'amber'
  if (status === 'confirmed') return 'blue'
  if (['preparing','packed','procured','procurement_pending','processing','assigned'].includes(status)) return 'indigo'
  if (status === 'out_for_delivery') return 'cyan'
  if (['delivered','paid','completed'].includes(status)) return 'green'
  if (['cancelled','failed','delivery_failed'].includes(status)) return 'red'
  return 'neutral'
}
export function kolkataDate(now = new Date()) {
  return new Date(now.getTime() + 330 * 60000).toISOString().slice(0, 10)
}
function shiftDate(day: string, amount: number) {
  const date = new Date(day + 'T00:00:00Z')
  date.setUTCDate(date.getUTCDate() + amount)
  return date.toISOString().slice(0, 10)
}
export function dashboardRange(preset: DatePreset, from: string, to: string, now = new Date()) {
  const today = kolkataDate(now)
  const start = preset === 'Today' ? today : preset === 'Yesterday' ? shiftDate(today, -1)
    : preset === 'Last 7 days' ? shiftDate(today, -6) : preset === 'Last 30 days' ? shiftDate(today, -29)
    : preset === 'This month' ? today.slice(0, 7) + '-01' : from
  const end = preset === 'Yesterday' ? shiftDate(today, -1) : preset === 'Custom range' ? to : today
  return { start, end }
}
export function validDashboardRange(start: string, end: string) {
  const valid = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s)) && new Date(s).toISOString().slice(0, 10) === s
  return valid(start) && valid(end) && start <= end && Date.parse(end) - Date.parse(start) <= 366 * 86400000
}

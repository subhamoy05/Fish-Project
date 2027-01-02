import { businessClock } from './business.ts'
import { portionPaise, type Fee } from './lib/portion.ts'
import { useEffect, useRef, useState } from 'react'
import type { DeliverySnapshot } from './delivery'

export const catalog = [
  { id: 'rohu', name: 'Rohu', bn: 'রুই', price: 320, category: 'River Fish', note: 'A mild, tender Bengali staple for everyday curries.' },
  { id: 'katla', name: 'Katla', bn: 'কাতলা', price: 380, category: 'River Fish', note: 'Rich and flaky, with hearty cuts that hold up in a curry.' },
  { id: 'hilsa', name: 'Hilsa', bn: 'ইলিশ', price: 1300, category: 'River Fish', note: 'An aromatic, oily favorite for mustard and steamed preparations.' },
  { id: 'prawns', name: 'Prawns', bn: 'চিংড়ি', price: 560, category: 'Shellfish', note: 'Sweet, firm prawns for quick fries and coconut curries.' },
  { id: 'bhetki', name: 'Bhetki', bn: 'ভেটকি', price: 650, category: 'Sea Fish', note: 'Mild white flesh with a firm, delicate texture.' },
  { id: 'pabda', name: 'Pabda', bn: 'পাবদা', price: 480, category: 'River Fish', note: 'A delicate freshwater catfish for light Bengali gravies.' },
  { id: 'tangra', name: 'Tangra', bn: 'ট্যাংরা', price: 420, category: 'River Fish', note: 'Small, flavorful catfish for a spicy home-style curry.' },
  { id: 'bata', name: 'Bata', bn: 'বাটা', price: 360, category: 'River Fish', note: 'Tender freshwater fish for light Bengali gravies.' },
  { id: 'tilapia', name: 'Tilapia', bn: 'তেলাপিয়া', price: 300, category: 'River Fish', note: 'Mild, versatile fish for everyday cooking.' },
  { id: 'mourala', name: 'Mourala', bn: 'মৌরলা', price: 520, category: 'Small Fish', note: 'Delicate small fish with a rich, savoury flavour.' },
  { id: 'magur', name: 'Magur', bn: 'মাগুর', price: 620, category: 'River Fish', note: 'Firm, nutritious catfish for traditional preparations.' },
  { id: 'koi', name: 'Koi', bn: 'কৈ', price: 580, category: 'River Fish', note: 'A Bengali favourite with a clean, firm texture.' },
]
export type Product = typeof catalog[number] & { fees?: Record<string, Fee> }
export const weights = [250, 500, 1000, 2000]
export const cuts = ['Whole Fish', 'Curry Cut', 'Cleaned Fish', 'Fry Cut']
export type Line = { id: string; product: Product; grams: number; cut: string; qty: number }
export type Settings = { open: boolean; cutoff: string; fee: number; start?: string; end?: string; holidays?: string[]; capacity?: number; freeAt?: number }
export type Order = { ref: string; customer: string; phone: string; address: string; landmark: string; pin: string; lines: Line[]; total: number; fee: number; date: string; created: string; payment: string; status: string; sample?: boolean; email?: string; area?: string; window?: string; destination?: DeliverySnapshot; paymentStatus?: string; cancellationReason?: string; cancelledAt?: string }
export const statuses = ['Placed', 'Preparing', 'Packed', 'Out for delivery', 'Delivered', 'Cancelled']
export const money = (n: number) => new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 2, minimumFractionDigits: 0 }).format(n)
export const weight = (n: number) => n >= 1000 ? n / 1000 + ' kg' : n + ' g'
export const lineTotal = (l: Line) => portionPaise(Math.round(l.product.price * 100), l.grams, l.product.fees?.[l.cut]) * l.qty / 100
export const subtotal = (lines: Line[]) => lines.reduce((sum, line) => sum + lineTotal(line), 0)
export const deliveryFee = (amount: number, fee: number, freeAt = 999) => amount > 0 && amount < freeAt ? fee : 0

// India Standard Time uses a fixed UTC offset with no daylight saving.
export function delivery(now: Date, cutoff: string) {
  const local = businessClock(now)
  const [hour, minute] = cutoff.split(':').map(Number)
  const boundary = new Date(local)
  boundary.setUTCHours(hour, minute, 0, 0)
  const passed = +local >= +boundary
  if (passed) boundary.setUTCDate(boundary.getUTCDate() + 1)
  const arrival = new Date(local)
  arrival.setUTCDate(arrival.getUTCDate() + (passed ? 2 : 1))
  return {
    today: local.toISOString().slice(0, 10),
    date: arrival.toISOString().slice(0, 10),
    remaining: Math.max(0, Math.ceil((+boundary - +local) / 1000)),
  }
}

export const dateLabel = (date?: string | null) => {
  if (!date || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return 'Date unavailable'
  const parsed = new Date(date + 'T00:00:00Z')
  if (!Number.isFinite(parsed.getTime())) return 'Date unavailable'
  return new Intl.DateTimeFormat('en-IN', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' }).format(parsed)
}
export function useStored<T>(key: string, initial: T) {
  const [value, setValue] = useState<T>(initial)
  const skipWrite = useRef(true)
  useEffect(() => {
    skipWrite.current = true
    try {
      const saved = window.localStorage.getItem('freshcatch:' + key)
      if (saved !== null) {
        // eslint-disable-next-line react-hooks/set-state-in-effect -- hydrate browser preferences after the deterministic SSR render.
        setValue(JSON.parse(saved) as T)
      }
    } catch { /* fall back to the deterministic initial value */ }
  }, [key])
  useEffect(() => {
    if (skipWrite.current) {
      skipWrite.current = false
      return
    }
    window.localStorage.setItem('freshcatch:' + key, JSON.stringify(value))
  }, [key, value])
  return [value, setValue] as const
}

export function sampleOrders(): Order[] {
  const now = new Date('2026-01-01T08:00:00+05:30')
  const date = delivery(now, '23:59').today
  const tomorrow = new Date(date + 'T00:00:00Z')
  tomorrow.setUTCDate(tomorrow.getUTCDate() + 1)
  return catalog.slice(0, 2).map((product, index) => ({
    ref: 'FC-SAMPLE-' + (index + 1), customer: ['Ananya Das', 'Arjun Sen'][index], phone: '', address: 'Sample delivery address', landmark: '', pin: '700001',
    lines: [{ id: product.id, product, grams: 1000, cut: 'Curry Cut', qty: 1 }],
    total: product.price + 49, fee: 49, date: tomorrow.toISOString().slice(0, 10), created: now.toISOString(), payment: 'Cash on Delivery', status: 'Placed', sample: true,
  }))
}

export function nextSlot(now: Date, settings: Settings, orders: Order[]) {
  const timing = delivery(now, settings.cutoff)
  const booked = new Map<string, number>()
  for (const order of orders) {
    if (order.status !== 'Cancelled') booked.set(order.date, (booked.get(order.date) ?? 0) + 1)
  }
  const day = new Date(timing.date + 'T00:00:00Z')
  while (settings.holidays?.includes(day.toISOString().slice(0, 10)) ||
    (settings.capacity && (booked.get(day.toISOString().slice(0, 10)) ?? 0) >= settings.capacity)) {
    day.setUTCDate(day.getUTCDate() + 1)
  }
  return { ...timing, date: day.toISOString().slice(0, 10) }
}

export const defaultWindow = '7 AM – 11 AM IST'
export function windowLabel(settings: Settings) {
  const format = (time: string) => {
    const [hour, minute] = time.split(':').map(Number)
    return (hour % 12 || 12) + (minute ? ':' + String(minute).padStart(2,'0') : '') + (hour < 12 ? ' AM' : ' PM')
  }
  return format(settings.start ?? '06:00') + ' – ' + format(settings.end ?? '10:00') + ' IST'
}

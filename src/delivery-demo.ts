import { useEffect, useState } from 'react'
import type { SetStateAction } from 'react'
import { catalog, sampleOrders } from './store'
import type { Order, Settings } from './store'
import { defaults, seedDelivery, validateOrder } from './delivery'
import type { DeliveryConfig, OrderRequest } from './delivery'

const eventName = 'freshcatch:demo-update'
const prefix = 'freshcatch:'
const readRaw = (key: string) => typeof window === 'undefined' ? null : window.localStorage.getItem(prefix + key)
function parse<T>(raw: string | null, fallback: T): T {
  try { return raw === null ? fallback : JSON.parse(raw) as T } catch { return fallback }
}
export const readDemo = <T,>(key: string, fallback: T) => parse(readRaw(key),fallback)
function writeDemo<T>(key: string, value: T) {
  localStorage.setItem(prefix + key,JSON.stringify(value))
  window.dispatchEvent(new Event(eventName))
}
function subscribe(notify: () => void) {
  window.addEventListener('storage',notify)
  window.addEventListener(eventName,notify)
  return () => { window.removeEventListener('storage',notify); window.removeEventListener(eventName,notify) }
}
export function useDemo<T>(key: string, fallback: T) {
  const [value, setValue] = useState<T>(fallback)
  useEffect(() => {
    // Callers pass freshly-created fallback objects, so tracking `fallback`
    // here would recreate the subscription after every render and loop on
    // setState. The fallback is only needed for the initial storage read.
    const sync = () => setValue(readDemo(key, fallback))
    sync()
    return subscribe(sync)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key])
  const modify = (next: SetStateAction<T>) => {
    setValue(current => {
      const updated = typeof next === 'function' ? (next as (value: T) => T)(current) : next
      writeDemo(key, updated)
      return updated
    })
  }
  return [value,modify] as const
}
const lockName = 'freshcatch:delivery-orders'
export async function submitDemoOrder(request: OrderRequest): Promise<{ order: Order } | { error: string }> {
  if (!navigator.locks) return { error:'Demo ordering requires a browser with Web Locks on HTTPS or localhost.' }
  try {
    return await navigator.locks.request(lockName,() => {
      const config = readDemo<DeliveryConfig>('delivery-config',seedDelivery())
      const settings = readDemo<Settings>('settings',defaults)
      const orders = readDemo<Order[]>('orders',sampleOrders())
      const prices = readDemo<Record<string,number>>('prices',{})
      const availability = readDemo<Record<string,boolean>>('availability',{})
      const products = catalog.filter(product => availability[product.id] !== false).map(product => ({...product,price: prices[product.id] ?? product.price}))
      const result = validateOrder(request,config,settings,orders,products,new Date())
      if ('order' in result && !orders.some(order => order.ref === result.order.ref)) writeDemo('orders',[result.order,...orders])
      return result
    })
  } catch {
    return { error:'The demo could not save your order. Your cart is still available to retry.' }
  }
}

export async function updateDemoOrder(ref: string, status: string, reason?: string) {
  const update = () => {
    const orders = readDemo<Order[]>('orders',sampleOrders())
    writeDemo('orders',orders.map(order => order.ref === ref && order.status !== 'Cancelled' ? {
      ...order,status,...(status === 'Cancelled' ? { cancellationReason:reason,cancelledAt:new Date().toISOString() } : {}),
    } : order))
  }
  if (navigator.locks) await navigator.locks.request(lockName,update)
  else update()
}

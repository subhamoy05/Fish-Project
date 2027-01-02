export type GuestItem = { productId: string; grams: number; preparationLabel: string; quantity: number }
type Snapshot = { requestId: string; items: GuestItem[]; confirmed: boolean }

export function prepareMerge(previous: Snapshot | null, current: GuestItem[]): Snapshot | null {
  if (previous && !previous.confirmed) return previous
  // The visible cart remains local after login. Never add the same units twice.
  const items = current.flatMap(item => {
    const old = previous?.items.find(i => i.productId === item.productId &&
      i.grams === item.grams && i.preparationLabel === item.preparationLabel)
    const quantity = item.quantity - (old?.quantity ?? 0)
    return quantity > 0 ? [{ ...item, quantity }] : []
  })
  return items.length ? { requestId: crypto.randomUUID(), items, confirmed: false } : null
}

export async function retryMerge(send: () => Promise<Response>, requestId: string, signal: AbortSignal) {
  for (let attempt = 0; attempt < 4; attempt++) {
    signal.throwIfAborted()
    try {
      const response = await send()
      if (response.ok) {
        const result = await response.json()
        if (result.synced === true && result.requestId === requestId && Array.isArray(result.items)) return
      } else if (response.status < 500 && ![408, 429].includes(response.status)) break
    } catch {
      signal.throwIfAborted()
    }
    if (attempt < 3) await new Promise(resolve => setTimeout(resolve, 500 * 2 ** attempt))
  }
  throw Error('Cart sync failed')
}


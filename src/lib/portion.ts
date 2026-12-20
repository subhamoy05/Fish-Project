export type Fee = { chargeType: string; chargePaise: number }

// The orders API rounds the base and preparation separately for each portion.
export function portionPaise(rate: number, grams: number, fee?: Fee) {
  const extra = fee?.chargeType === 'fixed' ? fee.chargePaise :
    fee?.chargeType === 'per_kg' ? Math.round(fee.chargePaise * grams / 1000) : 0
  return Math.round(rate * grams / 1000) + extra
}

type RecentLine = {productId?:string; product?:{slug?:string}|null; grossGrams?:number; preparation?:{label?:string}|null; unitPricePaise?:number}
export function buyAgain<T extends {product:{uuid:string;slug:string};options:{grams:number;cut:string;price:number}[]}>(
  orders:{status:string;items?:RecentLine[]}[], inventory:T[]
) {
  for (const order of orders) {
    if (order.status?.toLowerCase() !== 'delivered') continue
    for (const item of order.items ?? []) {
      const row = inventory.find(({product:p}) => p.uuid===item.productId || (!item.productId && p.slug===item.product?.slug))
      if (!row?.options.length) continue
      const repeat = row.options.find(o=>o.grams===item.grossGrams && o.cut===item.preparation?.label) as T['options'][number] | undefined
      const changed = !!repeat && item.unitPricePaise != null && item.unitPricePaise !== Math.round(repeat.price*100)
      return {row,repeat,changed}
    }
  }
}

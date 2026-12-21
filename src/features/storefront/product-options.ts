import { PREP_LABEL_MAP } from '@/lib/preparation-labels'
import type { StorefrontProduct } from '@/features/products/hooks/useStorefrontData'
import { money, lineTotal } from '@/store'

export function productWeights(product: StorefrontProduct) {
  const active = product.variants.filter((v) => v.active).map((v) => v.grams)
  return active
}

export function productCuts(product: StorefrontProduct) {
  const list = product.preparationCodes.map((c) => PREP_LABEL_MAP[c]).filter(Boolean)
  return list
}

export function formatOfferBadge(product: StorefrontProduct) {
  const savedPaise = Math.max(0, product.sellingPricePaise - product.effectivePricePaise)
  if (savedPaise <= 0) return ''
  const pct =
    product.discountPercent > 0
      ? product.discountPercent
      : product.sellingPricePaise > 0
        ? Math.round((savedPaise / product.sellingPricePaise) * 100)
        : 0
  return `${pct > 0 ? pct + '% OFF — ' : ''}SAVE ${money(savedPaise / 100)}`
}

export type Portion = {
  qty?: number
  product: StorefrontProduct
  grams: number
  cut: string
  price: number
  stock: number
}
export function portions(product: StorefrontProduct): Portion[] {
  if (!product.inStock || product.price <= 0) return []
  return product.variants
    .filter((v) => v.active && v.grams > 0 && v.availableQuantityGrams >= v.grams)
    .sort((a, b) => Number(b.grams === 500) - Number(a.grams === 500))
    .flatMap((v) =>
      productCuts(product).map((cut) => ({
        product,
        grams: v.grams,
        cut,
        stock: v.availableQuantityGrams,
        price: lineTotal({ id: '', product, grams: v.grams, cut, qty: 1 }),
      })),
    )
}

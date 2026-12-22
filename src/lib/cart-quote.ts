import type { LiveProduct, LivePreparationOption } from './platform-types'
import { PREP_LABEL_MAP } from './preparation-labels.ts'
import { portionPaise } from './portion.ts'

export function quoteItem(
  catalog: { products: LiveProduct[]; preparationOptions: LivePreparationOption[] },
  productId: string, grams: number, cut: string, quantity: number, date?: string,
) {
  const product = catalog.products.find(p => p.id === productId)
  const variant = product?.variants.find(v => v.active && v.grams === grams)
  const prep = catalog.preparationOptions.find(o => o.active && PREP_LABEL_MAP[o.code] === cut)
  if (!product?.active || product.archived || !variant || !prep ||
      !product.preparationCodes.includes(prep.code) || variant.availableQuantityGrams < grams ||
      (date && variant.availableFrom && variant.availableFrom > date)) return { code: 'unavailable' }
  if (variant.availableQuantityGrams < grams * quantity) return { code: 'limited' }
  if (!Number.isSafeInteger(product.effectivePricePaise) || Math.round(product.effectivePricePaise * grams / 1000) <= 0) return { code: 'unavailable' }
  const unitPaise = portionPaise(product.effectivePricePaise, grams, prep)
  return { unitPaise, variantId: variant.id }
}

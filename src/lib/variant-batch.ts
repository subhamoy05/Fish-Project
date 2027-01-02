export function wholeAmount(value: unknown, min = 0): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= min && value <= 2147483647
}

export function variantBatch(input: unknown, sell?: number, buy?: number) {
  if (!Array.isArray(input)) return null
  const weights = new Set<number>()
  const batch = []
  for (const v of input) {
    if (
      !v ||
      !wholeAmount(v.grams, 1) ||
      weights.has(v.grams) ||
      !wholeAmount(v.availableQuantityGrams) ||
      (v.expectedStock !== undefined && !wholeAmount(v.expectedStock)) ||
      (v.sellingPricePaise !== undefined && !wholeAmount(v.sellingPricePaise)) ||
      (v.purchasePricePaise !== undefined && !wholeAmount(v.purchasePricePaise))
    )
      return null
    weights.add(v.grams)
    batch.push({
      grams: v.grams,
      stock: v.availableQuantityGrams,
      expected: v.expectedStock,
      buy: v.purchasePricePaise ?? buy,
      sell: v.sellingPricePaise ?? sell,
      active: v.active !== false,
    })
  }
  return batch
}

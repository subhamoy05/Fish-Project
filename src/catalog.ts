import type { Product } from './store'

export const groups = [
  { name: 'Freshwater Fish', photo: 'rohu', ids: ['rohu', 'katla', 'pabda', 'tangra'] },
  { name: 'Sea Fish', photo: 'pomfret', ids: ['hilsa', 'bhetki', 'pomfret'] },
  { name: 'Prawns', photo: 'prawns', ids: ['prawns'] },
  { name: 'Small Fish', photo: 'tangra', ids: ['pabda', 'tangra'] },
  { name: 'Premium Fish', photo: 'hilsa', ids: ['hilsa', 'bhetki', 'pomfret'] },
  { name: 'Whole Fish', photo: 'katla', ids: ['rohu', 'katla', 'hilsa', 'bhetki', 'pabda', 'tangra', 'pomfret'] },
  { name: 'Ready-to-Cook', photo: 'bhetki', ids: ['rohu', 'katla', 'hilsa', 'prawns', 'bhetki', 'pabda', 'tangra', 'pomfret'] },
]
export const shopLink = (category: string) => '/shop?category=' + encodeURIComponent(category)
export const inGroup = (product: Product, name: string) => {
  if (name === 'All Fish') return true
  if (name === 'River Fish' || name === 'Shellfish') return product.category === name
  return groups.find(group => group.name === name)?.ids.includes(product.id) ?? false
}
export const photo = (id: string, detail = false) => '/fish/' + id + (detail ? '-detail' : '') + '.webp'

import { usePathname, useRouter, useSearchParams } from 'next/navigation'
import { useMemo, useState } from 'react'
import { matchesFish } from '@/lib/fish-search'
import type { StorefrontProduct } from '@/features/products/hooks/useStorefrontData'
import { portions } from '@/features/storefront/product-options'
import { FishSearch } from './FishSearch'

type Category = { id: string; slug: string; nameEn: string; nameBn?: string; nameHi?: string }

export function belongsTo(product: StorefrontProduct, category: Category) {
  return product.categoryId === category.id || product.categorySlug === category.slug ||
    product.extraCategoryIds.includes(category.id)
}

export function HeaderSearch({ products, categories, loading, owner }: {
  products: StorefrontProduct[]
  categories: Category[]
  loading: boolean
  owner: string
}) {
  const path = usePathname()
  const params = useSearchParams()
  const router = useRouter()
  const catalog = path === '/' || path === '/shop'
  const [draft, setDraft] = useState(new URLSearchParams())
  const current = catalog ? params : draft
  const query = current.get('q') || ''
  const slug = current.get('category') || ''
  const category = categories.find(c => c.slug === slug)
  const placeholderItems = useMemo(() => {
    const inStock = products.filter(p => portions(p).length > 0)
    const pool = inStock.length > 0 ? inStock : products
    return pool.map(p => p.name).filter(Boolean).slice(0, 12)
  }, [products])
  function update(key: string, value: string) {
    const next = new URLSearchParams(current)
    if (value) next.set(key, value)
    else next.delete(key)
    if (path === '/') next.delete('all')
    if (catalog) window.history.replaceState(null, '', path + (next.size ? '?' + next : ''))
    else setDraft(next)
  }

  return <FishSearch value={query} owner={owner} loading={loading}
    placeholderItems={placeholderItems}
    categories={categories} category={category?.slug || ''}
    onCategory={value => update('category', value)}
    onChange={value => update('q', value)}
    suggestions={query.trim() ? products.filter(p =>
      (!category || belongsTo(p, category)) && matchesFish(p, query)) : []}
    onSubmit={term => {
      if (!catalog) {
        const next = new URLSearchParams(draft)
        next.set('q', term)
        router.push('/shop?' + next)
      } else {
        update('q', term)
        window.scrollTo({top: 0})
      }
    }} />
}

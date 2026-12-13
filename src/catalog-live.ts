'use client'

import { useEffect, useState } from 'react'
import { catalog, Product } from './store'
import { supabaseBrowser } from './lib/supabase-browser'

type LiveRow = { id: string; slug: string; name: Record<string,string> | null; description: Record<string,string> | null; image_path: string | null; active: boolean; featured: boolean; categories: { name: Record<string,string> | null } | null; product_variants: { grams: number; active: boolean }[] | null }
type PriceRow = { product_id: string; selling_price_paise: number; effective_date: string }

export function useLiveCatalog() {
  const [products,setProducts] = useState<Product[]>([])
  const [loading,setLoading] = useState(true)
  const [error,setError] = useState('')
  // This effect synchronizes external Supabase state into the storefront.
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => {
    const client = supabaseBrowser()
    // The no-config branch initializes the local development fallback.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (!client) { setProducts(catalog); setLoading(false); return }
    let active = true
    void (async () => {
      const [{ data: rows, error: productError }, { data: prices, error: priceError }] = await Promise.all([
        client.from('products').select('id,slug,name,description,image_path,active,featured,categories(name),product_variants(grams,active)').eq('active',true).order('featured',{ascending:false}).order('created_at',{ascending:true}),
        client.from('daily_prices').select('product_id,selling_price_paise,effective_date').lte('effective_date',new Date().toISOString().slice(0,10)).order('effective_date',{ascending:false}),
      ])
      if (!active) return
      if (productError || priceError) { setError(productError?.message ?? priceError?.message ?? 'Unable to load the live catalog.'); setProducts([]); setLoading(false); return }
      const latest = new Map<string,number>()
      for (const price of (prices ?? []) as PriceRow[]) if (!latest.has(price.product_id)) latest.set(price.product_id,price.selling_price_paise)
      const mapped = ((rows ?? []) as LiveRow[]).map(row => ({ id:row.slug, name:row.name?.en ?? row.slug, bn:row.name?.bn ?? '', price:(latest.get(row.id) ?? 0) / 100, category:row.categories?.name?.en ?? 'Fish', note:row.description?.en ?? '', imagePath:row.image_path ?? undefined, featured:row.featured, weights:row.product_variants?.filter(variant=>variant.active).map(variant=>variant.grams) ?? [] })) as Product[]
      setProducts(mapped); setLoading(false)
    })()
    return () => { active = false }
  },[])
  return { products, loading, error }
}

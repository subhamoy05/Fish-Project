'use client'
import { Text as LocalizedText } from '@/lib/i18n'

import { StoreImage } from '@/components/shared/StoreImage'
import { UploadProgress, BusyLabel } from '@/components/loading'
import { useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import type { SupabaseClient } from '@supabase/supabase-js'
import { Copy, Download, Eye, ImagePlus, Plus, RotateCcw, Search, Sparkles, Trash2, Upload } from 'lucide-react'
import { computeEffectivePricePaise, resolveProductImageSrc } from '../../lib/platform-defaults'
import type { LiveCategory, LivePreparationOption, LiveProduct } from '../../lib/platform-types'
import { STUDIO_FISH_IMAGES, adminFetch, formatInr } from './admin-types'

const ALL_WEIGHT_PRESETS = [250, 500, 750, 1000, 1500, 2000, 2500, 3000, 5000]
const PAGE_SIZE = 12

type VariantDraft = {
  grams: number
  sellingPriceRupees: number
  purchasePriceRupees: number
  availableQuantityGrams: number
  active: boolean
}

type ProductDraft = {
  id?: string
  nameEn: string
  nameBn: string
  nameHi: string
  sku: string
  slug: string
  shortDescription: string
  descriptionEn: string
  descriptionBn: string
  descriptionHi: string
  categoryId: string
  extraCategoryIds: string[]
  imagePath: string
  active: boolean
  archived: boolean
  featured: boolean
  bestSeller: boolean
  newArrival: boolean
  premium: boolean
  bonelessAllowed: boolean
  weightBasis: 'pre_cleaning' | 'cleaned'
  storageInstructions: string
  allergenInfo: string
  aliasesText: string
  sortOrder: number
  sellingPriceRupees: number
  purchasePriceRupees: number
  discountPercent: number
  discountRupees: number
  preparationCodes: string[]
  variants: VariantDraft[]
}

function emptyDraft(categories: LiveCategory[], prepOptions: LivePreparationOption[]): ProductDraft {
  return {
    nameEn: '',
    nameBn: '',
    nameHi: '',
    sku: '',
    slug: '',
    shortDescription: '',
    descriptionEn: '',
    descriptionBn: '',
    descriptionHi: '',
    categoryId: categories.find(c => c.active && !c.archived)?.id ?? '',
    extraCategoryIds: [],
    imagePath: '',
    active: true,
    archived: false,
    featured: false,
    bestSeller: false,
    newArrival: false,
    premium: false,
    bonelessAllowed: false,
    weightBasis: 'pre_cleaning',
    storageInstructions: 'Keep chilled at 0°C–4°C and consume within 24 hours.',
    allergenInfo: 'Fish / Seafood',
    aliasesText: '',
    sortOrder: 0,
    sellingPriceRupees: 350,
    purchasePriceRupees: 250,
    discountPercent: 0,
    discountRupees: 0,
    preparationCodes: prepOptions.filter(p => p.active).slice(0, 6).map(p => p.code),
    variants: [250, 500, 750, 1000, 1500, 2000].map(grams => ({
      grams,
      sellingPriceRupees: 350,
      purchasePriceRupees: 250,
      availableQuantityGrams: 0,
      active: true,
    })),
  }
}

function draftFromProduct(product: LiveProduct, prepOptions: LivePreparationOption[], asCopy = false): ProductDraft {
  const baseSell = (product.sellingPricePaise || 0) / 100
  const baseBuy = (product.purchasePricePaise || 0) / 100
  const existingMap = new Map(product.variants.map(v => [v.grams, v]))
  const mergedVariants: VariantDraft[] = ALL_WEIGHT_PRESETS.map(grams => {
    const existing = existingMap.get(grams)
    return existing
      ? {
          grams,
          sellingPriceRupees: (existing.sellingPricePaise || product.sellingPricePaise || 0) / 100,
          purchasePriceRupees: (existing.purchasePricePaise || product.purchasePricePaise || 0) / 100,
          availableQuantityGrams: existing.availableQuantityGrams,
          active: existing.active,
        }
      : {
          grams,
          sellingPriceRupees: baseSell,
          purchasePriceRupees: baseBuy,
          availableQuantityGrams: 0,
          active: false,
        }
  })

  return {
    id: asCopy ? undefined : product.id,
    nameEn: asCopy ? `${product.nameEn} Copy` : product.nameEn,
    nameBn: product.nameBn,
    nameHi: product.nameHi ?? '',
    sku: asCopy ? `${product.sku}-COPY` : product.sku,
    slug: asCopy ? `${product.slug}-copy-${Date.now().toString().slice(-4)}` : product.slug,
    shortDescription: product.shortDescription ?? '',
    descriptionEn: product.descriptionEn,
    descriptionBn: product.descriptionBn,
    descriptionHi: product.descriptionHi ?? '',
    categoryId: product.categoryId ?? '',
    extraCategoryIds: product.extraCategoryIds ?? [],
    imagePath: product.imagePath ?? '',
    active: asCopy ? false : product.active,
    archived: asCopy ? false : product.archived,
    featured: asCopy ? false : product.featured,
    bestSeller: product.bestSeller,
    newArrival: product.newArrival,
    premium: product.premium,
    bonelessAllowed: product.bonelessAllowed,
    weightBasis: product.weightBasis ?? 'pre_cleaning',
    storageInstructions: product.storageInstructions ?? '',
    allergenInfo: product.allergenInfo ?? '',
    aliasesText: (product.aliases ?? []).join(', '),
    sortOrder: product.sortOrder,
    sellingPriceRupees: baseSell,
    purchasePriceRupees: baseBuy,
    discountPercent: product.discountPercent,
    discountRupees: (product.discountPaise || 0) / 100,
    preparationCodes: product.preparationCodes.length
      ? product.preparationCodes
      : prepOptions.filter(p => p.active).map(p => p.code),
    variants: mergedVariants,
  }
}

function visibilityReasons(product: LiveProduct) {
  const reasons: string[] = []
  if (!product.active) reasons.push('Unpublished / Inactive')
  if (product.archived) reasons.push('Archived')
  if (!product.categoryActive) reasons.push('Category is inactive')
  if (product.effectivePricePaise <= 0) reasons.push('Price is ₹0')
  if (!product.inStock) reasons.push('Out of stock')
  return reasons
}

export function ProductManagementPanel({
  supabase,
  products: initialProducts,
  categories,
  preparationOptions,
  refreshKey = 0,
  notify,
}: {
  supabase: SupabaseClient
  products: LiveProduct[]
  categories: LiveCategory[]
  preparationOptions: LivePreparationOption[]
  onSaved: () => Promise<void>
  refreshKey?: number
  notify: (msg: string) => void
}) {
  const [query, setQuery] = useState('')
  const [statusFilter, setStatusFilter] = useState<'all' | 'published' | 'draft' | 'archived' | 'featured'>('all')
  const [categoryFilter, setCategoryFilter] = useState('')
  const [page, setPage] = useState(1)
  const [products, setProducts] = useState(initialProducts)
  const [total, setTotal] = useState(0)
  const [revision, setRevision] = useState(0)
  const [listLoading, setListLoading] = useState(true)
  const [exporting, setExporting] = useState(false)
  const [sort, setSort] = useState('featured')
  const [selectedIds, setSelectedIds] = useState<string[]>([])
  const [bulkPercent, setBulkPercent] = useState('5')
  const [bulkStock, setBulkStock] = useState('10000')
  const [draft, setDraft] = useState<ProductDraft | null>(() =>
    typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('create') === '1'
      ? emptyDraft(categories, preparationOptions) : null)
  const [previewProduct, setPreviewProduct] = useState<LiveProduct | null>(null)
  const [saving, setSaving] = useState(false)
  const [uploading, setUploading] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    const controller = new AbortController()
    let active = true
    const timer = setTimeout(async () => {
      setListLoading(true)
      try {
        const params = new URLSearchParams({ page: String(page - 1), search: query, status: statusFilter, category: categoryFilter, sort })
        const result = await adminFetch<{ products: LiveProduct[]; total: number }>(supabase, '/api/admin/catalog-page?' + params, { signal: controller.signal })
        if (active) { setProducts(result.products); setTotal(result.total); setError('') }
      } catch (err) {
        if (active) setError(err instanceof Error ? err.message : 'Unable to load products.')
      } finally { if (active) setListLoading(false) }
    }, 300)
    return () => { active = false; clearTimeout(timer); controller.abort() }
  }, [supabase, page, query, statusFilter, categoryFilter, revision, refreshKey, sort])
  async function onSaved() { setRevision(n => n + 1) }
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE))
  const safePage = Math.min(page, totalPages)
  const paged = products

  async function handleImageUpload(file: File) {
    if (!draft) return
    setUploading(true)
    setError('')
    try {
      const form = new FormData()
      form.append('file', file)
      form.append('folder', draft.slug || draft.sku || 'products')
      const res = await adminFetch<{ url: string }>(supabase, '/api/admin/upload', {
        method: 'POST',
        body: form,
      })
      setDraft({ ...draft, imagePath: res.url })
      notify('Image uploaded to Supabase Storage')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Image upload failed.')
    } finally {
      setUploading(false)
    }
  }

  async function saveDraft(e: FormEvent) {
    e.preventDefault()
    if (!draft) return
    setSaving(true)
    setError('')
    try {
      const payload = {
        nameEn: draft.nameEn.trim(),
        nameBn: draft.nameBn.trim(),
        nameHi: draft.nameHi.trim(),
        sku: draft.sku.trim(),
        slug: draft.slug.trim(),
        shortDescription: draft.shortDescription.trim(),
        descriptionEn: draft.descriptionEn.trim(),
        descriptionBn: draft.descriptionBn.trim(),
        descriptionHi: draft.descriptionHi.trim(),
        categoryId: draft.categoryId || null,
        extraCategoryIds: draft.extraCategoryIds,
        imagePath: draft.imagePath.trim() || null,
        active: draft.active && !draft.archived,
        archived: draft.archived,
        featured: draft.featured,
        bestSeller: draft.bestSeller,
        newArrival: draft.newArrival,
        premium: draft.premium,
        bonelessAllowed: draft.bonelessAllowed,
        weightBasis: draft.weightBasis,
        storageInstructions: draft.storageInstructions.trim(),
        allergenInfo: draft.allergenInfo.trim(),
        aliases: draft.aliasesText.split(',').map(s => s.trim()).filter(Boolean),
        sortOrder: draft.sortOrder,
        sellingPricePaise: Math.round(draft.sellingPriceRupees * 100),
        regularPricePaise: Math.round(draft.sellingPriceRupees * 100),
        purchasePricePaise: Math.round(draft.purchasePriceRupees * 100),
        discountPercent: draft.discountPercent,
        discountPaise: Math.round(draft.discountRupees * 100),
        preparationCodes: draft.preparationCodes,
        variants: draft.variants
          .filter(v => v.active || existingVariantHasData(v))
          .map(v => ({
            grams: v.grams,
            sellingPricePaise: Math.round((v.sellingPriceRupees || draft.sellingPriceRupees) * 100),
            purchasePricePaise: Math.round((v.purchasePriceRupees || draft.purchasePriceRupees) * 100),
            availableQuantityGrams: v.availableQuantityGrams,
            active: v.active,
          })),
      }

      if (draft.id) {
        await adminFetch(supabase, `/api/admin/products/${draft.id}`, {
          method: 'PATCH',
          body: JSON.stringify(payload),
        })
        notify('Product updated and synced to storefront')
      } else {
        await adminFetch(supabase, '/api/admin/products', {
          method: 'POST',
          body: JSON.stringify(payload),
        })
        notify('Product created and synced to storefront')
      }
      setDraft(null)
      await onSaved()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save product.')
    } finally {
      setSaving(false)
    }
  }

  function existingVariantHasData(v: VariantDraft) {
    return [250, 500, 750, 1000, 1500, 2000].includes(v.grams)
  }

  async function quickToggle(product: LiveProduct, changes: { active?: boolean; featured?: boolean; archived?: boolean }) {
    try {
      await adminFetch(supabase, `/api/admin/products/${product.id}`, {
        method: 'PATCH',
        body: JSON.stringify(changes),
      })
      notify('Product updated')
      await onSaved()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Update failed.')
    }
  }

  async function removeProduct(product: LiveProduct, mode: 'archive' | 'hard') {
    try {
      await adminFetch(supabase, `/api/admin/products/${product.id}?mode=${mode}`, {
        method: 'DELETE',
      })
      notify(mode === 'hard' ? 'Product deleted' : 'Product safely archived')
      await onSaved()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Delete failed.')
    }
  }

  async function runBulk(action: 'activate' | 'deactivate' | 'adjust_price_percent' | 'set_stock') {
    if (!selectedIds.length) return
    setError('')
    try {
      await adminFetch(supabase, '/api/admin/products/bulk', {
        method: 'POST',
        body: JSON.stringify({
          action,
          productIds: selectedIds,
          percent: Number(bulkPercent),
          stockGrams: Number(bulkStock),
        }),
      })
      setSelectedIds([])
      notify(`Bulk action (${action}) applied to ${selectedIds.length} products`)
      await onSaved()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Bulk operation failed.')
    }
  }

  async function exportCsv() {
    if (exporting) return
    setExporting(true)
    setError('')
    const all: LiveProduct[] = []
    try {
      for (let index = 0; ; index++) {
        const params = new URLSearchParams({ page: String(index), export: '1', search: query, status: statusFilter, category: categoryFilter, sort })
        const result = await adminFetch<{ products: LiveProduct[]; total: number }>(supabase, '/api/admin/catalog-page?' + params)
        all.push(...result.products)
        if (!result.products.length || all.length >= result.total) break
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Export failed.')
      return
    } finally { setExporting(false) }
    const headers = ['SKU', 'Slug', 'English Name', 'Bengali Name', 'Category', 'Purchase INR/kg', 'Selling INR/kg', 'Discount %', 'Stock (g)', 'Active']
    const rows = all.map(p => [
      p.sku,
      p.slug,
      p.nameEn,
      p.nameBn,
      p.categoryName,
      (p.purchasePricePaise / 100).toFixed(2),
      (p.sellingPricePaise / 100).toFixed(2),
      p.discountPercent,
      p.totalStockGrams,
      p.active ? 'true' : 'false',
    ])
    const csv = '\ufeff' + [headers, ...rows].map(r => r.map(v => `"${String(v).replaceAll('"', '""')}"`).join(',')).join('\r\n')
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }))
    const a = document.createElement('a')
    a.href = url
    a.download = 'rojfresh-products.csv'
    a.click()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
  }

  async function importCsv(file: File) {
    setError('')
    try {
      const text = await file.text()
      const lines = text.split(/\r?\n/).filter(Boolean)
      if (lines.length < 2) throw new Error('CSV must include a header row and at least one product row.')
      const rows = lines.slice(1).map(line => {
        const cols = line.split(',').map(c => c.replace(/^"|"$/g, '').trim())
        return {
          sku: cols[0],
          slug: cols[1],
          nameEn: cols[2],
          nameBn: cols[3],
          purchasePriceRupees: Number(cols[5]) || 0,
          sellingPriceRupees: Number(cols[6]) || 0,
          active: cols[9] !== 'false',
        }
      })
      const res = await adminFetch<{ imported: number }>(supabase, '/api/admin/products/bulk', {
        method: 'POST',
        body: JSON.stringify({ action: 'import_csv', rows }),
      })
      notify(`Imported ${res.imported} products from CSV`)
      await onSaved()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'CSV import failed.')
    }
  }

  const effectiveDraftPaise = draft
    ? computeEffectivePricePaise(
        Math.round(draft.sellingPriceRupees * 100),
        draft.discountPercent,
        Math.round(draft.discountRupees * 100)
      )
    : 0

  return (
    <div className="product-panel">
      {listLoading && <p role="status">Loading catalog…</p>}
      <div className="form-card" style={{ marginBottom: 16 }}>
        <div className="admin-filters">
          <label className="field">Sort by
            <select value={sort} onChange={e => { setSort(e.target.value); setPage(1) }}>
              <option value="featured">Featured first</option><option value="name">Name</option><option value="sku">SKU</option>
            </select>
          </label>
          <label className="field">
            Search catalog (English / Bengali)
            <span style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <Search size={16} />
              <input
                type="search"
                placeholder="Rohu, Rui, রুই, SKU…"
                value={query}
                onChange={e => {
                  setQuery(e.target.value)
                  setPage(1)
                }}
              />
            </span>
          </label>
          <label className="field">
            {<LocalizedText>{"Status"}</LocalizedText>}
            <select
              value={statusFilter}
              onChange={e => {
                setStatusFilter(e.target.value as typeof statusFilter)
                setPage(1)
              }}
            >
              <option value="all">All products</option>
              <option value="published">Published &amp; active</option>
              <option value="draft">Unpublished / Draft</option>
              <option value="featured">Featured on homepage</option>
              <option value="archived">Archived</option>
            </select>
          </label>
          <label className="field">
            Category
            <select
              value={categoryFilter}
              onChange={e => {
                setCategoryFilter(e.target.value)
                setPage(1)
              }}
            >
              <option value="">All categories</option>
              {categories.map(c => (
                <option key={c.id} value={c.id}>
                  {c.nameEn}
                </option>
              ))}
            </select>
          </label>
          <button
            type="button"
            className="btn primary"
            onClick={() => {
              setError('')
              setDraft(emptyDraft(categories, preparationOptions))
            }}
          >
            <Plus size={16} /> Add Product
          </button>
          <button type="button" className="btn secondary" onClick={() => void exportCsv()} disabled={exporting}>
            <Download size={15} /> {exporting ? 'Exporting…' : 'Export CSV'}
          </button>
          <label className="btn secondary" style={{ cursor: 'pointer' }}>
            <Upload size={15} /> Import CSV
            <input
              type="file"
              accept=".csv,text/csv"
              hidden
              onChange={e => {
                const file = e.target.files?.[0]
                if (file) void importCsv(file)
              }}
            />
          </label>
        </div>

        {selectedIds.length > 0 && (
          <div className="form-actions" style={{ borderTop: '1px solid var(--color-border)', paddingTop: 12 }}>
            <strong>{selectedIds.length} selected:</strong>
            <button type="button" className="btn secondary" onClick={() => void runBulk('activate')}>
              Bulk Activate
            </button>
            <button type="button" className="btn secondary" onClick={() => void runBulk('deactivate')}>
              Bulk Deactivate
            </button>
            <input
              type="number"
              value={bulkPercent}
              onChange={e => setBulkPercent(e.target.value)}
              style={{ width: 72 }}
              aria-label="Bulk price adjustment percent"
            />
            <button type="button" className="btn secondary" onClick={() => void runBulk('adjust_price_percent')}>
              Adjust Price %
            </button>
            <input
              type="number"
              value={bulkStock}
              onChange={e => setBulkStock(e.target.value)}
              style={{ width: 92 }}
              aria-label="Bulk stock grams"
            />
            <button type="button" className="btn secondary" onClick={() => void runBulk('set_stock')}>
              Set Stock (g)
            </button>
          </div>
        )}
      </div>

      {error && (
        <p className="notice" role="alert" style={{ marginBottom: 14 }}>
          {error}
        </p>
      )}

      {draft && (
        <form className="form-card product-editor" style={{ marginBottom: 18 }} onSubmit={saveDraft}>
          <div className="panel-head">
            <h2>{draft.id ? `Edit: ${draft.nameEn}` : 'Create New Product'}</h2>
            <button type="button" className="btn secondary" onClick={() => setDraft(null)}>
              {<LocalizedText>{"Close"}</LocalizedText>}
            </button>
          </div>
          <div className="ops-form-grid">
            <label className="field">
              English Name *
              <input
                required
                value={draft.nameEn}
                onChange={e => {
                  const nameEn = e.target.value
                  const autoSlug = nameEn.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '')
                  setDraft({
                    ...draft,
                    nameEn,
                    slug: draft.id ? draft.slug : autoSlug,
                    sku: draft.id ? draft.sku : autoSlug ? `TM-${autoSlug.toUpperCase()}` : '',
                  })
                }}
              />
            </label>
            <label className="field">
              Bengali Name
              <input value={draft.nameBn} placeholder="e.g. রুই মাছ" onChange={e => setDraft({ ...draft, nameBn: e.target.value })} />
            </label>
            <label className="field">
              Hindi Name
              <input lang="hi" value={draft.nameHi} onChange={e => setDraft({ ...draft, nameHi: e.target.value })} />
            </label>
            <label className="field">
              SKU *
              <input required value={draft.sku} onChange={e => setDraft({ ...draft, sku: e.target.value })} />
            </label>
            <label className="field">
              URL Slug *
              <input required value={draft.slug} onChange={e => setDraft({ ...draft, slug: e.target.value })} />
            </label>
            <label className="field">
              Primary Category
              <select value={draft.categoryId} onChange={e => setDraft({ ...draft, categoryId: e.target.value })}>
                <option value="">Uncategorized</option>
                {categories
                  .filter(c => !c.archived)
                  .map(c => (
                    <option key={c.id} value={c.id}>
                      {c.nameEn} {!c.active ? '(Inactive)' : ''}
                    </option>
                  ))}
              </select>
            </label>
            <label className="field">
              Search Aliases (comma-separated)
              <input
                value={draft.aliasesText}
                placeholder="rui, rohu, রুই"
                onChange={e => setDraft({ ...draft, aliasesText: e.target.value })}
              />
            </label>
          </div>

          <label className="field">
            Short Description
            <input
              value={draft.shortDescription}
              onChange={e => setDraft({ ...draft, shortDescription: e.target.value })}
            />
          </label>
          <label className="field">
            Detailed Description
            <textarea
              rows={2}
              maxLength={2000}
              value={draft.descriptionEn}
              onChange={e => setDraft({ ...draft, descriptionEn: e.target.value })}
            />
          </label>

          <label className="field">
            Bengali Description
            <textarea lang="bn" rows={2} maxLength={2000} value={draft.descriptionBn}
              onChange={e => setDraft({ ...draft, descriptionBn: e.target.value })} />
          </label>
          <label className="field">
            Hindi Description
            <textarea lang="hi" rows={2} maxLength={2000} value={draft.descriptionHi}
              onChange={e => setDraft({ ...draft, descriptionHi: e.target.value })} />
          </label>

          <div className="ops-form-grid">
            <label className="field">
              Selling Price (₹ / kg) *
              <input
                type="number"
                min="0"
                step="0.01"
                required
                value={draft.sellingPriceRupees}
                onChange={e => setDraft({ ...draft, sellingPriceRupees: Number(e.target.value) || 0 })}
              />
            </label>
            <label className="field">
              Private Purchase Cost (₹ / kg)
              <input
                type="number"
                min="0"
                step="0.01"
                value={draft.purchasePriceRupees}
                onChange={e => setDraft({ ...draft, purchasePriceRupees: Number(e.target.value) || 0 })}
              />
            </label>
            <label className="field">
              Discount (%)
              <input
                type="number"
                min="0"
                max="95"
                value={draft.discountPercent}
                onChange={e => setDraft({ ...draft, discountPercent: Number(e.target.value) || 0 })}
              />
            </label>
            <label className="field">
              Flat Discount (₹ / kg)
              <input
                type="number"
                min="0"
                step="0.01"
                value={draft.discountRupees}
                onChange={e => setDraft({ ...draft, discountRupees: Number(e.target.value) || 0 })}
              />
            </label>
          </div>
          <p>
            Effective customer price: <strong>{formatInr(effectiveDraftPaise)} / kg</strong>
          </p>

          <div className="field">
            <span>Product Image (Upload to Storage or select accurate studio species photo)</span>
            <div style={{ display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap' }}>
              <StoreImage
                src={resolveProductImageSrc(draft.imagePath, draft.slug)}
                alt="Preview"
                style={{ width: 84, height: 64, objectFit: 'cover', borderRadius: 8, border: '1px solid var(--color-border)' }}
              />
              <input
                style={{ flex: 1, minWidth: 220 }}
                value={draft.imagePath}
                placeholder="Leave blank for placeholder or upload species image"
                onChange={e => setDraft({ ...draft, imagePath: e.target.value })}
              />
              <label className="btn secondary" style={{ cursor: 'pointer' }}>
                <Upload size={16} /> {uploading ? <UploadProgress /> : 'Upload Image'}
                <input
                  type="file"
                  accept="image/webp,image/png,image/jpeg,image/avif"
                  hidden
                  disabled={uploading}
                  onChange={e => {
                    const file = e.target.files?.[0]
                    if (file) void handleImageUpload(file)
                  }}
                />
              </label>
            </div>
            <div className="pills" style={{ marginTop: 8 }}>
              <button type="button" className={!draft.imagePath ? 'selected' : ''} onClick={() => setDraft({ ...draft, imagePath: '' })}>
                Placeholder (none)
              </button>
              {STUDIO_FISH_IMAGES.map(path => (
                <button
                  type="button"
                  key={path}
                  className={draft.imagePath === path ? 'selected' : ''}
                  onClick={() => setDraft({ ...draft, imagePath: path })}
                >
                  <ImagePlus size={14} /> {path.replace('/fish/', '').replace('.webp', '')}
                </button>
              ))}
            </div>
          </div>

          <div className="field">
            <span>Configurable Weight Variants (250g to 5kg)</span>
            <div className="table-scroller">
              <table>
                <thead>
                  <tr>
                    <th>Weight</th>
                    <th>Price (₹/kg)</th>
                    <th>Stock (grams)</th>
                    <th>Enabled</th>
                  </tr>
                </thead>
                <tbody>
                  {draft.variants.map((v, idx) => (
                    <tr key={v.grams}>
                      <td>{v.grams >= 1000 ? `${v.grams / 1000} kg` : `${v.grams} g`}</td>
                      <td>
                        <input
                          type="number"
                          min="0"
                          step="0.01"
                          value={v.sellingPriceRupees}
                          onChange={e => {
                            const next = [...draft.variants]
                            next[idx] = { ...v, sellingPriceRupees: Number(e.target.value) || 0 }
                            setDraft({ ...draft, variants: next })
                          }}
                        />
                      </td>
                      <td>
                        <input
                          type="number"
                          min="0"
                          step="250"
                          value={v.availableQuantityGrams}
                          onChange={e => {
                            const next = [...draft.variants]
                            next[idx] = { ...v, availableQuantityGrams: Math.max(0, Number(e.target.value) || 0) }
                            setDraft({ ...draft, variants: next })
                          }}
                        />
                      </td>
                      <td>
                        <input
                          type="checkbox"
                          checked={v.active}
                          onChange={e => {
                            const next = [...draft.variants]
                            next[idx] = { ...v, active: e.target.checked }
                            setDraft({ ...draft, variants: next })
                          }}
                        />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <fieldset className="field">
            <legend>Available Cutting &amp; Cleaning Options</legend>
            <div className="delivery-weekdays">
              {preparationOptions.map(opt => {
                const checked = draft.preparationCodes.includes(opt.code)
                return (
                  <label className="toggle" key={opt.id}>
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={e => {
                        const next = e.target.checked
                          ? [...draft.preparationCodes, opt.code]
                          : draft.preparationCodes.filter(c => c !== opt.code)
                        setDraft({ ...draft, preparationCodes: next })
                      }}
                    />
                    {opt.nameEn}
                  </label>
                )
              })}
            </div>
          </fieldset>

          <div className="ops-form-grid">
            <label className="field">
              Weight Pricing Basis
              <select
                value={draft.weightBasis}
                onChange={e => setDraft({ ...draft, weightBasis: e.target.value as 'pre_cleaning' | 'cleaned' })}
              >
                <option value="pre_cleaning">Pre-cleaning gross weight</option>
                <option value="cleaned">Final cleaned weight</option>
              </select>
            </label>
            <label className="field">
              Storage Instructions
              <input
                value={draft.storageInstructions}
                onChange={e => setDraft({ ...draft, storageInstructions: e.target.value })}
              />
            </label>
          </div>

          <div className="delivery-weekdays">
            <label className="toggle">
              <input type="checkbox" checked={draft.active} onChange={e => setDraft({ ...draft, active: e.target.checked })} />
              Published &amp; Active
            </label>
            <label className="toggle">
              <input type="checkbox" checked={draft.featured} onChange={e => setDraft({ ...draft, featured: e.target.checked })} />
              Featured
            </label>
            <label className="toggle">
              <input type="checkbox" checked={draft.bestSeller} onChange={e => setDraft({ ...draft, bestSeller: e.target.checked })} />
              Best Seller
            </label>
            <label className="toggle">
              <input type="checkbox" checked={draft.newArrival} onChange={e => setDraft({ ...draft, newArrival: e.target.checked })} />
              New Arrival
            </label>
            <label className="toggle">
              <input type="checkbox" checked={draft.premium} onChange={e => setDraft({ ...draft, premium: e.target.checked })} />
              Premium
            </label>
            <label className="toggle">
              <input type="checkbox" checked={draft.bonelessAllowed} onChange={e => setDraft({ ...draft, bonelessAllowed: e.target.checked })} />
              Boneless Allowed
            </label>
            <label className="toggle">
              <input type="checkbox" checked={draft.archived} onChange={e => setDraft({ ...draft, archived: e.target.checked })} />
              Archived
            </label>
          </div>

          <div className="form-actions">
            <button type="button" className="btn secondary" onClick={() => setDraft(null)}>
              {<LocalizedText>{"Cancel"}</LocalizedText>}
            </button>
            <button type="submit" className="btn primary" disabled={saving}>
              <BusyLabel busy={saving}>{draft.id ? 'Save Product Changes' : 'Create & Publish Product'}</BusyLabel>
            </button>
          </div>
        </form>
      )}

      {previewProduct && (
        <div className="form-card" style={{ marginBottom: 16 }}>
          <div className="panel-head">
            <h3>Storefront Visibility Preview: {previewProduct.nameEn}</h3>
            <button className="btn secondary" onClick={() => setPreviewProduct(null)}>
              Close Preview
            </button>
          </div>
          {(() => {
            const blockers = visibilityReasons(previewProduct)
            return blockers.length === 0 ? (
              <p style={{ color: 'var(--status-success-ink)' }}>
                <strong>VISIBLE LIVE</strong> on <code>/shop</code> and <code>/product/{previewProduct.slug}</code>.
              </p>
            ) : (
              <p className="notice" role="alert">
                <strong>HIDDEN FROM STOREFRONT:</strong> {blockers.join(' · ')}
              </p>
            )
          })()}
        </div>
      )}

      <div className="form-card">
        <div className="table-scroller">
          <table>
            <thead>
              <tr>
                <th>
                  <input
                    type="checkbox"
                    aria-label="Select all visible products"
                    checked={paged.length > 0 && paged.every(p => selectedIds.includes(p.id))}
                    onChange={e =>
                      setSelectedIds(e.target.checked ? [...new Set([...selectedIds, ...paged.map(p => p.id)])] : [])
                    }
                  />
                </th>
                <th>Product</th>
                <th>Category</th>
                <th>Purchase / Selling</th>
                <th>Margin</th>
                <th>Stock</th>
                <th>{<LocalizedText>{"Status"}</LocalizedText>}</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {paged.map(product => {
                const blockers = visibilityReasons(product)
                const marginPct =
                  product.effectivePricePaise > 0 && product.purchasePricePaise > 0
                    ? Math.round(((product.effectivePricePaise - product.purchasePricePaise) / product.effectivePricePaise) * 100)
                    : null
                return (
                  <tr key={product.id}>
                    <td>
                      <input
                        type="checkbox"
                        aria-label={`Select ${product.nameEn}`}
                        checked={selectedIds.includes(product.id)}
                        onChange={e =>
                          setSelectedIds(
                            e.target.checked ? [...selectedIds, product.id] : selectedIds.filter(id => id !== product.id)
                          )
                        }
                      />
                    </td>
                    <td>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                        {product.imagePath ? (
                          <StoreImage
                            src={resolveProductImageSrc(product.imagePath, product.slug)}
                            alt=""
                            style={{ width: 44, height: 36, objectFit: 'cover', borderRadius: 6 }}
                          />
                        ) : (
                          <span
                            style={{
                              width: 44,
                              height: 36,
                              borderRadius: 6,
                              background: 'var(--color-secondary-surface)',
                              display: 'grid',
                              placeItems: 'center',
                              fontSize: '0.65rem',
                            }}
                          >
                            No img
                          </span>
                        )}
                        <div>
                          <strong>{product.nameEn}</strong>
                          <small>
                            {product.nameBn ? `${product.nameBn} · ` : ''}
                            {product.sku}
                          </small>
                        </div>
                      </div>
                    </td>
                    <td>{product.categoryName}</td>
                    <td>
                      <small>Buy: {product.purchasePricePaise ? formatInr(product.purchasePricePaise) : '—'}</small>
                      <strong>Sell: {formatInr(product.effectivePricePaise)}</strong>
                    </td>
                    <td>{marginPct !== null ? `${marginPct}%` : '—'}</td>
                    <td>
                      {(product.totalStockGrams / 1000).toFixed(2)} kg
                      <small>{product.variants.filter(v => v.active).length} variants</small>
                    </td>
                    <td>
                      <strong>{blockers.length === 0 ? 'Live' : product.archived ? 'Archived' : 'Hidden'}</strong>
                      {blockers.length > 0 && <small>{blockers.join(', ')}</small>}
                    </td>
                    <td>
                      <div className="delivery-row-actions">
                        <button
                          type="button"
                          className="btn secondary"
                          onClick={() => setDraft(draftFromProduct(product, preparationOptions, false))}
                        >
                          {<LocalizedText>{"Edit"}</LocalizedText>}
                        </button>
                        <button
                          type="button"
                          className="btn secondary"
                          aria-label="Duplicate product"
                          onClick={() => setDraft(draftFromProduct(product, preparationOptions, true))}
                        >
                          <Copy size={14} />
                        </button>
                        {product.archived ? (
                          <button
                            type="button"
                            className="btn secondary"
                            onClick={() => void quickToggle(product, { archived: false, active: true })}
                          >
                            <RotateCcw size={14} /> Restore
                          </button>
                        ) : (
                          <button
                            type="button"
                            className="btn secondary"
                            onClick={() => void quickToggle(product, { active: !product.active })}
                          >
                            {product.active ? 'Hide' : 'Publish'}
                          </button>
                        )}
                        <button
                          type="button"
                          className="btn secondary"
                          aria-label="Toggle featured"
                          onClick={() => void quickToggle(product, { featured: !product.featured })}
                        >
                          <Sparkles size={14} />
                        </button>
                        <button
                          type="button"
                          className="btn secondary"
                          aria-label="Preview visibility"
                          onClick={() => setPreviewProduct(product)}
                        >
                          <Eye size={14} />
                        </button>
                        <button
                          type="button"
                          className="btn secondary"
                          aria-label="Archive or delete product"
                          onClick={() => void removeProduct(product, 'archive')}
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
          {!paged.length && <p className="table-empty">No products match your filter.</p>}
        </div>
        {totalPages > 1 && (
          <div className="form-actions" style={{ justifyContent: 'space-between', marginTop: 14 }}>
            <small>
              Showing {(safePage - 1) * PAGE_SIZE + 1}–{Math.min(safePage * PAGE_SIZE, total)} of {total}
            </small>
            <div style={{ display: 'flex', gap: 6 }}>
              <button
                type="button"
                className="btn secondary"
                disabled={safePage <= 1}
                onClick={() => setPage(safePage - 1)}
              >
                {<LocalizedText>{"Previous"}</LocalizedText>}
              </button>
              <button
                type="button"
                className="btn secondary"
                disabled={safePage >= totalPages}
                onClick={() => setPage(safePage + 1)}
              >
                {<LocalizedText>{"Next"}</LocalizedText>}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}

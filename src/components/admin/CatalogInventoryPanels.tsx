'use client'
import { Text as LocalizedText } from '@/lib/i18n'

import { StoreImage } from '@/components/shared/StoreImage'
import { UploadProgress, BusyLabel } from '@/components/loading'
import { useState } from 'react'
import type { FormEvent } from 'react'
import type { SupabaseClient } from '@supabase/supabase-js'
import { Plus, Trash2, Upload } from 'lucide-react'
import { resolveProductImageSrc } from '../../lib/platform-defaults'
import type { LiveCategory, LiveProduct } from '../../lib/platform-types'
import { STUDIO_FISH_IMAGES, adminFetch, formatInr } from './admin-types'

export function CategoryPanel({
  supabase,
  categories,
  products,
  onSaved,
  notify,
}: {
  supabase: SupabaseClient
  categories: LiveCategory[]
  products: LiveProduct[]
  onSaved: () => Promise<void>
  notify: (msg: string) => void
}) {
  const [editing, setEditing] = useState<Partial<LiveCategory> | null>(null)
  const [saving, setSaving] = useState(false)
  const [uploading, setUploading] = useState(false)
  const [error, setError] = useState('')

  async function uploadImage(file: File) {
    if (!editing) return
    setUploading(true)
    try {
      const form = new FormData()
      form.append('file', file)
      form.append('folder', 'categories')
      const res = await adminFetch<{ url: string }>(supabase, '/api/admin/upload', {
        method: 'POST',
        body: form,
      })
      setEditing({ ...editing, imagePath: res.url })
      notify('Category image uploaded')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Upload failed.')
    } finally {
      setUploading(false)
    }
  }

  async function save(e: FormEvent) {
    e.preventDefault()
    if (!editing) return
    setSaving(true)
    setError('')
    try {
      const payload = {
        nameEn: editing.nameEn ?? '',
        nameBn: editing.nameBn ?? '',
        nameHi: editing.nameHi ?? '',
        slug: editing.slug ?? '',
        description: editing.description ?? '',
        imagePath: editing.imagePath ?? '',
        active: editing.active !== false,
        archived: Boolean(editing.archived),
        sortOrder: Number(editing.sortOrder ?? 0),
      }
      if (editing.id) {
        await adminFetch(supabase, `/api/admin/categories/${editing.id}`, {
          method: 'PATCH',
          body: JSON.stringify(payload),
        })
        notify('Category updated')
      } else {
        await adminFetch(supabase, '/api/admin/categories', {
          method: 'POST',
          body: JSON.stringify(payload),
        })
        notify('Category created')
      }
      setEditing(null)
      await onSaved()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save category.')
    } finally {
      setSaving(false)
    }
  }

  async function remove(id: string) {
    try {
      await adminFetch(supabase, `/api/admin/categories/${id}`, { method: 'DELETE' })
      notify('Category updated')
      await onSaved()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Delete failed.')
    }
  }

  return (
    <div className="form-card">
      <div className="panel-head">
        <h2>{<LocalizedText>{"Categories"}</LocalizedText>}</h2>
        <button
          type="button"
          className="btn primary"
          onClick={() => {
            setError('')
            setEditing({
              nameEn: '',
              nameBn: '',
              nameHi: '',
              slug: '',
              description: '',
              imagePath: '/fish/rohu.webp',
              active: true,
              archived: false,
              sortOrder: categories.length + 1,
            })
          }}
        >
          <Plus size={16} /> Add Category
        </button>
      </div>
      {error && (
        <p className="notice" role="alert">
          {error}
        </p>
      )}
      {editing && (
        <form className="form-card" style={{ marginBottom: 16 }} onSubmit={save}>
          <h3>{editing.id ? `Edit ${editing.nameEn}` : 'Create Category'}</h3>
          <div className="ops-form-grid">
            <label className="field">
              Category Name (English) *
              <input
                required
                value={editing.nameEn ?? ''}
                onChange={e => {
                  const nameEn = e.target.value
                  const autoSlug = nameEn
                    .toLowerCase()
                    .replace(/[^a-z0-9]+/g, '-')
                    .replace(/^-+|-+$/g, '')
                  setEditing({
                    ...editing,
                    nameEn,
                    slug: editing.id ? editing.slug : autoSlug,
                  })
                }}
              />
            </label>
            <label className="field">
              Bengali Name
              <input value={editing.nameBn ?? ''} onChange={e => setEditing({ ...editing, nameBn: e.target.value })} />
            </label>
            <label className="field">
              Hindi Name
              <input lang="hi" value={editing.nameHi ?? ''} onChange={e => setEditing({ ...editing, nameHi: e.target.value })} />
            </label>
            <label className="field">
              Slug *
              <input required value={editing.slug ?? ''} onChange={e => setEditing({ ...editing, slug: e.target.value })} />
            </label>
            <label className="field">
              Sort Order
              <input
                type="number"
                value={editing.sortOrder ?? 0}
                onChange={e => setEditing({ ...editing, sortOrder: Number(e.target.value) || 0 })}
              />
            </label>
          </div>
          <label className="field">
            Description
            <input
              value={editing.description ?? ''}
              onChange={e => setEditing({ ...editing, description: e.target.value })}
            />
          </label>
          <div className="field">
            <span>Category Image</span>
            <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
              <input
                style={{ flex: 1, minWidth: 200 }}
                value={editing.imagePath ?? ''}
                onChange={e => setEditing({ ...editing, imagePath: e.target.value })}
              />
              <label className="btn secondary" style={{ cursor: 'pointer' }}>
                <Upload size={16} /> {uploading ? <UploadProgress /> : 'Upload'}
                <input
                  type="file" disabled={uploading}
                  accept="image/webp,image/png,image/jpeg,image/avif"
                  hidden
                  onChange={e => {
                    const file = e.target.files?.[0]
                    if (file) void uploadImage(file)
                  }}
                />
              </label>
            </div>
            <div className="pills" style={{ marginTop: 8 }}>
              {STUDIO_FISH_IMAGES.map(path => (
                <button
                  type="button"
                  key={path}
                  className={editing.imagePath === path ? 'selected' : ''}
                  onClick={() => setEditing({ ...editing, imagePath: path })}
                >
                  {path.replace('/fish/', '').replace('.webp', '')}
                </button>
              ))}
            </div>
          </div>
          <label className="toggle">
            <input
              type="checkbox"
              checked={editing.active !== false}
              onChange={e => setEditing({ ...editing, active: e.target.checked })}
            />
            Active &amp; visible on website
          </label>
          <div className="form-actions">
            <button type="button" className="btn secondary" onClick={() => setEditing(null)}>
              {<LocalizedText>{"Cancel"}</LocalizedText>}
            </button>
            <button type="submit" className="btn primary" disabled={saving}>
              <BusyLabel busy={saving}>Save Category</BusyLabel>
            </button>
          </div>
        </form>
      )}
      <div className="table-scroller">
        <table>
          <thead>
            <tr>
              <th>Category</th>
              <th>Slug</th>
              <th>Products</th>
              <th>{<LocalizedText>{"Order"}</LocalizedText>}</th>
              <th>{<LocalizedText>{"Status"}</LocalizedText>}</th>
              <th>Actions</th>
            </tr>
          </thead>
          <tbody>
            {categories.map(cat => {
              const count = products.filter(p => p.categoryId === cat.id && !p.archived).length
              return (
                <tr key={cat.id}>
                  <td>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      <StoreImage
                        src={resolveProductImageSrc(cat.imagePath, cat.slug)}
                        alt=""
                        style={{ width: 38, height: 32, objectFit: 'cover', borderRadius: 6 }}
                      />
                      <div>
                        <strong>{cat.nameEn}</strong>
                        {cat.nameBn && <small>{cat.nameBn}</small>}
                      </div>
                    </div>
                  </td>
                  <td>{cat.slug}</td>
                  <td>{count}</td>
                  <td>{cat.sortOrder}</td>
                  <td>{cat.archived ? 'Archived' : cat.active ? 'Active' : 'Inactive'}</td>
                  <td>
                    <div className="delivery-row-actions">
                      <button type="button" className="btn secondary" onClick={() => setEditing(cat)}>
                        {<LocalizedText>{"Edit"}</LocalizedText>}
                      </button>
                      <button
                        type="button"
                        className="btn secondary"
                        onClick={async () => {
                          await adminFetch(supabase, `/api/admin/categories/${cat.id}`, {
                            method: 'PATCH',
                            body: JSON.stringify({ active: !cat.active }),
                          })
                          notify('Category visibility updated')
                          await onSaved()
                        }}
                      >
                        {cat.active ? 'Hide' : 'Show'}
                      </button>
                      <button type="button" className="btn secondary" onClick={() => void remove(cat.id)}>
                        <Trash2 size={14} />
                      </button>
                    </div>
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
        {!categories.length && <p className="table-empty">No categories created yet.</p>}
      </div>
    </div>
  )
}

export function InventoryPanel({
  supabase,
  products,
  onSaved,
  notify,
}: {
  supabase: SupabaseClient
  products: LiveProduct[]
  onSaved: () => Promise<void>
  notify: (msg: string) => void
}) {
  const [savingId, setSavingId] = useState('')
  const [error, setError] = useState('')

  const lowStockCount = products.filter(p => p.active && !p.archived && p.totalStockGrams < 2000).length

  async function saveVariantStock(variantId: string, availableQuantityGrams: number, active: boolean, expectedStock: number) {
    setSavingId(variantId)
    setError('')
    try {
      await adminFetch(supabase, '/api/admin/inventory', {
        method: 'POST',
        body: JSON.stringify({ variantId, availableQuantityGrams, active, expectedStock }),
      })
      notify('Stock updated')
      await onSaved()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Stock update failed.')
    } finally {
      setSavingId('')
    }
  }

  async function saveDailyPrice(productId: string, sellingRupees: number, purchaseRupees: number) {
    setSavingId(productId)
    setError('')
    try {
      await adminFetch(supabase, '/api/admin/inventory', {
        method: 'POST',
        body: JSON.stringify({
          productId,
          sellingPricePaise: Math.round(sellingRupees * 100),
          purchasePricePaise: Math.round(purchaseRupees * 100),
        }),
      })
      notify('Daily price saved')
      await onSaved()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Price update failed.')
    } finally {
      setSavingId('')
    }
  }

  return (
    <div className="form-card">
      <div className="panel-head">
        <h2>Inventory &amp; Daily Market Pricing</h2>
        <small>{lowStockCount} low-stock products (&lt; 2 kg)</small>
      </div>
      {error && (
        <p className="notice" role="alert">
          {error}
        </p>
      )}
      <div className="table-scroller">
        <table>
          <thead>
            <tr>
              <th>Product</th>
              <th>Daily Selling (₹/kg)</th>
              <th>Purchase (₹/kg)</th>
              <th>Variant Stock (g)</th>
              <th>Save</th>
            </tr>
          </thead>
          <tbody>
            {products
              .filter(p => !p.archived)
              .map(product => (
                <InventoryRow
                  key={product.id + ':' + product.variants.map(v => v.availableQuantityGrams).join(',')}
                  product={product}
                  saving={savingId === product.id}
                  savingVariantId={savingId}
                  onSavePrice={saveDailyPrice}
                  onSaveVariant={saveVariantStock}
                />
              ))}
          </tbody>
        </table>
        {!products.length && <p className="table-empty">Add products first to manage stock and daily pricing.</p>}
      </div>
    </div>
  )
}

function InventoryRow({
  product,
  saving,
  savingVariantId,
  onSavePrice,
  onSaveVariant,
}: {
  product: LiveProduct
  saving: boolean
  savingVariantId: string
  onSavePrice: (productId: string, sell: number, buy: number) => Promise<void>
  onSaveVariant: (variantId: string, grams: number, active: boolean, expectedStock: number) => Promise<void>
}) {
  const [sell, setSell] = useState((product.sellingPricePaise || 0) / 100)
  const [buy, setBuy] = useState((product.purchasePricePaise || 0) / 100)
  const [stockMap, setStockMap] = useState<Record<string, number>>(() =>
    Object.fromEntries(product.variants.map(v => [v.id, v.availableQuantityGrams]))
  )

  return (
    <tr>
      <td>
        <strong>{product.nameEn}</strong>
        <small>
          Total: {(product.totalStockGrams / 1000).toFixed(2)} kg · Effective: {formatInr(product.effectivePricePaise)}/kg
        </small>
      </td>
      <td>
        <input
          type="number"
          min="0"
          step="1"
          style={{ width: 96 }}
          value={sell}
          onChange={e => setSell(Number(e.target.value) || 0)}
        />
      </td>
      <td>
        <input
          type="number"
          min="0"
          step="1"
          style={{ width: 96 }}
          value={buy}
          onChange={e => setBuy(Number(e.target.value) || 0)}
        />
      </td>
      <td>
        {product.variants.map(v => (
          <div key={v.id} style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 4 }}>
            <small style={{ minWidth: 44 }}>{v.grams}g</small>
            <input
              type="number"
              min="0"
              step="250"
              style={{ width: 88 }}
              value={stockMap[v.id] ?? v.availableQuantityGrams}
              onChange={e => setStockMap({ ...stockMap, [v.id]: Math.max(0, Number(e.target.value) || 0) })}
            />
            <button
              type="button"
              className="btn secondary"
              disabled={savingVariantId === v.id}
              onClick={() => void onSaveVariant(v.id, stockMap[v.id] ?? v.availableQuantityGrams, v.active, v.availableQuantityGrams)}
            >
              Set
            </button>
          </div>
        ))}
        {!product.variants.length && <small>No variants defined</small>}
      </td>
      <td>
        <button
          type="button"
          className="btn primary"
          disabled={saving}
          onClick={() => void onSavePrice(product.id, sell, buy)}
        >
          <BusyLabel busy={saving}>Update Price</BusyLabel>
        </button>
      </td>
    </tr>
  )
}

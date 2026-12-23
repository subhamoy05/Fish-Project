'use client'
import { Text as LocalizedText } from '@/lib/i18n'

import { BusyLabel, ButtonLoader, DashboardSkeleton } from '@/components/loading'
import { useCallback, useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import type { SupabaseClient } from '@supabase/supabase-js'
import { Plus, Trash2 } from 'lucide-react'
import type { ComboPackRecord, LiveProduct } from '../../lib/platform-types'
import { adminFetch, formatInr } from './admin-types'

export function ComboPacksPanel({
  supabase,
  products,
  notify,
}: {
  supabase: SupabaseClient
  products: LiveProduct[]
  notify: (msg: string) => void
}) {
  const [combos, setCombos] = useState<ComboPackRecord[]>([])
  const [editing, setEditing] = useState<ComboPackRecord | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  const [saving,setSaving] = useState(false)
  const [removing,setRemoving] = useState('')
  const load = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const res = await adminFetch<{ combos: ComboPackRecord[] }>(supabase, '/api/admin/combos')
      setCombos(res.combos)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load combos.')
    } finally {
      setLoading(false)
    }
  }, [supabase])

  useEffect(() => {
    const t = setTimeout(() => {
      void load()
    }, 0)
    return () => clearTimeout(t)
  }, [load])

  async function save(e: FormEvent) {
    e.preventDefault()
    if (!editing || saving) return
    setSaving(true)
    setError('')
    try {
      const res = await adminFetch<{ combos: ComboPackRecord[] }>(supabase, '/api/admin/combos', {
        method: 'POST',
        body: JSON.stringify(editing),
      })
      setCombos(res.combos)
      setEditing(null)
      notify('Combo pack saved')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save combo pack.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <section className="form-card">
      <div className="panel-head">
        <h2>Configurable Fish Combo Packs</h2>
        <button
          type="button"
          className="btn primary"
          onClick={() =>
            setEditing({
              id: '',
              slug: '',
              nameEn: '',
              description: '',
              imagePath: '/fish/market.webp',
              items: products[0] ? [{ productId: products[0].id, productName: products[0].nameEn, grams: 500, quantity: 1 }] : [],
              regularPricePaise: 0,
              sellingPricePaise: 0,
              discountPercent: 0,
              active: false,
              featured: false,
            })
          }
        >
          <Plus size={16} /> New Combo Pack
        </button>
      </div>
      <p>Combos remain inactive until items, prices, and stock are configured.</p>
      {error && (
        <p className="notice" role="alert">
          {error}
        </p>
      )}
      {editing && (
        <form className="form-card" style={{ marginBottom: 16 }} onSubmit={save}>
          <div className="ops-form-grid">
            <label className="field">
              Combo Name *
              <input
                required
                value={editing.nameEn}
                onChange={e => setEditing({ ...editing, nameEn: e.target.value })}
              />
            </label>
            <label className="field">
              Selling Price (₹)
              <input
                type="number"
                min="0"
                value={editing.sellingPricePaise / 100}
                onChange={e =>
                  setEditing({ ...editing, sellingPricePaise: Math.round((Number(e.target.value) || 0) * 100) })
                }
              />
            </label>
            <label className="field">
              Regular Price (₹)
              <input
                type="number"
                min="0"
                value={editing.regularPricePaise / 100}
                onChange={e =>
                  setEditing({ ...editing, regularPricePaise: Math.round((Number(e.target.value) || 0) * 100) })
                }
              />
            </label>
            <label className="field">
              Discount (%)
              <input
                type="number"
                min="0"
                max="95"
                value={editing.discountPercent}
                onChange={e => setEditing({ ...editing, discountPercent: Number(e.target.value) || 0 })}
              />
            </label>
          </div>
          <label className="field">
            Description
            <input
              value={editing.description}
              onChange={e => setEditing({ ...editing, description: e.target.value })}
            />
          </label>
          <div className="field">
            <span>Included Fish Products</span>
            {editing.items.map((item, idx) => (
              <div key={idx} style={{ display: 'flex', gap: 8, marginBottom: 6, flexWrap: 'wrap' }}>
                <select
                  value={item.productId}
                  onChange={e => {
                    const prod = products.find(p => p.id === e.target.value)
                    const next = [...editing.items]
                    next[idx] = { ...item, productId: e.target.value, productName: prod?.nameEn }
                    setEditing({ ...editing, items: next })
                  }}
                >
                  {products.map(p => (
                    <option key={p.id} value={p.id}>
                      {p.nameEn} ({formatInr(p.effectivePricePaise)}/kg)
                    </option>
                  ))}
                </select>
                <input
                  type="number"
                  min="250"
                  step="250"
                  value={item.grams}
                  style={{ width: 90 }}
                  onChange={e => {
                    const next = [...editing.items]
                    next[idx] = { ...item, grams: Number(e.target.value) || 500 }
                    setEditing({ ...editing, items: next })
                  }}
                />
                <input
                  type="number"
                  min="1"
                  value={item.quantity}
                  style={{ width: 70 }}
                  onChange={e => {
                    const next = [...editing.items]
                    next[idx] = { ...item, quantity: Number(e.target.value) || 1 }
                    setEditing({ ...editing, items: next })
                  }}
                />
                <button
                  type="button"
                  className="btn secondary"
                  onClick={() =>
                    setEditing({ ...editing, items: editing.items.filter((_, i) => i !== idx) })
                  }
                >
                  {<LocalizedText>{"Remove"}</LocalizedText>}
                </button>
              </div>
            ))}
            <button
              type="button"
              className="btn secondary"
              onClick={() =>
                products[0] &&
                setEditing({
                  ...editing,
                  items: [
                    ...editing.items,
                    { productId: products[0].id, productName: products[0].nameEn, grams: 500, quantity: 1 },
                  ],
                })
              }
            >
              + Add Fish to Combo
            </button>
          </div>
          <label className="toggle">
            <input
              type="checkbox"
              checked={editing.active}
              onChange={e => setEditing({ ...editing, active: e.target.checked })}
            />
            Active (requires at least 1 product and price &gt; ₹0)
          </label>
          <div className="form-actions">
            <button type="button" className="btn secondary" onClick={() => setEditing(null)}>
              {<LocalizedText>{"Cancel"}</LocalizedText>}
            </button>
            <button type="submit" className="btn primary" disabled={saving}>
              <BusyLabel busy={saving}>Save Combo</BusyLabel>
            </button>
          </div>
        </form>
      )}
      {loading && !combos.length ? (
        <DashboardSkeleton orders />
      ) : (
        <div className="table-scroller">
          <table>
            <thead>
              <tr>
                <th>Combo Name</th>
                <th>Items</th>
                <th>Price</th>
                <th>{<LocalizedText>{"Status"}</LocalizedText>}</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {combos.map(c => (
                <tr key={c.id}>
                  <td>
                    <strong>{c.nameEn}</strong>
                    <small>{c.description}</small>
                  </td>
                  <td>{c.items.length} items</td>
                  <td>{c.sellingPricePaise > 0 ? formatInr(c.sellingPricePaise) : 'Not priced'}</td>
                  <td>{c.active ? 'Active' : 'Inactive (Draft)'}</td>
                  <td>
                    <div className="delivery-row-actions">
                      <button type="button" className="btn secondary" onClick={() => setEditing(c)}>
                        Configure
                      </button>
                      <button
                        type="button"
                        className="btn secondary"
                        disabled={!!removing}
                        onClick={async () => {
                          setRemoving(c.id)
                          setError("")
                          try {
                          const res = await adminFetch<{ combos: ComboPackRecord[] }>(
                            supabase,
                            `/api/admin/combos?id=${encodeURIComponent(c.id)}`,
                            { method: 'DELETE' }
                          )
                          setCombos(res.combos)
                          notify('Combo removed')
                          } catch {
                            setError('Could not confirm removal. Refresh to check.')
                          } finally {
                            setRemoving('')
                          }
                        }}
                      >
                        {removing === c.id ? <ButtonLoader /> : <Trash2 size={14} />}
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  )
}

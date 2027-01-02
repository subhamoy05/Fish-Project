import { importReport, maxBytes, parseProducts, validateProducts } from '@/lib/catalog-import'
import { isUuid } from '@/lib/approved-locality'
import { NextResponse } from 'next/server'
import { STAFF_ROLES, requireStaffRole, writeAuditLog } from '../../../../../lib/supabase-server'

export async function POST(request: Request) {
  const auth = await requireStaffRole(request, STAFF_ROLES)
  if (!auth.ok) return auth.response

  const invalid = (error: string) => NextResponse.json({ error }, { status: 400 })
  const reader = request.body?.getReader()
  if (!reader) return invalid('Missing payload.')
  const decoder = new TextDecoder('utf-8', { fatal: true })
  let size = 0,
    raw = ''
  let body
  try {
    while (true) {
      const { done, value } = await reader.read()
      if (done) break
      size += value.byteLength
      if (size > maxBytes * 2) {
        await reader.cancel()
        return invalid('Request too large.')
      }
      raw += decoder.decode(value, { stream: true })
    }
    body = JSON.parse(raw + decoder.decode())
  } catch {
    return invalid('Invalid request.')
  }

  if (body?.action === 'import_csv') {
    let total = 0
    const failure = (errors: string[], rollback = false, numbers?: number[]) =>
      NextResponse.json(importReport(total, errors, 0, rollback, numbers), { status: 400 })
    let result
    try {
      if (body.csv !== undefined && (typeof body.csv !== 'string' || Buffer.byteLength(body.csv) > maxBytes))
        return failure(['CSV must be at most 4 MiB.'])
      const rows = body.csv !== undefined ? parseProducts(body.csv) : body.rows
      if (!Array.isArray(rows)) return failure(['Supply CSV rows.'])
      total = rows.length
      result = validateProducts(rows)
    } catch (e) {
      const err = e as { lines?: number; records?: number; message?: string }
      if (err.lines && err.records !== undefined) {
        total = err.records + 1
        return failure(['Row ' + err.lines + ': Malformed CSV. Parsing stopped.'])
      }
      return failure(
        [
          err.lines
            ? 'Malformed CSV near line ' + err.lines
            : err.message?.startsWith('Use unique')
              ? err.message
              : 'Supply a valid CSV with 1 to 10,000 products.',
        ],
      )
    }
    if (result.errors.length) return failure(result.errors)
    const { data, error } = await auth.admin.rpc('import_catalog', { batch: result.batch, actor: auth.user.id })
    if (error) {
      console.error('Catalog import failed', error.code)
      return failure(['Import rolled back. Check SKU and slug conflicts.'], true, result.numbers)
    }
    await writeAuditLog(auth.admin, auth.user.id, 'products.csv_import', 'products', null, { imported: total })
    return NextResponse.json(importReport(total, [], data))
  }

  const ids: unknown = body?.productIds
  if (
    !Array.isArray(ids) ||
    !ids.length ||
    !ids.every((id) => isUuid(id) && id === id.trim()) ||
    new Set(ids.map((id) => id.toLowerCase())).size !== ids.length
  )
    return invalid('Select unique valid products.')
  if (body.action === 'activate' || body.action === 'deactivate') {
    const active = body.action === 'activate'
    const { error } = await auth.admin
      .from('products')
      .update({ active, updated_at: new Date().toISOString() })
      .in('id', ids)
    if (error) return NextResponse.json({ error: 'Product update failed.' }, { status: 400 })
    await writeAuditLog(auth.admin, auth.user.id, `products.bulk_${body.action}`, 'products', null, { ids })
    return NextResponse.json({ updated: ids.length })
  }

  const price = body.action === 'adjust_price_percent'
  if (!price && body.action !== 'set_stock') return invalid('Unsupported action.')
  const pct = price ? body.percent : null
  const stock = price ? null : body.stockGrams
  if (price && (!Number.isFinite(pct) || !/^-?\d+(?:\.\d{1,2})?$/.test(String(pct)) || pct <= -90 || pct > 500))
    return invalid('Enter a percentage above -90 and up to 500 with at most two decimal places.')
  if (!price && (!Number.isInteger(stock) || stock < 0 || stock > 2147483647))
    return invalid('Enter non-negative whole grams.')
  const { data, error } = await auth.admin.rpc('bulk_catalog', { ids, actor: auth.user.id, pct, stock })
  if (error) {
    console.error('Bulk catalog update failed', error.code)
    return invalid(
      price
        ? 'No changes saved. Check product IDs and positive current and resulting prices.'
        : 'No changes saved. Check products and variants.',
    )
  }
  await writeAuditLog(
    auth.admin,
    auth.user.id,
    price ? 'products.bulk_price_adjust' : 'products.bulk_stock',
    price ? 'daily_prices' : 'product_variants',
    null,
    { ids, pct, stock },
  )
  return NextResponse.json({ updated: data })
}

import { parse } from 'csv-parse/sync'

export const maxBytes = 4 * 1024 * 1024
const maxRows = 10000

export function paise(value: unknown, allowZero = false) {
  if (typeof value !== 'string' && typeof value !== 'number') return null
  const match = /^(\d{1,8})(?:\.(\d{1,2}))?$/.exec(String(value).trim())
  if (!match) return null
  const amount = Number(match[1]) * 100 + Number((match[2] ?? '').padEnd(2, '0'))
  return amount <= 2147483647 && (allowZero || amount > 0) ? amount : null
}

const rowNumbers = new WeakMap<object, number>()

export function parseProducts(csv: string) {
  const columns: Record<string, string> = {
    sku: 'sku',
    slug: 'slug',
    'english name': 'nameEn',
    'bengali name': 'nameBn',
    'selling inr/kg': 'sellingPriceRupees',
    'purchase inr/kg': 'purchasePriceRupees',
    active: 'active',
  }
  let count = 0
  return parse(csv, {
    bom: true,
    skip_empty_lines: true,
    max_record_size: 16384,
    columns(headers: string[]) {
      const keys = headers.map((h) => h.trim().toLowerCase())
      if (
        keys.length > 64 ||
        keys.includes('') ||
        new Set(keys).size !== keys.length ||
        !['sku', 'english name', 'selling inr/kg'].every((k) => keys.includes(k))
      )
        throw Error('Use unique headers including SKU, English Name and Selling INR/kg.')
      return keys.map((k) => (Object.hasOwn(columns, k) ? columns[k] : false))
    },
    on_record(record, context) {
      if (record && typeof record === 'object') rowNumbers.set(record, context.lines)
      if (++count > maxRows) throw Error('Import at most 10,000 products per file.')
      return record
    },
  }) as unknown[]
}

export function validateProducts(rows: unknown[]) {
  const errors: string[] = []
  const numbers: number[] = []
  const batch = []
  const skus = new Set<string>(),
    slugs = new Set<string>()
  const clean = (x: unknown) => (typeof x === 'string' ? x.trim() : '')
  if (!rows.length || rows.length > maxRows) throw Error('Supply 1 to 10,000 products.')
  for (const [index, value] of rows.entries()) {
    const r = (value ?? {}) as Record<string, unknown>
    const sku = clean(r.sku),
      en = clean(r.nameEn)
    const slug = (clean(r.slug) || en).toLowerCase().replace(/[^a-z0-9]+/g, '-')
    const sell = paise(r.sellingPriceRupees)
    const buy = r.purchasePriceRupees === undefined ? undefined : paise(r.purchasePriceRupees, true)
    const active = r.active === undefined ? 'true' : String(r.active).trim().toLowerCase()
    const number = rowNumbers.get(r) ?? index + 2
    numbers.push(number)
    const row = 'Row ' + number + ': '
    if (!sku || !en || !/[a-z0-9]/.test(slug)) errors.push(row + 'Missing SKU, English name or usable slug.')
    else if (skus.has(sku.toLowerCase()) || slugs.has(slug)) errors.push(row + 'Duplicate SKU or slug.')
    else if (!sell || buy === null)
      errors.push(
        row + 'Enter a positive selling price and non-negative purchase price with at most two decimal places.',
      )
    else if (!['true', 'false'].includes(active)) errors.push(row + 'Active must be true or false.')
    else batch.push({ sku, slug, name: { en, bn: clean(r.nameBn) }, sell, buy, active: active === 'true' })
    skus.add(sku.toLowerCase())
    slugs.add(slug)
  }
  return { errors, batch, numbers }
}

/** Catalog writes are atomic. Valid rows blocked by validation are skipped. */
export function importReport(total: number, messages: string[], updated = 0, rollback = false, numbers: number[] = []) {
  const errors = messages.map(message => {
    const match = /^Row (\d+): (.*)$/.exec(message)
    return match ? { row: Number(match[1]), reason: match[2] } : { row: null, reason: message }
  })
  const failures = rollback
    ? Array.from({ length: total }, (_, i) => ({ row: numbers[i] ?? i + 2, reason: messages[0] }))
    : errors
  const failed = failures.filter(e => e.row !== null).length
  const imported = messages.length ? 0 : total
  const skipped = total - failed - imported
  return {
    total, imported, updated, failed, skipped,
    totalRows: total, successCount: imported, failedCount: failed, skippedCount: skipped,
    status: messages.length ? 'failed' : 'success',
    errors: failures,
    ...(messages.length && {
      error: 'Imported 0 of ' + total + '. Failed ' + failed + ', skipped ' + skipped + '. ' +
        messages.slice(0, 5).join(' ') + (messages.length > 5 ? ' More errors: ' + (messages.length - 5) : ''),
    }),
  }
}

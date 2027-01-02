type Locality = { id: string; zoneId: string; name: string; aliases?: string[]; active: boolean; archived?: boolean }

const normalize = (value: string) => value.trim().normalize('NFC').toLocaleLowerCase().replace(/\s+/g, ' ')
export const isUuid = (value?: string | null): value is string =>
  typeof value === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value.trim())

// A saved postal locality may predate the approved-locality ID. Only resolve
// an unambiguous configured name or alias within the already validated zone.
export function resolveApprovedLocality<T extends Locality>(
  localities: T[], zoneId: string, id?: string | null, name?: string | null, pin?: string | null,
): T | undefined {
  if ((id != null && typeof id !== 'string') || (name != null && typeof name !== 'string')) return undefined
  const candidates = localities.filter(l => l.zoneId === zoneId && l.active && !l.archived)
  const cleanId = id?.trim()
  if (id != null && !cleanId) return undefined
  if (cleanId) {
    const exact = candidates.find(l => l.id === cleanId)
    if (exact) return exact
    // Never reinterpret an explicit inactive or cross-zone ID as a name.
    if (localities.some(l => l.id === cleanId) || !name?.trim()) return undefined
    const slug = normalize(name).replace(/\s+/g, '-')
    const legacy = cleanId === zoneId + ':' + slug || cleanId === 'zone:' + slug ||
      ((!pin || cleanId.endsWith('-' + pin)) && cleanId.slice(0,-7) === slug && /^-\d{6}$/.test(cleanId.slice(-7)))
    if (!legacy) return undefined
  }
  if (!name?.trim()) return undefined
  const key = normalize(name)
  const matches = candidates.filter(l => [l.name, ...(l.aliases ?? [])].some(n => normalize(n) === key))
  return matches.length === 1 ? matches[0] : undefined
}

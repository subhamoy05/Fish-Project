type Locality = { id: string; zoneId: string; name: string; aliases?: string[]; active: boolean; archived?: boolean }

const normalize = (value: string) => value.trim().normalize('NFC').toLocaleLowerCase().replace(/\s+/g, ' ')

// A saved postal locality may predate the approved-locality ID. Only resolve
// an unambiguous configured name or alias within the already validated zone.
export function resolveApprovedLocality<T extends Locality>(
  localities: T[], zoneId: string, id?: string | null, name?: string | null,
): T | undefined {
  const candidates = localities.filter(l => l.zoneId === zoneId && l.active && !l.archived)
  if (id) return candidates.find(l => l.id === id)
  if (!name?.trim()) return undefined
  const key = normalize(name)
  const matches = candidates.filter(l => [l.name, ...(l.aliases ?? [])].some(n => normalize(n) === key))
  return matches.length === 1 ? matches[0] : undefined
}

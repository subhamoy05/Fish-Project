function validPosition(lat: number, lng: number) {
  return Number.isFinite(lat) && Number.isFinite(lng) && lat >= -90 && lat <= 90 && lng >= -180 && lng <= 180
}

export type PostalAddress = {
  road?: string
  locality?: string
  municipality?: string
  pin?: string
  houseNumber?: string
  landmark?: string
  state?: string
}

export function postalAddress(address: Record<string, unknown> = {}): PostalAddress {
  const first = (...keys: string[]) => keys.map(key => address[key]).find(
    value => typeof value === 'string' && value.trim()
  ) as string | undefined
  return {
    road: first('road', 'pedestrian', 'residential', 'footway'),
    locality: first('neighbourhood', 'suburb', 'quarter', 'village', 'town', 'city_district'),
    municipality: first('municipality', 'city', 'town', 'county'),
    pin: first('postcode')?.match(/\b\d{6}\b/)?.[0],
    houseNumber: first('house_number'),
    state: first('state'),
  }
}

export function supportedPins(zone: { pin: string; supportedPins?: string[] }): string[] {
  return [...new Set([zone.pin, ...(zone.supportedPins ?? [])].filter(pin => /^\d{6}$/.test(pin)))]
}

export function isPostalPin(pin: unknown): pin is string {
  return typeof pin === 'string' && /^\d{6}$/.test(pin)
}

export function expandLocalityQuery(query: string, entries: Array<{ name: string; aliases?: string[] }>) {
  const normalize = (s: string) => s.trim().normalize('NFC').toLocaleLowerCase()
  const key = normalize(query)
  const matches = entries.filter(entry => [entry.name, ...(entry.aliases ?? [])].some(a => normalize(a) === key))
  const names = [...new Set(matches.map(entry => entry.name))]
  return names.length === 1 ? names[0] : query
}

const alphabet = '23456789CFGHJMPQRVWX'
const resolutions = [20, 1, 0.05, 0.0025, 0.000125]

function referencePrefix(lat: number, lng: number, length: number) {
  let y = Math.min(lat, 90 - 1e-12) + 90
  let x = ((lng + 180) % 360 + 360) % 360
  let result = ''
  for (const resolution of resolutions) {
    const a = Math.floor(y / resolution), b = Math.floor(x / resolution)
    result += alphabet[a] + alphabet[b]
    y -= a * resolution
    x -= b * resolution
    if (result.length === length) return result
  }
  return result
}

// OLC pair and grid sections use latitude first. Short codes require an explicit reference.
export function decodePlusCode(input: string, reference?: { lat: number; lng: number }) {
  let code = input.trim().toUpperCase()
  if (!/^[23456789CFGHJMPQRVWX0]+\+[23456789CFGHJMPQRVWX]*$/.test(code)) return null
  const separator = code.indexOf('+')
  if (separator > 8 || separator % 2 || code.length - separator === 2) return null
  const short = separator < 8
  if (short) {
    if (!reference || !validPosition(reference.lat, reference.lng) || code.includes('0')) return null
    code = referencePrefix(reference.lat, reference.lng, 8 - separator) + code
  }
  const raw = code.replace('+', '')
  if (raw.length < 2 || raw.length > 15 || (raw.length < 10 && raw.length % 2)) return null
  const zero = raw.indexOf('0')
  if (zero >= 0 && (zero < 2 || zero % 2 || zero >= 8 || !/^0+$/.test(raw.slice(zero)) || code.length !== 9)) return null
  const digits = raw.replace(/0+$/, '')
  let lat = -90, lng = -180, latSize = 20, lngSize = 20
  const pairs = Math.min(digits.length, 10)
  for (let i = 0; i < pairs; i += 2) {
    const a = alphabet.indexOf(digits[i]), b = alphabet.indexOf(digits[i + 1])
    if (a < 0 || b < 0) return null
    latSize = lngSize = resolutions[i / 2]
    lat += a * latSize
    lng += b * lngSize
  }
  for (let i = 10; i < digits.length; i++) {
    const n = alphabet.indexOf(digits[i])
    latSize /= 5
    lngSize /= 4
    lat += Math.floor(n / 4) * latSize
    lng += (n % 4) * lngSize
  }
  lat += latSize / 2
  lng += lngSize / 2
  if (!validPosition(lat, lng)) return null
  if (short && reference) {
    const resolution = 20 ** (2 - (8 - separator) / 2)
    if (reference.lat - lat > resolution / 2 && lat + resolution < 90) lat += resolution
    else if (lat - reference.lat > resolution / 2 && lat - resolution > -90) lat -= resolution
    if (reference.lng - lng > resolution / 2) lng += resolution
    else if (lng - reference.lng > resolution / 2) lng -= resolution
    lng = ((lng + 180) % 360 + 360) % 360 - 180
  }
  return { lat, lng }
}

// GeoJSON uses longitude first. Reverse results describe the selected point without moving it.
export function geoapifyPlace(value: unknown, selected?: { lat: number; lng: number }) {
  if (!value || typeof value !== 'object') return null
  const feature = value as { geometry?: { coordinates?: unknown }; properties?: Record<string, unknown> }
  const p = feature.properties
  const coordinates = feature.geometry?.coordinates
  if (!p || !Array.isArray(coordinates)) return null
  const lng = selected?.lng ?? coordinates[0], lat = selected?.lat ?? coordinates[1]
  if (typeof lat !== 'number' || typeof lng !== 'number' || !validPosition(lat, lng)) return null
  const text = (...keys: string[]) => keys.map(k => p[k]).find(v => typeof v === 'string' && v.trim()) as string | undefined
  const address = {
    road: text('street'), locality: text('suburb', 'neighbourhood', 'district', 'town', 'village'),
    municipality: text('city', 'municipality', 'county'), pin: text('postcode')?.match(/\b\d{6}\b/)?.[0],
    houseNumber: text('housenumber'), state: text('state'),
  }
  const name = text('formatted')
  return name ? { name, lat, lng, address, approximate: !selected } : null
}

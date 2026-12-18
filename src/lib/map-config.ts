export const MAP_TILE_URL =
  process.env.NEXT_PUBLIC_MAP_TILE_URL?.trim() ||
  'https://tile.openstreetmap.org/{z}/{x}/{y}.png'

export const MAP_TILE_ATTRIBUTION =
  process.env.NEXT_PUBLIC_MAP_TILE_ATTRIBUTION?.trim() ||
  '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'

// Default center covering Sodepur, Agarpara, Kamarhati, and Belgharia (North 24 Parganas / Kolkata)
export const DEFAULT_MAP_CENTER: [number, number] = [22.685, 88.378]
export const DEFAULT_MAP_ZOOM = 13

export type GeoJsonPolygon = {
  type: 'Polygon'
  coordinates: number[][][]
}

export function isValidCoordinates(
  latitude: unknown,
  longitude: unknown
): latitude is number {
  return (
    typeof latitude === 'number' &&
    typeof longitude === 'number' &&
    Number.isFinite(latitude) &&
    Number.isFinite(longitude) &&
    latitude >= -90 &&
    latitude <= 90 &&
    longitude >= -180 &&
    longitude <= 180
  )
}

/**
 * Ray-casting point-in-polygon check for GeoJSON Polygon (coordinates[0] is [lng, lat][]).
 */
export function isValidPolygon(value: unknown): value is GeoJsonPolygon {
  if (!value || typeof value !== 'object' || !('type' in value) || value.type !== 'Polygon' || !('coordinates' in value)) return false
  const rings=value.coordinates
  return Array.isArray(rings) && rings.length > 0 && rings.length <= 64 && rings.every(ring =>
    Array.isArray(ring) && ring.length >= 4 && ring.length <= 4096 &&
    ring.every(point=>Array.isArray(point) && point.length===2 && isValidCoordinates(point[1],point[0])) &&
    ring[0][0]===ring.at(-1)[0] && ring[0][1]===ring.at(-1)[1] &&
    new Set(ring.map(point=>point.join(','))).size >= 3)
}

export function isPointInGeoJsonPolygon(latitude:number, longitude:number, polygon?:GeoJsonPolygon|null) {
  if (!isValidCoordinates(latitude,longitude) || !isValidPolygon(polygon)) return false
  function withinRing(ring:number[][]) {
    let inside=false
    for (let i=1;i<ring.length;i++) {
      const [x,y]=ring[i-1], [nextX,nextY]=ring[i]
      if ((y>latitude)!==(nextY>latitude) && longitude<(nextX-x)*(latitude-y)/(nextY-y)+x) inside=!inside
    }
    return inside
  }
  return withinRing(polygon.coordinates[0]) && !polygon.coordinates.slice(1).some(withinRing)
}

/**
 * Approximate straight-line (aerial) distance in kilometers using Haversine formula.
 * Never present as driving route distance.
 */
export function haversineDistanceKm(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number
): number {
  const R = 6371
  const toRad = (deg: number) => (deg * Math.PI) / 180
  const dLat = toRad(lat2 - lat1)
  const dLng = toRad(lng2 - lng1)
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a))
}

/**
 * Opens free Google Maps turn-by-turn navigation without requiring any API key.
 * Falls back to address query if coordinates are unavailable.
 */
export function startNavigation(
  latitude?: number | null,
  longitude?: number | null,
  fallbackAddress?: string
) {
  if (isValidCoordinates(latitude, longitude)) {
    const destination = encodeURIComponent(`${latitude},${longitude}`)
    const navigationUrl =
      `https://www.google.com/maps/dir/?api=1` +
      `&destination=${destination}` +
      `&travelmode=driving` +
      `&dir_action=navigate`

    window.open(navigationUrl, '_blank', 'noopener,noreferrer')
    return
  }

  if (fallbackAddress && fallbackAddress.trim()) {
    const destination = encodeURIComponent(fallbackAddress.trim())
    const fallbackUrl =
      `https://www.google.com/maps/dir/?api=1` +
      `&destination=${destination}` +
      `&travelmode=driving`

    window.open(fallbackUrl, '_blank', 'noopener,noreferrer')
    return
  }

  throw new Error('Invalid delivery coordinates')
}

export const MAP_TILE_URL =
  process.env.NEXT_PUBLIC_MAP_TILE_URL?.trim() ||
  'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png'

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
export function isPointInGeoJsonPolygon(
  latitude: number,
  longitude: number,
  polygon?: GeoJsonPolygon | null
): boolean {
  if (!polygon || polygon.type !== 'Polygon' || !Array.isArray(polygon.coordinates) || !polygon.coordinates[0]) {
    return false
  }
  const ring = polygon.coordinates[0]
  if (ring.length < 3) return false

  let inside = false
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const xi = ring[i][0] // lng
    const yi = ring[i][1] // lat
    const xj = ring[j][0] // lng
    const yj = ring[j][1] // lat

    const intersect =
      yi > latitude !== yj > latitude &&
      longitude < ((xj - xi) * (latitude - yi)) / (yj - yi + 0.0) + xi
    if (intersect) inside = !inside
  }
  return inside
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

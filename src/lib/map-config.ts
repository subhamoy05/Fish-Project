import booleanPointInPolygon from '@turf/boolean-point-in-polygon'
import { point, polygon as turfPolygon } from '@turf/helpers'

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
  return booleanPointInPolygon(point([longitude, latitude]), turfPolygon(polygon.coordinates))
}

/**
 * Open the device's navigation handler on mobile and OpenStreetMap on desktop.
 */
export function startNavigation(
  latitude?: number | null,
  longitude?: number | null,
  fallbackAddress?: string
) {
  if (isValidCoordinates(latitude, longitude)) {
    const agent = typeof navigator === 'undefined' ? '' : navigator.userAgent
    const navigationUrl = /Android/i.test(agent)
      ? `geo:${latitude},${longitude}?q=${latitude},${longitude}`
      : /iPhone|iPad/i.test(agent)
        ? `https://maps.apple.com/?daddr=${latitude},${longitude}`
        : `https://www.openstreetmap.org/?mlat=${latitude}&mlon=${longitude}#map=17/${latitude}/${longitude}`

    window.open(navigationUrl, '_blank', 'noopener,noreferrer')
    return
  }

  if (fallbackAddress && fallbackAddress.trim()) {
    const destination = encodeURIComponent(fallbackAddress.trim())
    const fallbackUrl = `https://www.openstreetmap.org/search?query=${destination}`

    window.open(fallbackUrl, '_blank', 'noopener,noreferrer')
    return
  }

  throw new Error('Invalid delivery coordinates')
}

import booleanPointInPolygon from '@turf/boolean-point-in-polygon'
import { point } from '@turf/helpers'

export const MAP_TILE_ATTRIBUTION = '&copy; <a href="https://www.geoapify.com/">Geoapify</a> | &copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors | <a href="https://openmaptiles.org/">OpenMapTiles</a>'
// Tiles are requested through the quota-controlled same-origin gateway.
export const MAP_TILE_URL = '/api/maps/tiles/{z}/{x}/{y}'

// Default center covering Sodepur, Agarpara, Kamarhati, and Belgharia (North 24 Parganas / Kolkata)
export const DEFAULT_MAP_CENTER: [number, number] = [22.685, 88.378]
export const DEFAULT_MAP_ZOOM = 13

export type GeoJsonPolygon = {
  type: 'Polygon'
  coordinates: number[][][]
}
export type GeoJsonArea = GeoJsonPolygon | {
  type: 'MultiPolygon'
  coordinates: number[][][][]
}

// GeoJSON always stores longitude first. Coordinates remain longitude-first in storage.
export function areaPolygons(area: GeoJsonArea): number[][][][] {
  return area.type === 'Polygon' ? [area.coordinates] : area.coordinates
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

function cross(a: number[], b: number[], c: number[]) {
  return (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])
}

function segmentsMeet(a: number[], b: number[], c: number[], d: number[]) {
  if (Math.max(a[0], b[0]) < Math.min(c[0], d[0]) || Math.max(c[0], d[0]) < Math.min(a[0], b[0]) ||
      Math.max(a[1], b[1]) < Math.min(c[1], d[1]) || Math.max(c[1], d[1]) < Math.min(a[1], b[1])) return false
  return cross(a, b, c) * cross(a, b, d) <= 0 && cross(c, d, a) * cross(c, d, b) <= 0
}

const validity = new WeakMap<object, boolean>()
export function isValidPolygon(value: unknown): value is GeoJsonArea {
  if (!value || typeof value !== 'object' || !('type' in value) || !('coordinates' in value) ||
      (value.type !== 'Polygon' && value.type !== 'MultiPolygon')) return false
  const cached = validity.get(value)
  if (cached !== undefined) return cached
  const type = value.type
  const coordinates = value.coordinates
  function validate() {
    const parts: unknown = type === 'Polygon' ? [coordinates] : coordinates
    if (!Array.isArray(parts) || !parts.length || parts.length > 128) return false
    let vertices = 0
    for (const rings of parts) {
      if (!Array.isArray(rings) || !rings.length || rings.length > 64) return false
      for (const ring of rings) {
        if (!Array.isArray(ring) || ring.length < 4 || ring.length > 4096 ||
          !ring.every(p => Array.isArray(p) && (p.length === 2 || p.length === 3 && Number.isFinite(p[2])) &&
            isValidCoordinates(p[1], p[0]))) return false
        vertices += ring.length
        if (vertices > 8192) return false
        const end = ring.at(-1)
        if (ring[0][0] !== end[0] || ring[0][1] !== end[1]) return false
        let signedArea = 0
        for (let i = 0; i < ring.length - 1; i++) {
          if (ring[i][0] === ring[i + 1][0] && ring[i][1] === ring[i + 1][1]) return false
          signedArea += cross(ring[0], ring[i], ring[i + 1])
          for (let j = i + 2; j < ring.length - 1; j++) {
            if (i === 0 && j === ring.length - 2) continue
            if (segmentsMeet(ring[i], ring[i + 1], ring[j], ring[j + 1])) return false
          }
        }
        if (!signedArea) return false
      }
      for (let i = 1; i < rings.length; i++) {
        if (!booleanPointInPolygon(point(rings[i][0].slice(0, 2)), { type: 'Polygon', coordinates: [rings[0]] }, { ignoreBoundary: true })) return false
        for (let j = 0; j < i; j++) {
          for (let a = 1; a < rings[i].length; a++) for (let b = 1; b < rings[j].length; b++) {
            if (segmentsMeet(rings[i][a - 1], rings[i][a], rings[j][b - 1], rings[j][b])) return false
          }
          if (j > 0 && (booleanPointInPolygon(point(rings[i][0].slice(0, 2)), { type: 'Polygon', coordinates: [rings[j]] }) ||
            booleanPointInPolygon(point(rings[j][0].slice(0, 2)), { type: 'Polygon', coordinates: [rings[i]] }))) return false
        }
      }
    }
    // MultiPolygon interiors must not overlap. A single shared vertex is allowed.
    for (let i = 0; i < parts.length; i++) for (let j = 0; j < i; j++) {
      const a: number[][][] = parts[i], b: number[][][] = parts[j]
      const ga = { type: 'Polygon' as const, coordinates: a }, gb = { type: 'Polygon' as const, coordinates: b }
      if (a[0].slice(0, -1).some(p => booleanPointInPolygon(point(p.slice(0, 2)), gb, { ignoreBoundary: true })) ||
          b[0].slice(0, -1).some(p => booleanPointInPolygon(point(p.slice(0, 2)), ga, { ignoreBoundary: true }))) return false
      for (const ra of a) for (const rb of b) for (let x = 1; x < ra.length; x++) for (let y = 1; y < rb.length; y++) {
        const p = ra[x - 1], q = ra[x], r = rb[y - 1], s = rb[y]
        const c1 = cross(p, q, r), c2 = cross(p, q, s), c3 = cross(r, s, p), c4 = cross(r, s, q)
        if (c1 * c2 < 0 && c3 * c4 < 0) return false
        if (c1 === 0 && c2 === 0 && c3 === 0 && c4 === 0) {
          const axis = Math.abs(q[0] - p[0]) >= Math.abs(q[1] - p[1]) ? 0 : 1
          if (Math.min(Math.max(p[axis], q[axis]), Math.max(r[axis], s[axis])) >
              Math.max(Math.min(p[axis], q[axis]), Math.min(r[axis], s[axis]))) return false
        }
      }
    }
    return true
  }
  const valid = validate()
  validity.set(value, valid)
  return valid
}

export function isPointInGeoJsonPolygon(latitude:number, longitude:number, polygon?:GeoJsonArea|null) {
  if (!isValidCoordinates(latitude,longitude) || !isValidPolygon(polygon)) return false
  return booleanPointInPolygon(point([longitude, latitude]), polygon, { ignoreBoundary: false })
}

export function matchingDeliveryZones<T extends { active: boolean; archived?: boolean; boundaryGeometry?: GeoJsonArea | null }>(
  latitude: number, longitude: number, zones: T[]
): T[] {
  return zones.filter(z => z.active && !z.archived && isPointInGeoJsonPolygon(latitude, longitude, z.boundaryGeometry))
}

// Advisory only. Distance to each ring segment in a local metre projection.
export function nearAreaBoundary(latitude: number, longitude: number, area: GeoJsonArea, metres = 100) {
  if (!isValidCoordinates(latitude, longitude) || !isValidPolygon(area)) return false
  const scaleX = 111320 * Math.cos(latitude * Math.PI / 180)
  const scaleY = 111320
  for (const rings of areaPolygons(area)) for (const ring of rings) for (let i = 1; i < ring.length; i++) {
    const ax = (ring[i - 1][0] - longitude) * scaleX, ay = (ring[i - 1][1] - latitude) * scaleY
    const bx = (ring[i][0] - longitude) * scaleX, by = (ring[i][1] - latitude) * scaleY
    const dx = bx - ax, dy = by - ay
    const t = Math.max(0, Math.min(1, -(ax * dx + ay * dy) / (dx * dx + dy * dy || 1)))
    if (Math.hypot(ax + t * dx, ay + t * dy) <= metres) return true
  }
  return false
}

// Open an authorized destination in the device navigation app or Geoapify Maps.
export function startNavigation(latitude?: number | null, longitude?: number | null, fallbackAddress?: string) {
  if (!isValidCoordinates(latitude, longitude)) {
    if (!fallbackAddress?.trim()) throw new Error('Invalid delivery coordinates')
    window.open('https://www.openstreetmap.org/search?query=' + encodeURIComponent(fallbackAddress.trim()), '_blank', 'noopener,noreferrer')
    return
  }
  const agent = typeof navigator === 'undefined' ? '' : navigator.userAgent
  const url = /Android/i.test(agent) ? `geo:${latitude},${longitude}?q=${latitude},${longitude}`
    : /iPhone|iPad/i.test(agent) ? `https://maps.apple.com/?daddr=${latitude},${longitude}`
    : `https://www.openstreetmap.org/?mlat=${latitude}&mlon=${longitude}#map=17/${latitude}/${longitude}`
  window.open(url, '_blank', 'noopener,noreferrer')
}

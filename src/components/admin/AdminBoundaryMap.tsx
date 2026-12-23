'use client'

import { useEffect, useMemo, useState } from 'react'
import LeafletMap from '../map/LeafletMap'
import {
  areaPolygons, isPointInGeoJsonPolygon, isValidCoordinates, isValidPolygon,
  DEFAULT_MAP_CENTER, DEFAULT_MAP_ZOOM, type GeoJsonArea,
} from '../../lib/map-config'
import type { ServiceAreaRecord } from '../../lib/platform-types'
import { supabaseBrowser } from '../../lib/supabase-browser'

type Props = {
  zoneName: string
  zoneId?: string
  zoneActive?: boolean
  zones?: ServiceAreaRecord[]
  initialPolygon?: GeoJsonArea | null
  onSavePolygon: (polygon: GeoJsonArea | null) => void
}

export default function AdminBoundaryMap({ zoneName, zoneId, zoneActive = true, zones = [], initialPolygon, onSavePolygon }: Props) {
  // Keep editable rings in GeoJSON order. Map rendering uses converted positions.
  const [parts, setParts] = useState<number[][][][]>(() => isValidPolygon(initialPolygon)
    ? areaPolygons(initialPolygon).map(rings => rings.map(ring => ring.slice(0, -1).map(p => [...p]))) : [[[]]])
  const [multi, setMulti] = useState(initialPolygon?.type === 'MultiPolygon')
  const [part, setPart] = useState(0)
  const [ring, setRing] = useState(0)
  const [error, setError] = useState(() => initialPolygon && !isValidPolygon(initialPolygon)
    ? 'The stored boundary is invalid. Draw and save a corrected boundary.' : '')
  const [lat, setLat] = useState('')
  const [lng, setLng] = useState('')
  const [tested, setTested] = useState<{ lat: number; lng: number } | null>(null)
  const [inspection, setInspection] = useState('')
  const [inspecting, setInspecting] = useState(false)

  async function inspectGeocoder() {
    if (!tested || inspecting) return
    setInspecting(true)
    setInspection('')
    try {
      const session = (await supabaseBrowser()?.auth.getSession())?.data.session
      if (!session) throw Error('Sign in again to inspect geocoding.')
      const response = await fetch('/api/maps/geocode', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session.access_token}` },
        body: JSON.stringify({ ...tested, inspect: true }),
      })
      if (!response.ok) throw Error('Geocoder unavailable or rate limited. Try again later.')
      const data = await response.json()
      setInspection(JSON.stringify(data.raw, null, 2))
    } catch (error) {
      setInspection(error instanceof Error ? error.message : 'Unable to inspect geocoding.')
    } finally { setInspecting(false) }
  }

  const draft = useMemo((): GeoJsonArea | null => {
    if (parts.some(rings => rings.some(points => points.length < 3))) return null
    const closed = parts.map(rings => rings.map(points => [...points, [...points[0]]]))
    return multi || parts.length > 1 ? { type: 'MultiPolygon', coordinates: closed } : { type: 'Polygon', coordinates: closed[0] }
  }, [parts, multi])
  const valid = isValidPolygon(draft)
  function updateRing(change: (points: number[][]) => number[][]) {
    setParts(previous => previous.map((rings, p) => p === part
      ? rings.map((points, r) => r === ring ? change(points) : points) : rings))
    setError('')
  }
  function save() {
    if (!valid || !draft) { setError('Each ring must be closed, have at least three distinct vertices and have no crossings.'); return }
    onSavePolygon(draft); setError('')
  }
  const center = parts[0]?.[0]?.[0]
  const testMatches = tested ? zones.filter(z => z.id !== zoneId && z.active && !z.archived &&
    isPointInGeoJsonPolygon(tested.lat, tested.lng, z.boundaryGeometry)).map(z => z.name) : []
  const inDraft = !!tested && valid && isPointInGeoJsonPolygon(tested.lat, tested.lng, draft)
  return <div className="space-y-3 rounded-xl border border-slate-200 bg-white p-4 text-slate-900">
    <h3 className="text-sm font-bold">Delivery boundary — {zoneName}</h3>
    <p className="text-xs">Click to add vertices or drag existing vertices. Save the boundary, then save the zone to publish it.</p>
    <div className="flex flex-wrap items-center gap-2 text-xs">
      <label>Polygon <select value={part} onChange={e => { setPart(+e.target.value); setRing(0) }}>
        {parts.map((_, i) => <option key={i} value={i}>{i + 1}</option>)}</select></label>
      <label>Ring <select value={ring} onChange={e => setRing(+e.target.value)}>
        {parts[part].map((_, i) => <option key={i} value={i}>{i === 0 ? 'Outer' : 'Hole ' + i}</option>)}</select></label>
      <button type="button" onClick={() => { setParts(p => [...p, [[]]]); setPart(parts.length); setRing(0); setMulti(true) }}>Add polygon</button>
      <button type="button" onClick={() => { setParts(p => p.map((r, i) => i === part ? [...r, []] : r)); setRing(parts[part].length) }}>Add hole</button>
      <button type="button" onClick={() => updateRing(p => p.slice(0, -1))}>Undo vertex</button>
      <button type="button" onClick={() => updateRing(() => [])}>Clear ring</button>
      {parts.length > 1 && <button type="button" onClick={() => { setParts(p => p.filter((_, i) => i !== part)); setPart(0); setRing(0) }}>Remove polygon</button>}
      {ring > 0 && <button type="button" onClick={() => { setParts(p => p.map((r, i) => i === part ? r.filter((_, j) => j !== ring) : r)); setRing(0) }}>Remove hole</button>}
      <button type="button" onClick={save} className="rounded bg-teal-700 px-3 py-2 text-white">Save boundary</button>
      <button type="button" onClick={() => { setParts([[[]]]); setPart(0); setRing(0); setMulti(false); onSavePolygon(null) }}>Clear boundary</button>
    </div>
    {error && <p role="alert">{error}</p>}
    <div className="h-72 overflow-hidden rounded-xl border">
      <LeafletMap center={{ lat: center?.[1] ?? DEFAULT_MAP_CENTER[0], lng: center?.[0] ?? DEFAULT_MAP_CENTER[1] }}
        zoom={DEFAULT_MAP_ZOOM}
        polygons={[
          ...zones.filter(z => z.id !== zoneId && z.active && !z.archived && isValidPolygon(z.boundaryGeometry))
            .map(z => ({ geometry: z.boundaryGeometry!, muted: true })),
          ...(draft && valid ? [{ geometry: draft }] : []),
        ]}
        markers={[
          ...parts[part][ring].map(([x, y]) => ({ lat: y, lng: x, draggable: true, kind: 'vertex' as const })),
          ...(tested ? [{ ...tested, kind: 'selected' as const }] : []),
        ]}
        onClick={p => updateRing(points => [...points, [p.lng, p.lat]])}
        onMarkerDrag={(index, p) => updateRing(points => points.map((v, i) => i === index ? [p.lng, p.lat] : v))} />
    </div>
    <div className="space-y-2 text-xs">
      <strong>Test coordinates</strong>
      <div className="flex flex-wrap gap-2">
        <input aria-label="Test latitude" placeholder="Latitude" type="number" step="any" value={lat} onChange={e => setLat(e.target.value)} />
        <input aria-label="Test longitude" placeholder="Longitude" type="number" step="any" value={lng} onChange={e => setLng(e.target.value)} />
        <button type="button" disabled={inspecting} onClick={() => {
          if (!lat.trim() || !lng.trim() || !isValidCoordinates(+lat, +lng)) { setError('Enter valid latitude and longitude.'); return }
          setError(''); setInspection(''); setTested({ lat: +lat, lng: +lng })
        }}>Test point</button>
      </div>
      {tested && <p role="status">Draft boundary: {!valid ? 'Invalid or incomplete' : inDraft ? 'Inside' : 'Outside'}.
        {' '}Other active zones: {testMatches.join(', ') || 'None'}.{' '}
        Preview: {(zoneActive && inDraft) || testMatches.length ? 'Supported by an active zone' : 'Unsupported'}.</p>}
      {tested && <button type="button" disabled={inspecting} onClick={() => void inspectGeocoder()}>
        {inspecting ? 'Inspecting…' : 'Compare raw geocoding response'}
      </button>}
      {inspection && <pre className="max-h-64 overflow-auto whitespace-pre-wrap">{inspection}</pre>}
    </div>
  </div>
}

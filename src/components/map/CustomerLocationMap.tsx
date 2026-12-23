'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import { Circle, MapContainer, Marker, Polygon, TileLayer, useMap, useMapEvents } from 'react-leaflet'
import 'leaflet/dist/leaflet.css'
import { DEFAULT_MAP_CENTER, DEFAULT_MAP_ZOOM, MAP_TILE_ATTRIBUTION, MAP_TILE_URL, type GeoJsonPolygon } from '../../lib/map-config'
import { createDeliveryPinIcon, createGpsDotIcon } from '../../lib/leaflet-setup'

export type CustomerLocationMapProps = {
  selectedLat: number | null
  selectedLng: number | null
  gpsLat?: number | null
  gpsLng?: number | null
  gpsAccuracy?: number | null
  boundaries?: Array<{ id: string; name: string; polygon: GeoJsonPolygon; active: boolean }>
  onSelectLocation: (lat: number, lng: number) => void
  onRecenterGps?: () => void
  heightClassName?: string
}

function MapEvents({ center, select }: { center: [number, number] | null; select: (lat: number, lng: number) => void }) {
  const map = useMapEvents({ click: e => select(e.latlng.lat, e.latlng.lng) })
  const lat = center?.[0], lng = center?.[1]
  useEffect(() => {
    if (lat != null && lng != null) map.flyTo([lat, lng], Math.max(map.getZoom(), 16), { animate: !window.matchMedia('(prefers-reduced-motion: reduce)').matches })
  }, [map, lat, lng])
  return <button type="button" onClick={() => { const p = map.getCenter(); select(p.lat, p.lng) }}
    className="absolute right-2 top-2 z-[400] rounded bg-white px-2 py-1 text-xs text-slate-900 shadow">
    Select map center
  </button>
}

type Place = { name: string; lat: number; lng: number }
export default function CustomerLocationMap({
  selectedLat, selectedLng, gpsLat, gpsLng, gpsAccuracy, boundaries = [], onSelectLocation,
  onRecenterGps, heightClassName = 'h-64 sm:h-72',
}: CustomerLocationMapProps) {
  const [query, setQuery] = useState('')
  const [places, setPlaces] = useState<Place[]>([])
  const [message, setMessage] = useState('')
  const [center, setCenter] = useState<[number, number] | null>(null)
  const search = useRef<AbortController | null>(null)
  const reverse = useRef<AbortController | null>(null)
  const pin = useMemo(() => createDeliveryPinIcon(), [])
  const gps = useMemo(() => createGpsDotIcon(), [])
  useEffect(() => () => { search.current?.abort(); reverse.current?.abort() }, [])
  useEffect(() => {
    if (selectedLat == null || selectedLng == null) return
    const controller = new AbortController()
    reverse.current = controller
    const timer = setTimeout(() => {
      void fetch('/api/maps/geocode', { method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ lat: selectedLat, lng: selectedLng }), signal: controller.signal })
        .then(async res => { if (!res.ok) throw Error(); return res.json() })
        .then(data => { if (!controller.signal.aborted) setMessage(data.places?.[0]?.name || 'Doorstep selected') })
        .catch(() => { if (!controller.signal.aborted) setMessage('Doorstep selected. Enter address details manually if lookup is unavailable.') })
    }, 1200)
    return () => { clearTimeout(timer); controller.abort() }
  }, [selectedLat, selectedLng])
  function select(lat: number, lng: number) {
    search.current?.abort()
    setPlaces([])
    setMessage('Doorstep selected')
    onSelectLocation(+lat.toFixed(6), +lng.toFixed(6))
  }
  async function submit(e: React.FormEvent) {
    e.preventDefault()
    if (query.trim().length < 3) return
    search.current?.abort()
    const controller = new AbortController()
    search.current = controller
    setMessage('Searching…')
    try {
      const res = await fetch('/api/maps/geocode', { method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ query: query.trim() }), signal: controller.signal })
      if (!res.ok) throw Error()
      const data = await res.json()
      if (controller.signal.aborted) return
      setPlaces(data.places || [])
      setMessage(data.places?.length ? 'Choose a result, then confirm your doorstep.' : 'No results. Tap your doorstep on the map.')
    } catch {
      if (!controller.signal.aborted) setMessage('Search unavailable. Tap your doorstep on the map.')
    }
  }
  return <div className={`relative flex min-h-0 w-full flex-col ${heightClassName}`}>
    <form onSubmit={submit} className="flex gap-1 bg-white p-1 text-slate-900 dark:bg-slate-800 dark:text-white">
      <input aria-label="Search delivery address" placeholder="Search address" maxLength={160} value={query}
        onChange={e => { search.current?.abort(); setQuery(e.target.value); setPlaces([]) }}
        className="min-w-0 flex-1 rounded border border-slate-300 bg-transparent px-2 py-1 text-sm" />
      <button className="rounded bg-teal-700 px-3 text-sm text-white" type="submit">Search</button>
    </form>
    <div className="relative min-h-0 flex-1">
      <MapContainer center={selectedLat != null && selectedLng != null ? [selectedLat, selectedLng] : DEFAULT_MAP_CENTER}
        zoom={DEFAULT_MAP_ZOOM} scrollWheelZoom={false} className="h-full w-full z-0">
        <TileLayer attribution={MAP_TILE_ATTRIBUTION} url={MAP_TILE_URL} />
        <MapEvents center={center} select={select} />
        {boundaries.filter(b => b.active).map(b => <Polygon key={b.id}
          positions={b.polygon.coordinates.map(r => r.map(([lng, lat]) => [lat, lng] as [number, number]))}
          pathOptions={{ color: '#0f766e', weight: 2, fillOpacity: .06 }} interactive={false} />)}
        {gpsLat != null && gpsLng != null && <>
          <Marker position={[gpsLat, gpsLng]} icon={gps} />
          {!!gpsAccuracy && <Circle center={[gpsLat, gpsLng]} radius={gpsAccuracy} pathOptions={{ color: '#2563eb', weight: 1 }} />}
        </>}
        {selectedLat != null && selectedLng != null && <Marker position={[selectedLat, selectedLng]} icon={pin} draggable
          eventHandlers={{ dragend: e => { const p = e.target.getLatLng(); select(p.lat, p.lng) } }} />}
      </MapContainer>
      {onRecenterGps && <button type="button" onClick={onRecenterGps} className="absolute bottom-2 left-2 z-[400] rounded bg-white px-2 py-1 text-xs text-slate-900 shadow">GPS</button>}
      {places.length > 0 && <div className="absolute inset-x-0 top-0 z-[500] max-h-full overflow-auto bg-white text-slate-900 shadow">
        {places.map(p => <button key={p.lat + ',' + p.lng} type="button" className="block w-full p-2 text-left text-xs"
          onClick={() => { setCenter([p.lat, p.lng]); select(p.lat, p.lng) }}>{p.name}</button>)}
      </div>}
    </div>
    {message && <p role="status" className="truncate bg-white px-2 text-xs text-slate-700 dark:bg-slate-800 dark:text-white">{message}</p>}
  </div>
}

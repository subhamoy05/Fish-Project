'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import { Circle, CircleMarker, MapContainer, Marker, Polygon, Polyline, TileLayer, ZoomControl, useMap, useMapEvents } from 'react-leaflet'
import { divIcon, type LeafletEvent } from 'leaflet'
import { MapPin } from 'lucide-react'
import 'leaflet/dist/leaflet.css'
import { areaPolygons, MAP_TILE_ATTRIBUTION, MAP_TILE_URL, type GeoJsonArea } from '@/lib/map-config'
import { createDeliveryPinIcon, createGpsDotIcon } from '@/lib/leaflet-setup'

type Position = { lat: number; lng: number }
type MarkerPoint = Position & { draggable?: boolean; kind?: 'vertex' | 'partner' | 'selected'; number?: number }
type Props = {
  center: Position
  zoom?: number
  markers?: MarkerPoint[]
  polygons?: { geometry: GeoJsonArea; muted?: boolean }[]
  route?: [number, number][]
  boundaryLine?: [number, number][]
  fit?: boolean
  centerPin?: boolean
  accuracy?: number
  onClick?: (p: Position) => void
  onMove?: (p: Position) => void
  onMoving?: (moving: boolean) => void
  onMarkerDrag?: (index: number, p: Position) => void
}
const round = (p: Position) => ({ lat: +p.lat.toFixed(6), lng: +p.lng.toFixed(6) })
const motion = () => !window.matchMedia('(prefers-reduced-motion: reduce)').matches

function MapEvents(props: Props) {
  const map = useMap()
  const moving = useRef(false)
  useMapEvents({
    click(e) { props.onClick?.(round(e.latlng)) },
    movestart() { moving.current = true; props.onMoving?.(true) },
    moveend() {
      if (!moving.current) return
      moving.current = false
      props.onMoving?.(false)
      props.onMove?.(round(map.getCenter()))
    },
  })
  const { lat, lng } = props.center
  useEffect(() => {
    const center = map.getCenter()
    if (Math.abs(center.lat - lat) > .000001 || Math.abs(center.lng - lng) > .000001)
      map.setView([lat, lng], Math.max(map.getZoom(), 15), { animate: motion() })
  }, [map, lat, lng])
  const fitKey = JSON.stringify(props.fit ? [props.center, props.markers, props.route] : null)
  useEffect(() => {
    if (!props.fit) return
    const points: [number, number][] = [
      [lat, lng], ...(props.markers ?? []).map(p => [p.lat, p.lng] as [number, number]), ...(props.route ?? []),
    ]
    if (points.length > 1) map.fitBounds(points, { padding: [20, 20], maxZoom: 16, animate: false })
    // The serialized key avoids refitting for equivalent arrays.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map, fitKey])
  useEffect(() => {
    let frame = 0
    const resize = () => {
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(() => map.invalidateSize({ animate: false, pan: false }))
    }
    const observer = new ResizeObserver(resize)
    observer.observe(map.getContainer())
    const dialog = map.getContainer().closest('dialog')
    const onAnimationEnd = (event: Event) => { if (event.target === dialog?.firstElementChild) resize() }
    dialog?.addEventListener('animationend', onAnimationEnd)
    window.addEventListener('resize', resize)
    resize()
    const afterOpening = window.setTimeout(resize, 250)
    return () => {
      observer.disconnect()
      cancelAnimationFrame(frame)
      clearTimeout(afterOpening)
      dialog?.removeEventListener('animationend', onAnimationEnd)
      window.removeEventListener('resize', resize)
    }
  }, [map])
  return null
}

export default function LeafletMap(props: Props) {
  const [tileError, setTileError] = useState(false)
  const [loading, setLoading] = useState(true)
  const [tileAttempt, setTileAttempt] = useState(0)
  const failedTiles = useRef(new Set<string>())
  const markerCount = props.markers?.length ?? 0
  const numberedIcons = useMemo(() => Array.from({ length: markerCount }, (_, i) => divIcon({
    className: 'boundary-number-marker',
    html: `<span>${i + 1}</span>`,
    iconSize: [28, 28],
    iconAnchor: [14, 14],
  })), [markerCount])
  const [icons] = useState(() => ({
    selected: createDeliveryPinIcon(),
    partner: createGpsDotIcon(),
    vertex: divIcon({ className: 'delivery-boundary-vertex', html: '<span></span>', iconSize: [14, 14], iconAnchor: [7, 7] }),
  }))
  return <div className="geoapify-frame relative h-full w-full">
    <MapContainer center={[props.center.lat, props.center.lng]} zoom={props.zoom ?? 15} scrollWheelZoom={false} zoomControl={false} className="h-full w-full">
      <ZoomControl position="bottomright" />
      <TileLayer key={tileAttempt} url={MAP_TILE_URL} attribution={MAP_TILE_ATTRIBUTION} eventHandlers={{
        load: () => setLoading(false),
        tileerror: e => { failedTiles.current.add(`${e.coords.z}/${e.coords.x}/${e.coords.y}`); setTileError(true) },
        tileload: e => { failedTiles.current.delete(`${e.coords.z}/${e.coords.x}/${e.coords.y}`); setTileError(failedTiles.current.size > 0) },
        tileunload: e => { failedTiles.current.delete(`${e.coords.z}/${e.coords.x}/${e.coords.y}`); setTileError(failedTiles.current.size > 0) },
      }} />
      <MapEvents {...props} />
      {(props.polygons ?? []).flatMap((p, i) => areaPolygons(p.geometry).map((rings, j) =>
        <Polygon key={i + ':' + j} positions={rings.map(r => r.map(([x, y]) => [y, x] as [number, number]))}
          pathOptions={{ color: p.muted ? '#64748b' : '#0f766e', fillOpacity: .15, weight: 2 }} />))}
      {!!props.boundaryLine && props.boundaryLine.length > 1 && <Polyline positions={props.boundaryLine}
        pathOptions={{ color: '#00776d', weight: 4, dashArray: '8 5' }} />}
      {(props.markers ?? []).map((p, i) => <Marker key={i} position={[p.lat, p.lng]} icon={p.number ? numberedIcons[p.number - 1] ?? icons.vertex : icons[p.kind ?? 'selected']}
        draggable={p.draggable} eventHandlers={{ dragend: (e: LeafletEvent) => props.onMarkerDrag?.(i, round(e.target.getLatLng())) }} />)}
      {!!props.accuracy && <Circle center={[props.center.lat, props.center.lng]} radius={props.accuracy}
        pathOptions={{ color: '#2563eb', weight: 1, fillOpacity: .08 }} />}
      {!!props.route?.length && <Polyline positions={props.route} pathOptions={{ color: '#087fa8', weight: 4 }} />}
    </MapContainer>
    {loading && !tileError && <div className="map-tile-skeleton" aria-hidden />}
    {props.centerPin && <span className="location-center-pin" aria-hidden><MapPin size={36} fill="#0f766e" stroke="white" /></span>}
    {tileError && <span role="status" className="absolute bottom-20 left-2 z-[500] rounded bg-[var(--color-card)] px-2 py-1 text-xs">Map tiles unavailable.{' '}
      <button type="button" className="underline" onClick={() => {
        failedTiles.current.clear(); setTileError(false); setLoading(true); setTileAttempt(n => n + 1)
      }}>Retry Map</button></span>}
  </div>
}

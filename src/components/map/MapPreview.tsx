'use client'

import { useEffect, useMemo } from 'react'
import { MapContainer, TileLayer, Marker, Polyline, useMap } from 'react-leaflet'
import 'leaflet/dist/leaflet.css'
import { MAP_TILE_ATTRIBUTION, MAP_TILE_URL } from '../../lib/map-config'
import { createDeliveryPinIcon, createGpsDotIcon, ensureLeafletIcons } from '../../lib/leaflet-setup'

export type MapPreviewProps = {
  latitude: number
  longitude: number
  heightClassName?: string
  zoom?: number
  partner?: [number, number]
  route?: [number, number][]
}

function FitRoute({ points }: { points: [number, number][] }) {
  const map = useMap()
  const key = JSON.stringify(points)
  useEffect(() => {
    const coordinates = JSON.parse(key) as [number, number][]
    if (coordinates.length > 1) map.fitBounds(coordinates, { padding: [20, 20], maxZoom: 16, animate: false })
  }, [map, key])
  return null
}

export default function MapPreview({
  latitude,
  longitude,
  heightClassName = 'h-44',
  zoom = 15,
  partner,
  route,
}: MapPreviewProps) {
  useEffect(() => {
    ensureLeafletIcons()
  }, [])

  const deliveryIcon = useMemo(() => createDeliveryPinIcon('#0f766e'), [])
  const partnerIcon = useMemo(() => createGpsDotIcon(), [])

  return (
    <div className={`w-full overflow-hidden rounded-xl border border-slate-200 bg-slate-100 ${heightClassName}`}>
      <MapContainer
        center={[latitude, longitude]}
        zoom={zoom}
        scrollWheelZoom={false}
        className="h-full w-full z-0"
      >
        <TileLayer attribution={MAP_TILE_ATTRIBUTION} url={MAP_TILE_URL} />
        <Marker position={[latitude, longitude]} icon={deliveryIcon} />
        {partner && <Marker position={partner} icon={partnerIcon} />}
        {!!route?.length && <Polyline positions={route} pathOptions={{ color: '#087fa8', weight: 4 }} />}
        <FitRoute points={route?.length ? route : partner ? [[latitude, longitude], partner] : [[latitude, longitude]]} />
      </MapContainer>
    </div>
  )
}

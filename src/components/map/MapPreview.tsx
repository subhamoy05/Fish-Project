'use client'

import { useEffect, useMemo } from 'react'
import { MapContainer, TileLayer, Marker } from 'react-leaflet'
import 'leaflet/dist/leaflet.css'
import { MAP_TILE_ATTRIBUTION, MAP_TILE_URL } from '../../lib/map-config'
import { createDeliveryPinIcon, ensureLeafletIcons } from '../../lib/leaflet-setup'

export type MapPreviewProps = {
  latitude: number
  longitude: number
  heightClassName?: string
  zoom?: number
}

export default function MapPreview({
  latitude,
  longitude,
  heightClassName = 'h-44',
  zoom = 15,
}: MapPreviewProps) {
  useEffect(() => {
    ensureLeafletIcons()
  }, [])

  const deliveryIcon = useMemo(() => createDeliveryPinIcon('#0f766e'), [])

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
      </MapContainer>
    </div>
  )
}

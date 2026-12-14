'use client'

import { useEffect, useMemo } from 'react'
import { MapContainer, TileLayer, Marker, Circle } from 'react-leaflet'
import 'leaflet/dist/leaflet.css'
import { MAP_TILE_ATTRIBUTION, MAP_TILE_URL } from '../../lib/map-config'
import { createDeliveryPinIcon, createGpsDotIcon, ensureLeafletIcons } from '../../lib/leaflet-setup'

export type MapPreviewProps = {
  latitude: number
  longitude: number
  partnerLat?: number | null
  partnerLng?: number | null
  heightClassName?: string
  zoom?: number
}

export default function MapPreview({
  latitude,
  longitude,
  partnerLat,
  partnerLng,
  heightClassName = 'h-44',
  zoom = 15,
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
        {partnerLat !== null &&
          partnerLat !== undefined &&
          partnerLng !== null &&
          partnerLng !== undefined && (
            <>
              <Marker position={[partnerLat, partnerLng]} icon={partnerIcon} />
              <Circle
                center={[partnerLat, partnerLng]}
                radius={40}
                pathOptions={{ color: '#2563eb', fillColor: '#3b82f6', fillOpacity: 0.15, weight: 1 }}
              />
            </>
          )}
      </MapContainer>
    </div>
  )
}

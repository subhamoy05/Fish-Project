'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import { MapContainer, TileLayer, Marker, Circle, Polygon, useMap, useMapEvents } from 'react-leaflet'
import type L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import { LocateFixed, AlertTriangle } from 'lucide-react'
import {
  DEFAULT_MAP_CENTER,
  DEFAULT_MAP_ZOOM,
  MAP_TILE_ATTRIBUTION,
  MAP_TILE_URL,
  type GeoJsonPolygon,
} from '../../lib/map-config'
import { createDeliveryPinIcon, createGpsDotIcon, ensureLeafletIcons } from '../../lib/leaflet-setup'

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

function MapClickHandler({ onSelect }: { onSelect: (lat: number, lng: number) => void }) {
  useMapEvents({
    click(e) {
      onSelect(Number(e.latlng.lat.toFixed(6)), Number(e.latlng.lng.toFixed(6)))
    },
  })
  return null
}

function MapRecenterController({
  center,
  zoom,
}: {
  center: [number, number]
  zoom?: number
}) {
  const map = useMap()
  const prevCenterRef = useRef<string>('')

  useEffect(() => {
    const key = `${center[0].toFixed(5)},${center[1].toFixed(5)}`
    if (prevCenterRef.current !== key) {
      prevCenterRef.current = key
      map.setView(center, zoom ?? map.getZoom(), { animate: true })
    }
  }, [center, zoom, map])

  return null
}

export default function CustomerLocationMap({
  selectedLat,
  selectedLng,
  gpsLat,
  gpsLng,
  gpsAccuracy,
  boundaries = [],
  onSelectLocation,
  onRecenterGps,
  heightClassName = 'h-64 sm:h-72',
}: CustomerLocationMapProps) {
  const [tileError, setTileError] = useState(false)
  const markerRef = useRef<L.Marker | null>(null)

  useEffect(() => {
    ensureLeafletIcons()
  }, [])

  const deliveryIcon = useMemo(() => createDeliveryPinIcon('#0f766e'), [])
  const gpsIcon = useMemo(() => createGpsDotIcon(), [])

  const center: [number, number] = useMemo(() => {
    if (selectedLat !== null && selectedLng !== null) {
      return [selectedLat, selectedLng]
    }
    if (gpsLat !== null && gpsLat !== undefined && gpsLng !== null && gpsLng !== undefined) {
      return [gpsLat, gpsLng]
    }
    return DEFAULT_MAP_CENTER
  }, [selectedLat, selectedLng, gpsLat, gpsLng])

  const markerPosition: [number, number] = useMemo(() => {
    if (selectedLat !== null && selectedLng !== null) {
      return [selectedLat, selectedLng]
    }
    return center
  }, [selectedLat, selectedLng, center])

  return (
    <div className="relative w-full overflow-hidden rounded-xl border border-slate-200 bg-slate-100">
      <div className={`relative w-full ${heightClassName}`}>
        <MapContainer
          center={center}
          zoom={DEFAULT_MAP_ZOOM}
          scrollWheelZoom={true}
          className="h-full w-full z-0"
        >
          <TileLayer
            attribution={MAP_TILE_ATTRIBUTION}
            url={MAP_TILE_URL}
            eventHandlers={{
              tileerror: () => setTileError(true),
              tileload: () => setTileError(false),
            }}
          />

          <MapClickHandler onSelect={onSelectLocation} />
          <MapRecenterController center={center} />

          {boundaries
            .filter(b => b.active && b.polygon?.coordinates?.[0]?.length >= 3)
            .map(b => {
              const positions = b.polygon.coordinates[0].map(
                ([lng, lat]) => [lat, lng] as [number, number]
              )
              return (
                <Polygon
                  key={b.id}
                  positions={positions}
                  pathOptions={{
                    color: '#0f766e',
                    fillColor: '#14b8a6',
                    fillOpacity: 0.12,
                    weight: 2,
                  }}
                />
              )
            })}

          {gpsLat !== null &&
            gpsLat !== undefined &&
            gpsLng !== null &&
            gpsLng !== undefined && (
              <>
                <Marker position={[gpsLat, gpsLng]} icon={gpsIcon} interactive={false} />
                {gpsAccuracy && gpsAccuracy > 0 && (
                  <Circle
                    center={[gpsLat, gpsLng]}
                    radius={Math.min(gpsAccuracy, 1500)}
                    pathOptions={{
                      color: '#2563eb',
                      fillColor: '#3b82f6',
                      fillOpacity: 0.12,
                      weight: 1,
                    }}
                  />
                )}
              </>
            )}

          <Marker
            ref={markerRef}
            position={markerPosition}
            icon={deliveryIcon}
            draggable={true}
            eventHandlers={{
              dragend: () => {
                const marker = markerRef.current
                if (marker) {
                  const pos = marker.getLatLng()
                  onSelectLocation(Number(pos.lat.toFixed(6)), Number(pos.lng.toFixed(6)))
                }
              },
            }}
          />
        </MapContainer>

        {onRecenterGps && (
          <button
            type="button"
            onClick={onRecenterGps}
            aria-label="Recenter map to my GPS location"
            className="absolute bottom-3 right-3 z-[400] flex items-center gap-1.5 rounded-lg bg-white px-3 py-2 text-xs font-semibold text-slate-800 shadow-md ring-1 ring-slate-200 hover:bg-slate-50 active:scale-95 transition"
          >
            <LocateFixed className="h-4 w-4 text-teal-700" />
            <span>Recenter GPS</span>
          </button>
        )}
      </div>

      <div className="flex items-center justify-between gap-2 border-t border-slate-200 bg-white px-3 py-2 text-xs text-slate-600">
        <span className="font-medium text-teal-800">
          Move the pin to your exact doorstep.
        </span>
        {selectedLat !== null && selectedLng !== null && (
          <span className="font-mono text-[11px] text-slate-500">
            {selectedLat.toFixed(5)}, {selectedLng.toFixed(5)}
          </span>
        )}
      </div>

      {tileError && (
        <div className="flex items-center gap-2 border-t border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
          <AlertTriangle className="h-4 w-4 shrink-0" />
          <span>Map tiles are loading slowly or unavailable. You can still select your PIN code and locality below.</span>
        </div>
      )}
    </div>
  )
}

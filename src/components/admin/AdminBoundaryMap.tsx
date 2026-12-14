'use client'

import { useEffect, useState } from 'react'
import { MapContainer, TileLayer, Polygon, CircleMarker, useMapEvents } from 'react-leaflet'
import 'leaflet/dist/leaflet.css'
import { RotateCcw, Save, Trash2 } from 'lucide-react'
import {
  DEFAULT_MAP_CENTER,
  DEFAULT_MAP_ZOOM,
  MAP_TILE_ATTRIBUTION,
  MAP_TILE_URL,
  type GeoJsonPolygon,
} from '../../lib/map-config'
import { ensureLeafletIcons } from '../../lib/leaflet-setup'

export type AdminBoundaryMapProps = {
  zoneName: string
  initialPolygon?: GeoJsonPolygon | null
  onSavePolygon: (polygon: GeoJsonPolygon | null) => void
}

function PolygonDrawHandler({ onAddPoint }: { onAddPoint: (lat: number, lng: number) => void }) {
  useMapEvents({
    click(e) {
      onAddPoint(Number(e.latlng.lat.toFixed(6)), Number(e.latlng.lng.toFixed(6)))
    },
  })
  return null
}

export default function AdminBoundaryMap({
  zoneName,
  initialPolygon,
  onSavePolygon,
}: AdminBoundaryMapProps) {
  const [points, setPoints] = useState<[number, number][]>(() => {
    if (initialPolygon?.coordinates?.[0]?.length) {
      return initialPolygon.coordinates[0].slice(0, -1).map(([lng, lat]) => [lat, lng])
    }
    return []
  })

  useEffect(() => {
    ensureLeafletIcons()
  }, [])

  const handleSave = () => {
    if (points.length < 3) {
      onSavePolygon(null)
      return
    }
    const ring = [...points.map(([lat, lng]) => [lng, lat]), [points[0][1], points[0][0]]]
    onSavePolygon({ type: 'Polygon', coordinates: [ring] })
  }

  return (
    <div className="space-y-3 rounded-xl border border-slate-200 bg-white p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-sm font-bold text-slate-900">
            Delivery Boundary Editor — {zoneName}
          </h3>
          <p className="text-xs text-slate-500">
            Click on the map to add boundary vertices (minimum 3 points).
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setPoints(prev => prev.slice(0, -1))}
            disabled={points.length === 0}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Undo
          </button>
          <button
            type="button"
            onClick={() => {
              setPoints([])
              onSavePolygon(null)
            }}
            className="inline-flex items-center gap-1 rounded-lg border border-red-200 px-2.5 py-1.5 text-xs font-medium text-red-700 hover:bg-red-50"
          >
            <Trash2 className="h-3.5 w-3.5" />
            Clear
          </button>
          <button
            type="button"
            onClick={handleSave}
            disabled={points.length > 0 && points.length < 3}
            className="inline-flex items-center gap-1 rounded-lg bg-teal-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-teal-800 disabled:opacity-50"
          >
            <Save className="h-3.5 w-3.5" />
            Save Boundary
          </button>
        </div>
      </div>

      <div className="h-72 w-full overflow-hidden rounded-xl border border-slate-200">
        <MapContainer
          center={points[0] ?? DEFAULT_MAP_CENTER}
          zoom={DEFAULT_MAP_ZOOM}
          className="h-full w-full z-0"
        >
          <TileLayer attribution={MAP_TILE_ATTRIBUTION} url={MAP_TILE_URL} />
          <PolygonDrawHandler onAddPoint={(lat, lng) => setPoints(prev => [...prev, [lat, lng]])} />
          {points.map((pt, idx) => (
            <CircleMarker
              key={idx}
              center={pt}
              radius={5}
              pathOptions={{ color: '#0f766e', fillColor: '#14b8a6', fillOpacity: 1 }}
            />
          ))}
          {points.length >= 3 && (
            <Polygon
              positions={points}
              pathOptions={{ color: '#0f766e', fillColor: '#14b8a6', fillOpacity: 0.2 }}
            />
          )}
        </MapContainer>
      </div>
    </div>
  )
}

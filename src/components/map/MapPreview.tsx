'use client'

import LeafletMap from './LeafletMap'

export type MapPreviewProps = {
  latitude: number
  longitude: number
  heightClassName?: string
  zoom?: number
  partner?: [number, number]
  route?: [number, number][]
  stops?: { lat: number; lng: number }[]
}

export default function MapPreview({
  latitude,
  longitude,
  heightClassName = 'h-44',
  zoom = 15,
  partner,
  route,
  stops = [],
}: MapPreviewProps) {
  return <div className={`w-full overflow-hidden rounded-xl border border-slate-200 bg-slate-100 ${heightClassName}`}>
    <LeafletMap center={{ lat: latitude, lng: longitude }} zoom={zoom} fit
      markers={[{ lat: latitude, lng: longitude, kind: 'selected' }, ...stops.map(p => ({ ...p, kind: 'selected' as const })), ...(partner ? [{ lat: partner[0], lng: partner[1], kind: 'partner' as const }] : [])]}
      route={route} />
  </div>
}

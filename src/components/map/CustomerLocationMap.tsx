'use client'

import { useEffect, useEffectEvent, useRef, useState } from 'react'
import { DEFAULT_MAP_CENTER, DEFAULT_MAP_ZOOM, type GeoJsonPolygon } from '../../lib/map-config'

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

const fallback = 'Map unavailable. Enter your area and address manually and use GPS to verify your doorstep.'
const bias = { lat: DEFAULT_MAP_CENTER[0], lng: DEFAULT_MAP_CENTER[1] }
let loader: Promise<google.maps.MapsLibrary> | undefined
let authFailed = false
const failures = new Set<() => void>()

// Per-page circuit breaker only. Project-wide enforcement belongs in Cloud quotas.
const limits = { initialize: 500, autocomplete: 1500, details: 1500, geocode: 500 }
const counts = { initialize: 0, autocomplete: 0, details: 0, geocode: 0 }
let day = ''
function count(action: keyof typeof limits) {
  const today = new Date().toLocaleDateString('en-US', { timeZone: 'America/Los_Angeles' })
  if (today !== day) {
    day = today
    counts.initialize = counts.autocomplete = counts.details = counts.geocode = 0
  }
  if (counts[action] >= limits[action]) throw new Error('QUOTA')
  console.debug('delivery-map', action, ++counts[action])
}

function report(error: unknown) {
  const code = error instanceof Error ? error.message : String(error)
  console.warn('delivery-map', /QUOTA|OVER_QUERY_LIMIT|RESOURCE_EXHAUSTED/i.test(code) ? 'quota' : 'failure')
}

function loadMaps() {
  const key = process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY?.trim()
  if (!key || authFailed) return Promise.reject(new Error('Unavailable'))
  if (!loader) {
    loader = new Promise<google.maps.MapsLibrary>((resolve, reject) => {
      const callbacks = window as Window & { gm_authFailure?: () => void; deliveryMapsReady?: () => void }
      const script = document.createElement('script')
      const timer = setTimeout(reject, 15000)
      callbacks.gm_authFailure = () => {
        authFailed = true
        clearTimeout(timer)
        reject()
        failures.forEach(fail => fail())
      }
      callbacks.deliveryMapsReady = async () => {
        try {
          resolve(await google.maps.importLibrary('maps') as google.maps.MapsLibrary)
        } catch (error) { reject(error) }
        finally { clearTimeout(timer) }
      }
      script.onerror = () => { clearTimeout(timer); reject() }
      script.async = true
      script.src = 'https://maps.googleapis.com/maps/api/js?' + new URLSearchParams({
        key, loading: 'async', callback: 'deliveryMapsReady', v: 'quarterly', region: 'IN',
      })
      document.head.append(script)
    })
  }
  return loader
}

export default function CustomerLocationMap({
  selectedLat, selectedLng, gpsLat, gpsLng, gpsAccuracy, boundaries, onSelectLocation,
  onRecenterGps, heightClassName = 'h-64 sm:h-72',
}: CustomerLocationMapProps) {
  const host = useRef<HTMLDivElement>(null)
  const [map, setMap] = useState<google.maps.Map>()
  const [failed, setFailed] = useState(false)
  const [query, setQuery] = useState('')
  const [results, setResults] = useState<google.maps.places.PlacePrediction[]>([])
  const [hint, setHint] = useState('')
  const token = useRef<google.maps.places.AutocompleteSessionToken | undefined>(undefined)
  const version = useRef({ value: 0 })
  const reverseTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const lastPoint = useRef('')
  const nextReverse = useRef(0)
  const onPin = useEffectEvent((point: google.maps.LatLng) => {
    const lat = +point.lat().toFixed(6)
    const lng = +point.lng().toFixed(6)
    const key = lat.toFixed(5) + ',' + lng.toFixed(5)
    version.current.value++
    onSelectLocation(lat, lng)
    if (lastPoint.current === key) {
      console.debug('delivery-map', 'duplicate pin')
      return
    }
    lastPoint.current = key
    setQuery('')
    setResults([])
    token.current = undefined
    setHint('Doorstep selected')
    clearTimeout(reverseTimer.current)
    reverseTimer.current = setTimeout(async () => {
      try {
        const { Geocoder } = await google.maps.importLibrary('geocoding') as google.maps.GeocodingLibrary
        if (lastPoint.current !== key || authFailed) return
        nextReverse.current = Date.now() + 2500
        count('geocode')
        const { results } = await new Geocoder().geocode({ location: { lat, lng } })
        if (lastPoint.current === key) setHint(results[0]?.formatted_address || 'Doorstep selected')
      } catch (error) {
        report(error)
        if (lastPoint.current === key) setHint('Address lookup failed. Enter your address manually.')
      }
    }, Math.max(850, nextReverse.current - Date.now()))
  })

  useEffect(() => {
    const generation = version.current
    let active = true
    let listener: google.maps.MapsEventListener | undefined
    const fail = (error?: unknown) => {
      if (!active) return
      report(error)
      setFailed(true)
      setMap(undefined)
      version.current.value++
      clearTimeout(reverseTimer.current)
      lastPoint.current = ''
    }
    failures.add(fail)
    loadMaps().then(({ Map }) => {
      if (!active || !host.current || authFailed) return
      count('initialize')
      const instance = new Map(host.current, {
        center: bias, zoom: DEFAULT_MAP_ZOOM,
        mapId: process.env.NEXT_PUBLIC_GOOGLE_MAPS_MAP_ID?.trim() || undefined,
        streetViewControl: false, mapTypeControl: false, fullscreenControl: false,
        clickableIcons: false, gestureHandling: 'greedy',
      })
      listener = instance.addListener('click', (event: google.maps.MapMouseEvent) => {
        if (event.latLng) onPin(event.latLng)
      })
      setMap(instance)
    }).catch(fail)
    return () => {
      active = false
      failures.delete(fail)
      listener?.remove()
      generation.value++
      clearTimeout(reverseTimer.current)
      lastPoint.current = ''
    }
  }, [])

  useEffect(() => {
    if (!map) return
    const overlays: (google.maps.Circle | google.maps.Polygon)[] = []
    for (const area of boundaries ?? []) {
      overlays.push(new google.maps.Polygon({
        map, paths: area.polygon.coordinates.map(ring => ring.map(([lng, lat]) => ({ lat, lng }))),
        clickable: false, strokeColor: area.active ? '#0f766e' : '#64748b', strokeWeight: 2, fillOpacity: 0.06,
      }))
    }
    if (gpsLat != null && gpsLng != null) overlays.push(new google.maps.Circle({
      map, center: { lat: gpsLat, lng: gpsLng }, radius: gpsAccuracy || 12,
      clickable: false, strokeColor: '#2563eb', fillColor: '#2563eb', fillOpacity: 0.12,
    }))
    return () => overlays.forEach(shape => shape.setMap(null))
  }, [map, boundaries, gpsLat, gpsLng, gpsAccuracy])

  useEffect(() => {
    if (!map) return
    version.current.value++
    const key = selectedLat?.toFixed(5) + ',' + selectedLng?.toFixed(5)
    if (lastPoint.current !== key) {
      lastPoint.current = ''
      clearTimeout(reverseTimer.current)
      setHint('')
      setResults([])
      setQuery('')
      token.current = undefined
    }
    if (selectedLat == null || selectedLng == null) return
    const center = { lat: selectedLat, lng: selectedLng }
    map.setZoom(Math.max(17, map.getZoom() ?? 17))
    map.panTo(center)
    const pin = new google.maps.Circle({
      map, center, radius: 10, draggable: true, strokeColor: '#fff', strokeWeight: 2,
      fillColor: '#0f766e', fillOpacity: 0.95, zIndex: 5,
    })
    const drag = pin.addListener('dragend', () => {
      const point = pin.getCenter()
      if (point) onPin(point)
    })
    return () => { drag.remove(); pin.setMap(null) }
  }, [map, selectedLat, selectedLng])

  const normalized = query.trim().replace(/\s+/g, ' ').toLowerCase()
  useEffect(() => {
    if (!map || (normalized.match(/[\p{L}\p{N}]/gu)?.length ?? 0) < 3) return
    const id = version.current.value
    const timer = setTimeout(async () => {
      try {
        const places = await google.maps.importLibrary('places') as google.maps.PlacesLibrary
        if (id !== version.current.value) return
        token.current ??= new places.AutocompleteSessionToken()
        count('autocomplete')
        const { suggestions } = await places.AutocompleteSuggestion.fetchAutocompleteSuggestions({
          input: normalized, sessionToken: token.current, includedRegionCodes: ['in'],
          locationBias: { center: bias, radius: 9000 },
        })
        if (id === version.current.value) setResults(suggestions.flatMap(s => s.placePrediction ?? []))
      } catch (error) {
        report(error)
        if (id === version.current.value) setHint('Search unavailable. Tap your doorstep on the map.')
      }
    }, 500)
    return () => clearTimeout(timer)
  }, [map, normalized])

  async function choose(prediction: google.maps.places.PlacePrediction) {
    const id = ++version.current.value
    token.current = undefined
    setQuery('')
    setResults([])
    try {
      const place = prediction.toPlace()
      count('details')
      await place.fetchFields({ fields: ['location'] })
      if (id !== version.current.value || !map || !place.location) return
      map.setZoom(18)
      map.panTo(place.location)
      setHint('Tap your doorstep to select it.')
    } catch (error) {
      report(error)
      if (id === version.current.value) setHint('Search unavailable. Tap your doorstep on the map.')
    }
  }

  if (failed) return <p role="alert" className="p-3 text-sm">{fallback}</p>
  return (
    <div className={`relative flex min-h-0 w-full flex-col ${heightClassName}`}>
      <input type="search" aria-label="Search delivery location" disabled={!map} maxLength={120}
        className="w-full bg-white px-3 py-2 text-sm" placeholder={map ? 'Search India, then tap your doorstep' : 'Loading map…'}
        value={query} onChange={event => {
          const value = event.target.value
          setQuery(value)
          if (normalized === value.trim().replace(/\s+/g, ' ').toLowerCase()) return
          version.current.value++
          lastPoint.current = ''
          clearTimeout(reverseTimer.current)
          setResults([])
          setHint('')
          if (!value.trim()) token.current = undefined
        }} />
      {results.length > 0 && <div className="absolute inset-x-0 top-10 z-10 max-h-[70%] overflow-auto bg-white shadow">
        {results.map(item => <button key={item.placeId} type="button" className="block w-full p-2 text-left text-xs"
          onClick={() => void choose(item)}>{item.text.toString()}</button>)}
      </div>}
      <div ref={host} className="min-h-0 flex-1" />
      {onRecenterGps && <button type="button" className="absolute left-2 top-12 rounded bg-white p-2 text-xs" onClick={onRecenterGps}>GPS</button>}
      {hint && <p role="status" className="truncate bg-white px-2 text-xs">{hint}</p>}
    </div>
  )
}

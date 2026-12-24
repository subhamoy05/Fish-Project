'use client'
import { Text as LocalizedText, useLanguage } from '@/lib/i18n'

import { useEffect, useRef, useState } from 'react'
import { LoaderCircle, LocateFixed, MapPin, Search, X } from 'lucide-react'
import { DEFAULT_MAP_CENTER, DEFAULT_MAP_ZOOM, type GeoJsonArea } from '../../lib/map-config'
import LeafletMap from './LeafletMap'
import { decodePlusCode, type PostalAddress } from '../../lib/address-resolution'

export type CustomerLocationMapProps = {
  selectedLat: number | null
  selectedLng: number | null
  gpsLat?: number | null
  gpsLng?: number | null
  gpsAccuracy?: number | null
  boundaries?: Array<{ id: string; name: string; polygon: GeoJsonArea; active: boolean }>
  onSelectLocation: (lat: number, lng: number) => void
  onRecenterGps?: () => void
  onAddress?: (address: string) => void
  onPostalAddress?: (address: PostalAddress) => void
  onMoving?: (moving: boolean) => void
  locating?: boolean
  heightClassName?: string
  floatingSearch?: boolean
}

type Place = { name: string; lat: number; lng: number }

export default function CustomerLocationMap({
  selectedLat, selectedLng, gpsLat, gpsLng, gpsAccuracy, boundaries = [], onSelectLocation, onPostalAddress,
  onRecenterGps, onAddress, onMoving, locating = false, heightClassName = 'h-64 sm:h-72',
  floatingSearch = false,
}: CustomerLocationMapProps) {
  const { t } = useLanguage()
  const [query, setQuery] = useState('')
  const [places, setPlaces] = useState<Place[]>([])
  const [message, setMessage] = useState('')
  const [loading, setLoading] = useState(false)
  const [settled, setSettled] = useState(0)
  const search = useRef<AbortController | null>(null)
  const searching = useRef(false)
  const autocomplete = useRef<AbortController | null>(null)
  const suggestedQuery = useRef('')
  const reverse = useRef<AbortController | null>(null)
  const lastLookup = useRef('')
  const addressCallback = useRef(onAddress)
  const postalCallback = useRef(onPostalAddress)
  const [useReference, setUseReference] = useState(false)
  const [lookupWarning, setLookupWarning] = useState(false)
  const selectedPlace = useRef<Place | null>(null)
  useEffect(() => { addressCallback.current = onAddress }, [onAddress])
  useEffect(() => { postalCallback.current = onPostalAddress }, [onPostalAddress])
  function movingChanged(moving: boolean) {
    if (moving) { reverse.current?.abort(); lastLookup.current = ''; onAddress?.('') }
    else setSettled(value => value + 1)
    onMoving?.(moving)
  }
  function handleMove(lat: number, lng: number) {
    const place = selectedPlace.current
    selectedPlace.current = null
    onSelectLocation(lat, lng)
    if (place && Math.abs(place.lat - lat) < .0001 && Math.abs(place.lng - lng) < .0001) onAddress?.(place.name)
  }
  useEffect(() => () => { search.current?.abort(); reverse.current?.abort(); autocomplete.current?.abort() }, [])
  useEffect(() => {
    const term = query.trim()
    if (term.length < 3 || term.includes('+')) return
    const controller = new AbortController()
    autocomplete.current = controller
    const timer = setTimeout(() => {
      void fetch('/api/maps/geocode', { method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ query: term, mode: 'autocomplete' }), signal: controller.signal })
        .then(async res => res.ok ? res.json() : null)
        .then(data => {
          if (!controller.signal.aborted && data?.places) {
            suggestedQuery.current = term
            setPlaces(data.places)
          }
        }).catch(() => {})
    }, 500)
    return () => { clearTimeout(timer); controller.abort() }
  }, [query])
  useEffect(() => {
    if (selectedLat == null || selectedLng == null) return
    const key = selectedLat + ',' + selectedLng
    if (lastLookup.current === key) return
    const controller = new AbortController()
    reverse.current = controller
    const timer = setTimeout(() => {
      void fetch('/api/maps/geocode', { method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ lat: selectedLat, lng: selectedLng }), signal: controller.signal })
        .then(async res => { if (!res.ok) throw Error(); return res.json() })
        .then(data => {
          if (controller.signal.aborted) return
          lastLookup.current = key
          setLookupWarning(!data.places?.[0]?.name)
          if (data.places?.[0]?.name) addressCallback.current?.(data.places[0].name)
          if (data.places?.[0]?.address) postalCallback.current?.(data.places[0].address)
        })
        .catch(() => {
          if (!controller.signal.aborted) { lastLookup.current = key; setLookupWarning(true) }
        })
    }, 1200)
    return () => { clearTimeout(timer); controller.abort() }
  }, [selectedLat, selectedLng, settled])
  async function submit() {
    if (searching.current) return
    if (query.trim().length < 3) { setMessage('Enter at least 3 characters.'); return }
    autocomplete.current?.abort()
    if (suggestedQuery.current === query.trim() && places.length) return
    search.current?.abort()
    const controller = new AbortController()
    search.current = controller
    searching.current = true
    setLoading(true)
    setPlaces([])
    setMessage('')
    const code = query.trim()
    if (/^[23456789CFGHJMPQRVWX0]*\+[23456789CFGHJMPQRVWX]*$/i.test(code)) {
      const reference = useReference && selectedLat != null && selectedLng != null ? { lat: selectedLat, lng: selectedLng } : undefined
      const decoded = decodePlusCode(code, reference)
      searching.current = false
      setLoading(false)
      if (!decoded) { setMessage('Enter a valid full Plus Code, or select a nearby reference point for a short code.'); return }
      handleMove(decoded.lat, decoded.lng)
      setMessage('Plus Code decoded. Confirm the doorstep on the map.')
      return
    }
    try {
      const res = await fetch('/api/maps/geocode', { method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ query: query.trim() }), signal: controller.signal })
      if (!res.ok) throw Error()
      const data = await res.json()
      if (controller.signal.aborted) return
      setPlaces(data.places || [])
      if (!data.places?.length) setMessage('No results. Move the map to your doorstep.')
    } catch {
      if (!controller.signal.aborted) setMessage('Address search is unavailable. Move the map or use GPS to select your location.')
    } finally {
      if (search.current === controller) { searching.current = false; setLoading(false) }
    }
  }
  function change(value: string) {
    search.current?.abort()
    autocomplete.current?.abort()
    suggestedQuery.current = ''
    searching.current = false
    setLoading(false); setPlaces([]); setMessage(''); setQuery(value)
  }
  const searchUi = (
    <div className={floatingSearch ? 'location-search-wrap location-search-floating' : 'location-search-wrap'}>
      <form role="search" className="location-search-bar" onSubmit={e => { e.preventDefault(); void submit() }}>
        <Search size={17} className="location-search-icon" aria-hidden />
        <input aria-label={t('Search delivery address')} placeholder={t(floatingSearch ? 'Search for area, street name…' : 'Search area, address or PIN')} maxLength={160} value={query}
          onChange={e => change(e.target.value)} />
        {loading && floatingSearch && <LoaderCircle size={15} className="location-search-spinner shrink-0 text-[var(--color-muted-ink)]" aria-hidden />}
        {query && <button type="button" className="location-search-clear" aria-label="Clear search" onClick={() => change('')}><X size={16} aria-hidden /></button>}
        {!floatingSearch && <button type="submit" className="location-search-submit" disabled={loading} aria-busy={loading}>
          {loading && <LoaderCircle size={14} className="location-search-spinner" aria-hidden />}{<LocalizedText>{"Search"}</LocalizedText>}
        </button>}
      </form>
      {places.length > 0 && <div className="location-search-results absolute inset-x-0 top-full z-[1000] mt-1 max-h-44 overflow-auto rounded-lg shadow-lg">
        {places.map(p => <button key={p.lat + ',' + p.lng} type="button" className="location-search-result block w-full px-3 py-2 text-left text-xs"
          onClick={() => { selectedPlace.current = p; setPlaces([]); handleMove(p.lat, p.lng) }}>{p.name}</button>)}
      </div>}
    </div>
  )
  return <div className={`location-map relative flex min-h-0 min-w-0 w-full flex-col ${floatingSearch ? 'location-map-floating flex-1 gap-0' : 'gap-2'} ${heightClassName}`}>
    {!floatingSearch && searchUi}
    {!floatingSearch && <p role="status" className="location-search-message" data-visible={!!message}><LocalizedText>{message}</LocalizedText></p>}
    {!floatingSearch && lookupWarning && <p role="status" className="text-xs">
      <LocalizedText>Address lookup is unavailable. Adjust the pin or search again to verify your address.</LocalizedText>
    </p>}
    {!floatingSearch && query.includes('+') && selectedLat != null && selectedLng != null && <label className="text-xs">
      <input type="checkbox" checked={useReference} onChange={e => setUseReference(e.target.checked)} />
      {' '}Use selected map position as nearby reference for a short Plus Code
    </label>}
    <div className={`location-map-frame relative isolate min-h-0 flex-1 overflow-hidden ${floatingSearch ? 'rounded-none border-0' : 'rounded-xl border border-slate-200'}`}>
      {floatingSearch && searchUi}
      {floatingSearch && message && <p role="status" className="location-search-toast" data-visible={!!message}><LocalizedText>{message}</LocalizedText></p>}
      <LeafletMap center={{
        lat: selectedLat ?? DEFAULT_MAP_CENTER[0], lng: selectedLng ?? DEFAULT_MAP_CENTER[1],
      }} zoom={DEFAULT_MAP_ZOOM} centerPin accuracy={gpsAccuracy ?? undefined}
        polygons={boundaries.filter(b => b.active).map(b => ({ geometry: b.polygon }))}
        markers={gpsLat != null && gpsLng != null ? [{ lat: gpsLat, lng: gpsLng, kind: 'partner' }] : []}
        onClick={p => handleMove(p.lat, p.lng)}
        onMove={p => handleMove(p.lat, p.lng)}
        onMoving={movingChanged} />
      {onRecenterGps && <button type="button" aria-label="Go to current location" title="Go to current location"
        onClick={onRecenterGps} disabled={locating} aria-busy={locating}
        className={`location-gps-button location-gps-pill absolute bottom-7 left-3 z-[400] flex items-center gap-1.5 rounded-full px-3 py-2 text-xs font-medium shadow-md ${locating ? 'is-locating' : ''}`}>
        {locating ? <LoaderCircle size={15} className="location-search-spinner" aria-hidden /> : <LocateFixed size={15} aria-hidden />}
        <span><LocalizedText>{locating ? 'Locating…' : 'Go to current location'}</LocalizedText></span>
      </button>}
    </div>
    {!floatingSearch && <p className="text-center text-xs"><LocalizedText>Move map to adjust pin</LocalizedText></p>}
    {floatingSearch && lookupWarning && <p role="status" className="location-lookup-warning px-3 py-1.5 text-xs">
      <LocalizedText>Address lookup is unavailable. Adjust the pin or search again to verify your address.</LocalizedText>
    </p>}
  </div>
}

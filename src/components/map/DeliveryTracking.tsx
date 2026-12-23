'use client'
import { Text as LocalizedText } from '@/lib/i18n'

import dynamic from 'next/dynamic'
import { useEffect, useRef, useState } from 'react'
import { supabaseBrowser } from '@/lib/supabase-browser'
import type { RealtimePostgresChangesPayload } from '@supabase/supabase-js'

const MapPreview = dynamic(() => import('./MapPreview'), { ssr: false, loading: () => <p>Loading map…</p> })
type Location = { latitude: number; longitude: number; updated_at: string }

export function PartnerMap({ order, latitude, longitude, moving }: {
  order: string; latitude: number; longitude: number; moving: boolean
}) {
  const [open, setOpen] = useState(false)
  const [sharing, setSharing] = useState(false)
  const [position, setPosition] = useState<[number, number] | undefined>()
  const [route, setRoute] = useState<{ coordinates: [number, number][]; distance: number; duration: number }>()
  const [error, setError] = useState('')
  const lastSent = useRef(0)
  useEffect(() => {
    if (!sharing || !moving) return
    if (!navigator.geolocation) return
    const watch = navigator.geolocation.watchPosition(p => {
      const lat = p.coords.latitude, lng = p.coords.longitude
      setPosition([lat, lng])
      if (Date.now() - lastSent.current < 15000) return
      lastSent.current = Date.now()
      void fetch('/api/maps/location', { method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ order, lat, lng }) }).then(res => {
        if (!res.ok) throw Error()
        setError('')
      }).catch(() => setError('Location sharing failed. Check your connection.'))
    }, () => { setError('Location permission denied or unavailable.'); setSharing(false) },
    { enableHighAccuracy: true, maximumAge: 10000, timeout: 20000 })
    return () => navigator.geolocation.clearWatch(watch)
  }, [sharing, moving, order])
  function preview() {
    setOpen(true)
    setError('')
    if (!navigator.geolocation) { setError('Location unavailable.'); return }
    navigator.geolocation.getCurrentPosition(p => {
      const lat = p.coords.latitude, lng = p.coords.longitude
      setPosition([lat, lng])
      void fetch('/api/maps/route', { method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ order, lat, lng }) }).then(async res => {
        if (!res.ok) throw Error()
        const data = await res.json()
        setRoute({ ...data, coordinates: data.coordinates.map(([x, y]: number[]) => [y, x]) })
      }).catch(() => setError('Route unavailable. You can still open external navigation.'))
    }, () => setError('Location permission denied or unavailable.'), { timeout: 12000 })
  }
  return <div className="space-y-2">
    <button type="button" onClick={() => open ? setOpen(false) : preview()}>{open ? 'Hide map' : 'Preview delivery route'}</button>
    {moving && <button type="button" onClick={() => {
      if (!navigator.geolocation) { setError('Location is unavailable.'); return }
      lastSent.current = 0
      setSharing(!sharing)
    }}>
      {sharing ? 'Stop sharing location' : 'Share live location'}
    </button>}
    {open && <MapPreview latitude={latitude} longitude={longitude} partner={position} route={route?.coordinates} />}
    {open && route && <p>{(route.distance / 1000).toFixed(1)} km · {Math.ceil(route.duration / 60)} min</p>}
    {error && <p role="status">{error}</p>}
    {sharing && <p>Sharing while this page can access your location.</p>}
  </div>
}

export function CustomerDeliveryTracking({ order }: { order: string }) {
  const [location, setLocation] = useState<Location>()
  const [now, setNow] = useState(0)
  useEffect(() => {
    const db = supabaseBrowser()
    if (!db) return
    let active = true
    void db.from('delivery_locations').select('latitude,longitude,updated_at').eq('order_id', order).maybeSingle()
      .then(({ data }: { data: Location | null }) => { if (active && data) setLocation(data) })
    const channel = db.channel('delivery-location-' + order).on('postgres_changes',
      { event: '*', schema: 'public', table: 'delivery_locations', filter: 'order_id=eq.' + order },
      (payload: RealtimePostgresChangesPayload<Location>) => {
        if (!active) return
        if (payload.eventType === 'DELETE') setLocation(undefined)
        else setLocation(payload.new as Location)
      }).subscribe()
    const timer = setInterval(() => setNow(Date.now()), 15000)
    return () => { active = false; clearInterval(timer); void db.removeChannel(channel) }
  }, [order])
  if (!location) return <p role="status">Live delivery location is currently unavailable.</p>
  const stale = now > 0 && now - Date.parse(location.updated_at) > 90000
  return <div>
    <MapPreview latitude={location.latitude} longitude={location.longitude} partner={[location.latitude, location.longitude]} />
    <p role="status">{stale ? 'Location is stale. ' : ''}{<LocalizedText>{"Last updated"}</LocalizedText>} {new Date(location.updated_at).toLocaleTimeString()}.</p>
  </div>
}

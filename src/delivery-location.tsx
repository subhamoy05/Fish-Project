import { useEffect, useRef, useState } from 'react'
import { motion } from 'framer-motion'
import { Check, ChevronDown, LocateFixed, MapPin, Search, Truck } from 'lucide-react'
import { Overlay } from './ui'
import { activeZone, isPin, localitiesFor, schedule, zoneForPin } from './delivery'
import type { DeliveryConfig, Destination, Zone } from './delivery'
import { dateLabel, money } from './store'
import type { Order, Settings } from './store'

export type LocationChoice = Destination | { pin: string; unsupported: true } | null
export type Resolved = ReturnType<typeof import('./delivery').resolveDestination>
export function HeaderLocationSelector({ selection, resolved, open }: { selection: LocationChoice; resolved: Resolved; open: () => void }) {
  return <button className="location-control delivery-header" aria-label={resolved ? 'Delivering to ' + resolved.area + ' · ' + resolved.zone.pin + ' · Change location' : selection ? 'Delivery unavailable · Change location' : 'Select Delivery Location'} onClick={open}><MapPin size={19}/><span><strong>{resolved ? 'Delivering to ' + resolved.area : selection ? 'Delivery Unavailable' : 'Select Delivery Location'}</strong><small>{resolved ? resolved.zone.pin + ' · Change' : selection ? 'Change location' : ''}</small></span><ChevronDown size={14}/></button>
}

export function DeliveryLocationModal({ open, close, selection, confirm, config, settings, orders, time }: { open: boolean; close: () => void; selection: LocationChoice; confirm:(choice: LocationChoice)=>void; config:DeliveryConfig; settings:Settings; orders:Order[]; time:Date }) {
  const [pin, setPin] = useState(selection?.pin ?? '')
  const [query,setQuery] = useState('')
  const [checkedPin,setCheckedPin] = useState('')
  const [localityId,setLocalityId] = useState('')
  const [busy,setBusy] = useState('')
  const [error,setError] = useState('')
  const [hint,setHint] = useState('')
  const [gpsAttempted,setGpsAttempted] = useState(false)
  const [unsupported,setUnsupported] = useState(false)
  const active = config.zones.filter(activeZone)
  const zone = zoneForPin(config,checkedPin)
  const localities = zone ? localitiesFor(config,zone.id) : []
  const locality = localities.find(item => item.id === localityId)
  const eligible = !!zone && (zone.coverage === 'full' || !!locality)
  const availability = schedule(config,settings,orders,time,eligible && zone ? {zone,locality,area:locality?.name ?? zone.name} : undefined)
  const normalized = query.trim().toLocaleLowerCase()
  const matches = active.filter(item => !normalized || (item.name+' '+item.pin).toLowerCase().includes(normalized) || localitiesFor(config,item.id).some(loc => [loc.name,...loc.aliases].some(name => name.toLowerCase().includes(normalized))))
  const areaList = useRef<HTMLDivElement>(null)
  const request = useRef<AbortController | null>(null)
  const alive = useRef(true)
  useEffect(() => { alive.current = true; return () => { alive.current = false; request.current?.abort() } },[])
  function choose(zone: Zone, suggested = '') {
    setPin(zone.pin);setCheckedPin(zone.pin);setError('');setUnsupported(false)
    setLocalityId(suggested || (selection && 'zoneId' in selection && selection.zoneId === zone.id ? selection.localityId ?? '' : ''))
  }
  function browse() {
    if (unsupported) confirm({ pin:checkedPin,unsupported:true })
    else close()
  }
  function checkPin() {
    const value = pin.trim()
    setHint('');setError('');setCheckedPin('');setUnsupported(false)
    if (!isPin(value)) { setError(value ? 'Enter exactly six numeric digits.' : 'Enter a PIN code to check delivery.');return }
    setBusy('pin')
    queueMicrotask(() => {
      if (!alive.current) return
      const match = zoneForPin(config,value)
      if (match) choose(match)
      else {setCheckedPin(value);setUnsupported(true)}
      setBusy('')
    })
  }
  async function detect() {
    if (gpsAttempted || busy) return
    setGpsAttempted(true);setError('');setHint('')
    if (!navigator.geolocation) {setError('Location detection is unavailable in this browser. Enter the delivery PIN code below.');return}
    setBusy('gps')
    navigator.geolocation.getCurrentPosition(async position => {
      if (!alive.current) return
      try {
        if (position.coords.accuracy > 1500) {setError('Your location is too approximate for a suggestion. Enter the delivery PIN code below.');return}
        const endpoint = process.env.NEXT_PUBLIC_REVERSE_GEOCODE_URL
        if (!endpoint) {setHint('Location detected. Automatic address lookup isn’t configured for this demo. Enter the delivery PIN code below.');return}
        const url = new URL(endpoint,window.location.origin)
        url.searchParams.set('lat',String(position.coords.latitude))
        url.searchParams.set('lon',String(position.coords.longitude))
        request.current = new AbortController()
        const response = await fetch(url,{ signal:AbortSignal.any([request.current.signal,AbortSignal.timeout(8000)]) })
        if (!response.ok) throw Error('lookup failed')
        const result = await response.json() as { pin?: string; locality?: string }
        if (!alive.current) return
        const match = typeof result.pin === 'string' ? zoneForPin(config,result.pin) : undefined
        if (!match) {setHint('Your current location is outside our available delivery areas. You can still enter a different delivery address.');return}
        const name = typeof result.locality === 'string' ? result.locality.trim().toLowerCase() : ''
        const suggestion = localitiesFor(config,match.id).find(loc => [loc.name,...loc.aliases].some(label => label.toLowerCase() === name))
        choose(match,suggestion?.id)
        setHint('Review this suggested delivery location, or enter a different address.')
      } catch {if (alive.current) setError('We couldn’t look up your address. Enter the delivery PIN code manually.')}
      finally {if (alive.current) setBusy('')}
    }, locationError => {
      if (!alive.current) return
      setBusy('')
      setError(locationError.code === 1 ? 'Location permission was denied. Enter the delivery PIN code manually.' :
        locationError.code === 3 ? 'Location detection timed out. Enter the delivery PIN code manually.' :
        'Your current location is unavailable. Check location services or enter the delivery PIN code manually.')
    },{ timeout:9000,maximumAge:30000,enableHighAccuracy:false })
  }
  return <Overlay title="Where should we deliver your fresh fish?" open={open} onClose={close} variant="location">
    <div className="delivery-picker">
      <div className="delivery-intro"><motion.span className="delivery-pin" initial={{ y:-8,opacity:0 }} animate={{ y:0,opacity:1 }}><MapPin size={27}/></motion.span><p>Order today and enjoy freshly delivered fish tomorrow morning.</p></div>
      <button className="btn secondary full" onClick={detect} disabled={gpsAttempted || !!busy}><LocateFixed size={18}/>{busy === 'gps' ? 'Detecting your location…' : 'Use My Current Location'}</button>
      <form className="pin-check" onSubmit={event => {event.preventDefault();checkPin()}}><label className="field">Delivery PIN code<input autoComplete="postal-code" inputMode="numeric" placeholder="Enter six digits" value={pin} onChange={event => setPin(event.target.value)} aria-invalid={!!error && !checkedPin}/></label><button className="btn primary" disabled={!!busy}>{busy === 'pin' ? 'Checking…' : 'Check Availability'}</button></form>
      {hint && <p role="status">{hint}</p>}{error && <p className="notice" role="alert">{error}</p>}
      {unsupported && <div className="notice" role="status"><strong>We&apos;re not in your area yet!</strong><p>We currently deliver to selected locations in {active.map(item => item.name).join(', ') || 'no active zones'}.</p><div className="form-actions"><button className="btn secondary" onClick={() => {setUnsupported(false);setPin('');document.querySelector<HTMLInputElement>('.pin-check input')?.focus()}}>Change Location</button><button className="btn secondary" onClick={() => {setQuery('');areaList.current?.querySelector<HTMLElement>('input')?.focus()}}>View Available Areas</button></div></div>}
      {zone && <section className="delivery-match"><strong>{localities.length || zone.coverage === 'full' ? 'Great news! We deliver to your area.' : 'No approved localities are active for this PIN.'}</strong><p>{zone.name} · {zone.pin}</p>
        <label className="field">{zone.coverage === 'full' ? 'Locality (optional)' : 'Choose an approved locality'}<select aria-label={zone.coverage === 'full' ? 'Locality (optional)' : 'Choose an approved locality'} value={localityId} onChange={event => setLocalityId(event.target.value)}><option value="">{zone.coverage === 'full' ? 'Entire PIN code' : 'Select locality'}</option>{localities.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
        <p>{zone.fee ? money(zone.fee) + ' delivery' : 'Free delivery'} · {money(zone.minimum)} minimum{zone.freeAt !== null && zone.fee > 0 ? ' · Free from ' + money(zone.freeAt) : ''}</p>
        {eligible && <p><Truck size={17}/> {availability.dates[0] ? dateLabel(availability.dates[0]) + ' · ' + availability.window : availability.reason}</p>}
        <button className="btn primary full" disabled={!eligible} onClick={() => confirm({zoneId:zone.id,localityId:locality?.id,pin:zone.pin,area:locality?.name ?? zone.name,confirmed:true,validatedAt:new Date().toISOString()})}><Check size={17}/> Confirm Location</button>
      </section>}
      <div ref={areaList}><label className="field"><span className="delivery-inline"><Search size={16}/> Search by area or locality</span><input type="search" placeholder="Search delivery areas" value={query} onChange={e => setQuery(e.target.value)}/></label>
        <div className="delivery-zones">{matches.map(item => <motion.button type="button" whileTap={{ scale:.98 }} key={item.id} aria-pressed={zone?.id === item.id} onClick={() => {setHint('');const match = normalized && localitiesFor(config,item.id).find(loc => [loc.name,...loc.aliases].some(name => name.toLowerCase() === normalized));choose(item,match ? match.id : undefined);requestAnimationFrame(() => document.querySelector<HTMLElement>('.delivery-match select')?.focus())}}><MapPin size={19}/><span><strong>{item.name}</strong><small>{item.pin} · {item.coverage === 'full' || localitiesFor(config,item.id).length ? 'Available' : 'Unavailable'}</small></span></motion.button>)}</div>
        {!matches.length && <p>No delivery areas match your search.</p>}
      </div>
      <button className="btn secondary full" onClick={browse}>Continue Browsing</button>
    </div>
  </Overlay>
}

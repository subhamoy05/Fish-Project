import { NextResponse } from 'next/server'

export const dynamic = 'force-dynamic'

type PhotonFeature = {
  geometry?: { coordinates?: [number, number] }
  properties?: {
    name?: string
    street?: string
    housenumber?: string
    district?: string
    locality?: string
    city?: string
    state?: string
    postcode?: string
    country?: string
  }
}

function formatPhotonResult(feature: PhotonFeature) {
  const coords = feature.geometry?.coordinates
  const props = feature.properties ?? {}
  const lng = typeof coords?.[0] === 'number' ? coords[0] : null
  const lat = typeof coords?.[1] === 'number' ? coords[1] : null
  const parts = [
    props.name,
    props.street,
    props.district || props.locality,
    props.city,
    props.state,
    props.postcode,
  ].filter(Boolean)

  return {
    label: parts.join(', ') || 'Selected location',
    street: [props.housenumber, props.street || props.name].filter(Boolean).join(' '),
    area: props.district || props.locality || props.name || '',
    city: props.city || '',
    state: props.state || '',
    pin: props.postcode && /^\d{6}$/.test(props.postcode) ? props.postcode : '',
    latitude: lat,
    longitude: lng,
  }
}

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url)
  const q = searchParams.get('q')?.trim()
  const latParam = searchParams.get('lat')
  const lngParam = searchParams.get('lng')

  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), 5000)

  try {
    if (q) {
      const url = new URL('https://photon.komoot.io/api/')
      url.searchParams.set('q', q)
      // Bias toward North 24 Parganas / Kolkata (Sodepur, Agarpara, Kamarhati, Belgharia)
      url.searchParams.set('lat', '22.685')
      url.searchParams.set('lon', '88.385')
      url.searchParams.set('limit', '6')

      const res = await fetch(url.toString(), {
        signal: controller.signal,
        headers: { Accept: 'application/json' },
        cache: 'no-store',
      })
      if (!res.ok) {
        return NextResponse.json({ results: [], error: 'Search provider unavailable' }, { status: 502 })
      }
      const data = (await res.json()) as { features?: PhotonFeature[] }
      const results = (data.features ?? [])
        .map(formatPhotonResult)
        .filter(r => r.latitude !== null && r.longitude !== null)
      return NextResponse.json({ results })
    }

    if (latParam && lngParam) {
      const lat = Number(latParam)
      const lng = Number(lngParam)
      if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
        return NextResponse.json({ error: 'Invalid coordinates' }, { status: 400 })
      }
      const url = new URL('https://photon.komoot.io/reverse')
      url.searchParams.set('lat', String(lat))
      url.searchParams.set('lon', String(lng))

      const res = await fetch(url.toString(), {
        signal: controller.signal,
        headers: { Accept: 'application/json' },
        cache: 'no-store',
      })
      if (!res.ok) {
        return NextResponse.json({ result: null, error: 'Reverse geocoding unavailable' }, { status: 502 })
      }
      const data = (await res.json()) as { features?: PhotonFeature[] }
      const first = data.features?.[0]
      return NextResponse.json({ result: first ? formatPhotonResult(first) : null })
    }

    return NextResponse.json({ error: 'Provide q or lat/lng' }, { status: 400 })
  } catch (err) {
    const isAbort = err instanceof Error && err.name === 'AbortError'
    return NextResponse.json(
      { results: [], result: null, error: isAbort ? 'Geocoding request timed out' : 'Geocoding failed' },
      { status: 504 }
    )
  } finally {
    clearTimeout(timer)
  }
}

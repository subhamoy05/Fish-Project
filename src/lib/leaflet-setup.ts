'use client'

import L from 'leaflet'

let initialized = false

/**
 * Fixes Leaflet's default marker icon paths in Next.js by using inline SVG data URIs,
 * avoiding 404s on /marker-icon.png in bundled environments.
 */
export function ensureLeafletIcons() {
  if (initialized || typeof window === 'undefined') return
  initialized = true

  const pinSvg = encodeURIComponent(`
    <svg xmlns="http://www.w3.org/2000/svg" width="32" height="42" viewBox="0 0 32 42" fill="none">
      <path d="M16 1C7.716 1 1 7.716 1 16c0 10.5 15 24.5 15 24.5S31 26.5 31 16C31 7.716 24.284 1 16 1z" fill="#0f766e" stroke="#ffffff" stroke-width="2"/>
      <circle cx="16" cy="16" r="5.5" fill="#ffffff"/>
    </svg>
  `)

  const shadowSvg = encodeURIComponent(`
    <svg xmlns="http://www.w3.org/2000/svg" width="32" height="12" viewBox="0 0 32 12" fill="none">
      <ellipse cx="16" cy="6" rx="12" ry="4" fill="rgba(15, 23, 42, 0.25)"/>
    </svg>
  `)

  L.Icon.Default.mergeOptions({
    iconUrl: `data:image/svg+xml;utf8,${pinSvg}`,
    iconRetinaUrl: `data:image/svg+xml;utf8,${pinSvg}`,
    shadowUrl: `data:image/svg+xml;utf8,${shadowSvg}`,
    iconSize: [32, 42],
    iconAnchor: [16, 41],
    popupAnchor: [0, -38],
    shadowSize: [32, 12],
    shadowAnchor: [16, 6],
  })
}

export function createDeliveryPinIcon(color = '#0f766e') {
  const svg = encodeURIComponent(`
    <svg xmlns="http://www.w3.org/2000/svg" width="34" height="44" viewBox="0 0 34 44" fill="none">
      <path d="M17 1.5C8.44 1.5 1.5 8.44 1.5 17c0 11.2 15.5 25.2 15.5 25.2S32.5 28.2 32.5 17C32.5 8.44 25.56 1.5 17 1.5z" fill="${color}" stroke="#ffffff" stroke-width="2.5"/>
      <circle cx="17" cy="17" r="5.5" fill="#ffffff"/>
    </svg>
  `)
  return L.icon({
    iconUrl: `data:image/svg+xml;utf8,${svg}`,
    iconSize: [34, 44],
    iconAnchor: [17, 43],
    popupAnchor: [0, -38],
  })
}

export function createGpsDotIcon() {
  return L.divIcon({
    className: 'tm-gps-dot-icon',
    html: `<span style="display:block;width:16px;height:16px;border-radius:9999px;background:#2563eb;border:3px solid #ffffff;box-shadow:0 0 0 4px rgba(37,99,235,0.25);"></span>`,
    iconSize: [16, 16],
    iconAnchor: [8, 8],
  })
}

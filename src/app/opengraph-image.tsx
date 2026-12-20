import { ImageResponse } from 'next/og'
import { BRAND } from '../lib/brand'

export const alt = 'RojFresh — Fresh Fish Delivery Every Morning'
export const size = { width: 1200, height: 630 }
export const contentType = 'image/png'

export default function OpenGraphImage() {
  return new ImageResponse(
    <div style={{ width: '100%', height: '100%', display: 'flex', flexDirection: 'column', justifyContent: 'center', padding: 80, background: BRAND.colors.primary, color: BRAND.colors.white }}>
      <div style={{ display: 'flex', fontSize: 92, fontWeight: 700 }}><span>Roj</span><span style={{ color: BRAND.colors.accent }}>Fresh</span></div>
      <div style={{ fontSize: 48, marginTop: 24 }}>{BRAND.marketingTagline}</div>
      <div style={{ fontSize: 28, marginTop: 18, color: BRAND.colors.accent }}>{BRAND.tagline}</div>
    </div>,
    size,
  )
}

import type { MetadataRoute } from 'next'
import { BRAND } from '../lib/brand'

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: BRAND.name,
    short_name: BRAND.name,
    description: 'Fresh fish and morning home delivery from RojFresh.',
    start_url: '/',
    display: 'standalone',
    background_color: '#FFFFFF',
    theme_color: '#0755B5',
    icons: [
      { src: '/rojfresh-icon-192.png?v=rf1', sizes: '192x192', type: 'image/png', purpose: 'any' },
      { src: '/rojfresh-icon-512.png?v=rf1', sizes: '512x512', type: 'image/png', purpose: 'any' },
      { src: '/maskable-icon-512.png?v=rf1', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
  }
}

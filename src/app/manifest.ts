import type { MetadataRoute } from 'next'
import { BRAND } from '../lib/brand'

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: BRAND.name,
    short_name: BRAND.name,
    description: BRAND.tagline,
    start_url: '/',
    display: 'standalone',
    background_color: BRAND.colors.background,
    theme_color: BRAND.colors.primary,
    icons: [
      { src: '/rojfresh-icon-192.png', sizes: '192x192', type: 'image/png' },
      { src: '/rojfresh-icon-512.png', sizes: '512x512', type: 'image/png' },
    ],
  }
}

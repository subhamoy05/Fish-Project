export const BRAND = {
  name: 'RojFresh',
  bengaliName: 'রোজফ্রেশ',
  tagline: 'Freshness, Every Morning.',
  bengaliTagline: 'রোজ তাজা, রোজ ভরসা।',
  marketingTagline: 'Order Today. Fresh Tomorrow.',
  colors: {
    primary: '#0755B5',
    accent: '#008FE5',
    background: '#FFFFFF',
    foreground: '#102A43',
    white: '#FFFFFF',
  },
} as const

export const brandCopy = {
  en: {
    headline: 'Order Today. Fresh Tomorrow.',
    description: 'Fresh fish, cleaned your way and delivered in your next available morning window.',
    shop: 'Shop Fresh Fish',
  },
  bn: {
    headline: 'আজ অর্ডার করুন, তাজা মাছ পান।',
    description: 'আপনার পছন্দমতো পরিষ্কার করা তাজা মাছ পরবর্তী উপলব্ধ সকালে পৌঁছে যাবে।',
    shop: 'তাজা মাছ কিনুন',
  },
} as const

// Present legacy brand values from stored website settings without changing records.
export function currentBrandText(value: string): string {
  return value.replace(/\bTaza\s*Machh?\b/gi, BRAND.name)
}

const aliases: Record<string, string[]> = {
  rohu: ['rohu', 'rui'], katla: ['katla', 'catla'], hilsa: ['hilsa', 'ilish'],
  prawns: ['prawns', 'prawn', 'shrimp', 'chingri'], bhetki: ['bhetki', 'vetki', 'barramundi'],
  bata: ['bata'], tilapia: ['tilapia'], mourala: ['mourala', 'morola', 'mola'], magur: ['magur'], koi: ['koi'],
  pabda: ['pabda'], tangra: ['tangra'], pomfret: ['pomfret'],
}

/** Match only known species; never substitute an unrelated fish photograph. */
export function matchingFishImage(slug = '', detail = false): string | null {
  const normalized = slug.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')
  const productPhotos: Record<string, string> = {
    'tiger-prawn': '/fish/tiger-prawn.webp',
    'medium-prawn': '/fish/medium-prawn.webp',
    'golda-prawn': '/fish/golda-prawn.webp',
    'mud-crab': '/fish/mud-crab.jpg',
    mrigal: '/fish/mrigal.jpg',
    pangas: '/fish/pangas.jpg',
    parshe: '/fish/parshe.jpg',
    chital: '/fish/chital.jpg',
    aar: '/fish/aar.jpg',
  }
  if (productPhotos[normalized]) return productPhotos[normalized]
  const words = slug.toLowerCase().split(/[^a-z]+/)
  const species = Object.entries(aliases).find(([, names]) => names.some(name => words.includes(name)))?.[0]
  return species ? `/fish/${species}${detail ? '-detail' : ''}.webp` : null
}

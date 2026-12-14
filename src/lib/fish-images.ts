const aliases: Record<string, string[]> = {
  rohu: ['rohu', 'rui'], katla: ['katla', 'catla'], hilsa: ['hilsa', 'ilish'],
  prawns: ['prawns', 'prawn', 'shrimp', 'chingri'], bhetki: ['bhetki', 'vetki', 'barramundi'],
  bata: ['bata'], tilapia: ['tilapia'], mourala: ['mourala', 'morola'], magur: ['magur'], koi: ['koi'],
  pabda: ['pabda'], tangra: ['tangra'], pomfret: ['pomfret'],
}

/** Match only known species; never substitute an unrelated fish photograph. */
export function matchingFishImage(slug = '', detail = false): string | null {
  const words = slug.toLowerCase().split(/[^a-z]+/)
  const species = Object.entries(aliases).find(([, names]) => names.some(name => words.includes(name)))?.[0]
  return species ? `/fish/${species}${detail ? '-detail' : ''}.webp` : null
}

const groups = [
  ['katla', 'catla', 'कतला', 'কাতলা', 'কাতল'],
  ['rui', 'rohu', 'रोहू', 'रुई', 'রুই'],
  ['ilish', 'hilsa', 'हिलसा', 'ইলিশ'],
  ['chingri', 'prawn', 'shrimp', 'झींगा', 'চিংড়ি'],
  ['pabda', 'पाबदा', 'পাবদা'],
  ['bhetki', 'vetki', 'भेटकी', 'ভেটকি'],
  ['tangra', 'टांगरा', 'ট্যাংরা'],
  ['tilapia', 'तिलापिया', 'তেলাপিয়া'],
  ['magur', 'मागुर', 'মাগুর'],
  ['koi', 'কৈ'],
  ['bata', 'বাটা'],
  ['mourala', 'মৌরলা'],
]
const normalize = (text: string) => text.normalize('NFC').trim().toLowerCase()

export function matchesFish(product: {
  name: string; bn?: string; hi?: string; aliases: string[]; category: string; note: string
}, term: string) {
  const query = normalize(term).replace(/\s+(মাছ|मछली)$/u, '')
  if (!query) return true
  const names = normalize([product.name, product.bn, product.hi, ...product.aliases].join(' '))
  if (names.includes(query) || normalize(product.category + ' ' + product.note).includes(query)) return true
  return groups.some(group => group.some(alias => normalize(alias).startsWith(query)) &&
    group.some(alias => names.includes(normalize(alias))))
}

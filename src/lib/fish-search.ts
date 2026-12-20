const groups = [
  ['katla','catla','কাতলা','কাতল'],
  ['rui','rohu','রুই'],
  ['ilish','hilsa','ইলিশ'],
  ['chingri','prawn','shrimp','চিংড়ি'],
  ['pabda','পাবদা'],
  ['bhetki','vetki','ভেটকি'],
]
const normalize = (text: string) => text.normalize('NFC').trim().toLowerCase()
export function matchesFish(product: {name:string; bn?:string; aliases:string[]; category:string; note:string}, term:string) {
  const query = normalize(term).replace(/\s+মাছ$/u,'')
  const names = normalize([product.name, product.bn, ...product.aliases].join(' '))
  if (names.includes(query) || normalize(product.category+' '+product.note).includes(query)) return true
  return groups.some(group => group.some(alias => normalize(alias).startsWith(query)) &&
    group.some(alias => names.includes(normalize(alias))))
}

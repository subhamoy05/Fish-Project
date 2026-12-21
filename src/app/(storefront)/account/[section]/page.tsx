import { accountTitles } from '@/components/account/routes'

export const dynamicParams = false
export function generateStaticParams() {
  return Object.keys(accountTitles).filter(key => key !== 'overview').map(section => ({ section }))
}

export { default } from '../page'

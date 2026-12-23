import 'server-only'
import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto'

export function protectRefundDestination(method: string, input: Record<string, unknown>) {
  const key = Buffer.from(process.env.REFUND_DESTINATION_KEY ?? '', 'base64')
  if (key.length !== 32) throw new Error('Refund destination collection is unavailable.')
  const get = (name: string) => typeof input[name] === 'string' ? (input[name] as string).trim() : ''
  let data: Record<string, string>
  let mask: string
  if (method === 'upi') {
    const upi = get('upi').toLowerCase()
    if (!/^[a-z0-9._-]{2,256}@[a-z0-9.-]{2,64}$/.test(upi) || upi !== get('confirm').toLowerCase())
      throw new Error('Enter matching, valid UPI IDs.')
    data = { upi, holder: get('holder').slice(0, 100) }
    mask = upi.slice(0, 2) + '•••@' + upi.split('@')[1]
  } else if (method === 'bank') {
    const account = get('account')
    const ifsc = get('ifsc').toUpperCase()
    const holder = get('holder')
    if (!/^\d{9,18}$/.test(account) || account !== get('confirm') || !/^[A-Z]{4}0[A-Z0-9]{6}$/.test(ifsc) || !holder || holder.length > 100)
      throw new Error('Enter matching account numbers, holder name and a valid IFSC.')
    data = { account, ifsc, holder }
    mask = 'Bank ••••' + account.slice(-4)
  } else throw new Error('Invalid refund method.')
  const iv = randomBytes(12)
  const cipher = createCipheriv('aes-256-gcm', key, iv)
  const encrypted = Buffer.concat([cipher.update(JSON.stringify(data), 'utf8'), cipher.final()])
  return { ciphertext: Buffer.concat([iv, cipher.getAuthTag(), encrypted]).toString('base64'), mask }
}

export function revealRefundDestination(value: string) {
  const key = Buffer.from(process.env.REFUND_DESTINATION_KEY ?? '', 'base64')
  if (key.length !== 32) throw new Error('Refund destination collection is unavailable.')
  const bytes = Buffer.from(value, 'base64')
  const decipher = createDecipheriv('aes-256-gcm', key, bytes.subarray(0, 12))
  decipher.setAuthTag(bytes.subarray(12, 28))
  return JSON.parse(Buffer.concat([decipher.update(bytes.subarray(28)), decipher.final()]).toString('utf8')) as Record<string, string>
}

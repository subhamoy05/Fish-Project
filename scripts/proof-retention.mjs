// Owner maintenance command. Never run as part of setup.
import { createClient } from '@supabase/supabase-js'
const days = Number(process.env.PROOF_RETENTION_DAYS)
if (!Number.isSafeInteger(days) || days < 1)
  throw Error('Set PROOF_RETENTION_DAYS')
const db = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL,
  process.env.SUPABASE_SERVICE_ROLE_KEY,
  { auth: { persistSession: false, autoRefreshToken: false } },
)
const bucket = db.storage.from('delivery-proofs')
const apply = process.argv.includes('--apply')
async function list(prefix) {
  const all = []
  for (let offset = 0; ; offset += 100) {
    const { data, error } = await bucket.list(prefix, { limit: 100, offset })
    if (error) throw Error('Listing failed')
    all.push(...data)
    if (data.length < 100) return all
  }
}
let count = 0
for (const folder of await list('')) {
  if (!/^[a-f0-9-]{36}$/.test(folder.name)) continue
  const { data: a, error } = await db
    .from('stop_attempts')
    .select('id,closed,hold,order_id,stop_cash(state)')
    .eq('id', folder.name)
    .maybeSingle()
  if (error) throw Error('Cannot verify hold')
  if (!a || a.hold) continue
  const { data: holds, error: e } = await db
    .from('stop_attempts')
    .select('id')
    .eq('order_id', a.order_id)
    .eq('hold', true)
  if (e) throw Error('Cannot verify related attempts')
  if (
    holds.length ||
    [a.stop_cash]
      .flat()
      .some((c) => c && !['confirmed', 'returned'].includes(c.state))
  )
    continue
  for (const file of await list(folder.name)) {
    if (
      !/^[a-f0-9-]{36}\.jpg$/.test(file.name) ||
      !(Date.parse(file.created_at) < Date.now() - 86400000)
    )
      continue
    const path = folder.name + '/' + file.name
    const proof = await db
      .from('delivery_proofs')
      .select('id')
      .eq('photo_path', path)
      .maybeSingle()
    if (proof.error) throw Error('Proof lookup failed')
    if (
      proof.data &&
      !(a.closed && Date.parse(a.closed) < Date.now() - days * 86400000)
    )
      continue
    count++
    if (!apply) continue
    if ((await bucket.remove([path])).error) throw Error('Cleanup failed')
    if (
      proof.data &&
      (
        await db
          .from('delivery_proofs')
          .update({ state: 'purged', photo_path: null })
          .eq('id', proof.data.id)
      ).error
    )
      throw Error('Update failed')
  }
}
console.log(apply ? 'Removed' : 'Eligible', count)

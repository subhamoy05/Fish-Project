import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'
import ts from 'typescript'
import { deliveryAccountState, findDeliveryAccount, normalizeDeliveryEmail } from '../src/lib/delivery-account.ts'
import { resolveAppOrigin } from '../src/lib/app-origin.ts'

const email = 'rider@example.invalid'
const verified = { id: 'user-1', email, email_confirmed_at: '2026-01-01' }
const unverified = { ...verified, email_confirmed_at: null }
const partner = { id: 'partner-1', user_id: verified.id, invite_email: email, invited_at: null, is_active: true }

test('classifies new, verified, unverified and all partner states', () => {
  for (const [user, record, state] of [
    [null, null, 'new'], [verified, null, 'existing'], [unverified, null, 'unverified'],
    [verified, partner, 'active'], [unverified, partner, 'pending'],
    [verified, { ...partner, is_active: false }, 'suspended'],
    [verified, { ...partner, user_id: 'different' }, 'conflict'],
  ]) assert.equal(deliveryAccountState(user, record), state)
  assert.equal(normalizeDeliveryEmail(' RIDER@EXAMPLE.INVALID '), email)
  assert.equal(normalizeDeliveryEmail('invalid'), null)
})

function fixture({ users = [], partners = [], lookupError = false, inviteError = null, roleError = false, missingRole = false } = {}) {
  const calls = []
  const db = {
    auth: { admin: {
      listUsers: async ({ page }) => ({ data: { users: page === 1 ? users : [] }, error: lookupError ? Error() : null }),
      inviteUserByEmail: async (address, options) => {
        calls.push(['invite', address, options.redirectTo])
        return { data: { user: { ...unverified, email: address } }, error: inviteError }
      },
      getUserById: async id => ({ data: { user: users.find(u => u.id === id) } }),
    } },
    from(table) {
      let filters = [], operation = 'read', payload
      const query = {
        select() { return this },
        eq(key, value) { filters.push([key, value]); return this },
        ilike(key, value) { filters.push([key, value]); return this },
        insert(value) { operation = 'insert'; payload = value; return this },
        update(value) { operation = 'update'; payload = value; return this },
        async upsert(value) { calls.push(['role', value]); return { error: roleError ? Error() : null } },
        async single() {
          if (operation === 'insert') { calls.push(['insert', payload]); return { data: { id: 'new-partner' } } }
          return { data: partners[0] }
        },
        async maybeSingle() {
          if (table === 'user_roles') return { data: missingRole ? null : { role: 'delivery_staff' } }
          calls.push(['update', payload]); return { data: { id: 'partner-1' } }
        },
        then(resolve, reject) {
          if (operation === 'update') calls.push(['update', payload])
          const rows = table === 'delivery_partners' ? partners.filter(p => filters.every(([k, v]) => p[k] === v)) : []
          return Promise.resolve({ data: rows, error: null }).then(resolve, reject)
        },
      }
      return query
    },
  }
  return { db, calls }
}

const source = readFileSync('src/app/api/admin/delivery-partners/route.ts', 'utf8')
const js = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText
async function post(f, body, { authorized = true, env = { APP_ORIGIN: 'https://store.example.invalid' } } = {}) {
  const exports = {}
  runInNewContext(js, {
    exports, URL, Response, console, process: { env },
    require: name => name === 'next/server' ? { NextResponse: Response }
      : name === '@/lib/app-origin' ? { resolveAppOrigin }
      : name === '@/lib/delivery-account' ? { findDeliveryAccount, normalizeDeliveryEmail }
      : { requireStaffRole: async () => authorized ? { ok: true, user: { id: 'admin' }, admin: f.db }
        : { ok: false, response: Response.json({ error: 'Forbidden' }, { status: 403 }) },
      writeAuditLog: async () => {} },
  })
  const response = await exports.POST(new Request('https://store.example.invalid/api/admin/delivery-partners', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'create_partner', email, name: 'Rider', phone: '9000000000', ...body }),
  }))
  return { status: response.status, ...await response.json() }
}

test('verified account needs confirmation and links without invitation or customer role changes', async () => {
  const f = fixture({ users: [verified] })
  assert.equal((await post(f, {})).status, 409)
  assert.equal(f.calls.length, 0)
  assert.equal((await post(f, { confirmed: true })).status, 200)
  assert.equal(f.calls.some(c => c[0] === 'invite'), false)
  assert.equal(f.calls.find(c => c[0] === 'role')[1].user_id, verified.id)
  assert.equal(f.calls.find(c => c[0] === 'role')[1].role, 'delivery_staff')
})

test('new account sends secure invitation, while failures never create a partner', async () => {
  const f = fixture()
  assert.equal((await post(f, {})).status, 200)
  assert.equal(f.calls[0][2], 'https://store.example.invalid/auth/accept-invite')
  const limited = fixture({ inviteError: { status: 429, message: 'limited' } })
  assert.equal((await post(limited, {})).status, 429)
  assert.equal(limited.calls.some(c => c[0] === 'insert'), false)
  const noOrigin = fixture()
  assert.equal((await post(noOrigin, {}, { env: {} })).status, 503)
})

test('existing partners cannot be duplicated and suspended partners can reactivate', async () => {
  for (const record of [partner, { ...partner, is_active: false }]) {
    const f = fixture({ users: [verified], partners: [record] })
    assert.equal((await post(f, { confirmed: true })).status, 409)
    assert.equal(f.calls.length, 0)
  }
  const f = fixture({ users: [verified], partners: [{ ...partner, is_active: false }] })
  assert.equal((await post(f, { action: 'reactivate', deliveryPartnerId: partner.id })).status, 200)
  assert.ok(f.calls.some(c => c[0] === 'update' && c[1].is_active))
})

test('pending invitations can be resent without creating another partner', async () => {
  const f = fixture({ users: [unverified], partners: [{ ...partner, invited_at: '2020-01-01' }] })
  const result = await post(f, { action: 'resend', deliveryPartnerId: partner.id })
  assert.equal(result.status, 200)
  assert.equal(f.calls.filter(c => c[0] === 'invite').length, 1)
  assert.equal(f.calls.some(c => c[0] === 'insert'), false)
})

test('a linked account missing its delivery role can restore access', async () => {
  const f = fixture({ users: [verified], partners: [partner], missingRole: true })
  assert.equal((await findDeliveryAccount(f.db, email)).state, 'access_missing')
  assert.equal((await post(f, { action: 'reactivate', deliveryPartnerId: partner.id })).status, 200)
  assert.ok(f.calls.some(c => c[0] === 'role' && c[1].role === 'delivery_staff'))
  assert.equal(f.calls.some(c => c[0] === 'invite' || c[0] === 'insert'), false)
})

test('authorization and lookup failures fail closed; role failure suspends new partner', async () => {
  const f = fixture()
  assert.equal((await post(f, {}, { authorized: false })).status, 403)
  assert.equal(f.calls.length, 0)
  const broken = fixture({ lookupError: true })
  await assert.rejects(findDeliveryAccount(broken.db, email), /lookup unavailable/)
  assert.equal((await post(broken, {})).status, 500)
  assert.equal(broken.calls.length, 0)
  const role = fixture({ users: [verified], roleError: true })
  assert.equal((await post(role, { confirmed: true })).status, 409)
  assert.ok(role.calls.some(c => c[0] === 'update' && c[1].is_active === false))
})

test('lookup endpoint requires staff authorization and returns only status and partner ID', async () => {
  const source = readFileSync('src/app/api/admin/delivery-partners/lookup/route.ts', 'utf8')
  const code = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText
  const f = fixture({ users: [verified] })
  let authorized = false
  const exports = {}
  runInNewContext(code, { exports, URL, Response, require: name => name === '@/lib/delivery-account'
    ? { findDeliveryAccount, normalizeDeliveryEmail }
    : { requireStaffRole: async () => authorized ? { ok: true, admin: f.db }
      : { ok: false, response: Response.json({ error: 'Forbidden' }, { status: 403 }) } },
  })
  const request = new Request('https://store.example.invalid/api/admin/delivery-partners/lookup?email=' + email)
  assert.equal((await exports.GET(request)).status, 403)
  authorized = true
  const response = await exports.GET(request)
  assert.equal(response.status, 200)
  assert.deepEqual(await response.json(), { state: 'existing', partnerId: null })
  assert.match(response.headers.get('cache-control'), /no-store/)
})

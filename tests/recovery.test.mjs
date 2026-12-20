import test from 'node:test'
import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'
import assert from 'node:assert/strict'
import { createClient } from '@supabase/supabase-js'
import { establishRecovery } from '../src/lib/recovery.ts'

const url = suffix => new URL('https://example.invalid/reset-password' + suffix)

test('homepage moves Dashboard fragments to reset before storefront auth', () => {
  const script = readFileSync(new URL('../src/instrumentation-client.ts', import.meta.url), 'utf8')
  for (const hash of ['#type=recovery&access_token=test', '#error_code=otp_expired', '#offers']) {
    const actions = []
    runInNewContext(script, {
      URLSearchParams,
      location: { pathname: '/', hash, search: '', replace: path => actions.push(path) },
      history: { replaceState: (_, __, path) => actions.push(path) },
    })
    if (hash === '#offers') assert.deepEqual(actions, [])
    else {
      assert.equal(actions[0], '/')
      assert.equal(actions[1].split('#')[0], '/reset-password')
      if (hash.includes('recovery')) assert.equal(actions[1], '/reset-password' + hash)
    }
  }
})

test('real Supabase PKCE recovery event binds only the exchanged session', async () => {
  let redirect
  const user = { id: 'test-user' }
  const { auth } = createClient('https://example.invalid', 'public-test', {
    auth: { flowType: 'pkce', autoRefreshToken: false, detectSessionInUrl: false },
    global: { fetch: async (input, options) => {
      const endpoint = new URL(input)
      if (endpoint.pathname.endsWith('/recover')) {
        redirect = new URL(endpoint.searchParams.get('redirect_to'))
        assert.ok(JSON.parse(options.body).code_challenge)
        return Response.json({})
      }
      if (endpoint.pathname.endsWith('/token')) {
        assert.ok(JSON.parse(options.body).code_verifier)
        return Response.json({ user, access_token: 'test', refresh_token: 'test', expires_in: 3600, token_type: 'bearer' })
      }
      assert.ok(endpoint.pathname.endsWith('/user'))
      return Response.json(user)
    } },
  })
  const { error } = await auth.resetPasswordForEmail('user@example.invalid', { redirectTo: url('?admin=1').href })
  assert.equal(error, null)
  redirect.searchParams.set('code', 'test')
  const check = await establishRecovery(auth, redirect)
  assert.equal(await check(), true)
  assert.equal(await establishRecovery(auth, url('')), null)
  assert.equal(await establishRecovery(auth, redirect), null)
})

test('dashboard recovery requires a verified token and rejects a changed login', async () => {
  let session = { access_token: 'previous' }
  const auth = {
    getSession: async () => ({ data: { session } }),
    getUser: async token => ({ data: { user: token === 'valid' ? { id: 'test' } : null } }),
    setSession: async value => ({ data: { session: session = value } }),
  }
  for (const suffix of ['#error_code=otp_expired', '#type=signup&access_token=valid&refresh_token=test',
    '#type=recovery&access_token=expired&refresh_token=test', '#type=recovery']) {
    assert.equal(await establishRecovery(auth, url(suffix)), null)
  }
  const check = await establishRecovery(auth, url('#type=recovery&access_token=valid&refresh_token=test'))
  assert.equal(await check(), true)
  session = { access_token: 'other' }
  assert.equal(await check(), false)
})

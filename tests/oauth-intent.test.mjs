import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'
import { rememberGoogleLogin, clearGoogleLogin, googleCallbackForFallback } from '../src/lib/oauth-intent.ts'

test('Google fallback requires a recent intent and preserves the safe destination', () => {
  const storage = new Map()
  globalThis.sessionStorage = {
    getItem: key => storage.get(key) ?? null,
    setItem: (key, value) => storage.set(key, value),
    removeItem: key => storage.delete(key),
  }
  const url = new URL('https://example.com/reset-password?code=abc&sb_flow_id=flow')
  assert.equal(googleCallbackForFallback(url), null)
  rememberGoogleLogin('/shop')
  const fragmentCallback = new URL(googleCallbackForFallback(new URL('https://example.com/reset-password#code=fragment&sb_flow_id=flow')))
  assert.equal(fragmentCallback.searchParams.get('code'), 'fragment')
  assert.equal(fragmentCallback.searchParams.get('next'), '/shop')
  rememberGoogleLogin('/checkout')
  const callback = new URL(googleCallbackForFallback(url))
  assert.equal(callback.pathname, '/auth/callback')
  assert.equal(callback.searchParams.get('code'), 'abc')
  assert.equal(callback.searchParams.get('sb_flow_id'), 'flow')
  assert.equal(callback.searchParams.get('next'), '/checkout')
  assert.equal(googleCallbackForFallback(url), null)
  rememberGoogleLogin('//evil.example')
  assert.equal(new URL(googleCallbackForFallback(url)).searchParams.get('next'), '/')
  rememberGoogleLogin('/shop')
  assert.equal(googleCallbackForFallback(new URL('https://example.com/reset-password?code=abc&type=recovery')), null)
  assert.equal(googleCallbackForFallback(new URL('https://example.com/reset-password?code=abc#error=bad')), null)
  for (const [key, value] of storage) {
    storage.set(key, JSON.stringify({ ...JSON.parse(value), created: 0 }))
  }
  assert.equal(googleCallbackForFallback(url), null)
  clearGoogleLogin()
  delete globalThis.sessionStorage
})

test('homepage routes a recent Google code to the OAuth callback', () => {
  const actions = []
  runInNewContext(readFileSync('src/instrumentation-client.ts', 'utf8'), {
    URLSearchParams, Date,
    sessionStorage: {
      getItem: () => JSON.stringify({ next: '/checkout', created: Date.now() }),
      removeItem() {},
    },
    document: { documentElement: { setAttribute() {} } },
    location: { pathname: '/', search: '?code=abc&sb_flow_id=flow', hash: '', replace: path => actions.push(path) },
    history: { replaceState() {} },
  })
  const callback = new URL(actions[0], 'https://example.com')
  assert.equal(callback.pathname, '/auth/callback')
  assert.equal(callback.searchParams.get('code'), 'abc')
  assert.equal(callback.searchParams.get('next'), '/checkout')
  assert.equal(callback.searchParams.get('sb_flow_id'), 'flow')
})

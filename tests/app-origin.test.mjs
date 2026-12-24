import test from 'node:test'
import assert from 'node:assert/strict'
import { resolveAppOrigin } from '../src/lib/app-origin.ts'

test('production auth uses the canonical site when APP_ORIGIN is stale', () => {
  assert.equal(resolveAppOrigin('https://example.invalid/auth/callback', {
    NODE_ENV: 'production', NEXT_PUBLIC_SITE_URL: 'https://fish-project-sigma.vercel.app/',
    APP_ORIGIN: 'https://rojfresh.vercel.app',
  }), 'https://fish-project-sigma.vercel.app')
  assert.equal(resolveAppOrigin('https://example.invalid', {
    NODE_ENV: 'production', APP_ORIGIN: 'http://localhost:3000',
  }), null)
  assert.equal(resolveAppOrigin('http://localhost:3000/auth/callback', {
    NODE_ENV: 'development',
  }), 'http://localhost:3000')
})

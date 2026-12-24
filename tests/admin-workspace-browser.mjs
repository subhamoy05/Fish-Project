// Isolated browser smoke test. All Supabase responses are local fixtures.
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { spawn } from 'node:child_process'
import { existsSync, mkdtempSync, cpSync, rmSync } from 'node:fs'
import { join, resolve, relative } from 'node:path'
import { chromium } from '@playwright/test'

const user = { id: '11111111-1111-4111-8111-111111111111', email: 'admin@example.test',
  aud: 'authenticated', role: 'authenticated', created_at: '2026-01-01T00:00:00Z' }
const summary = { orders: 2, paidPaise: 120000, authorizedPaise: 50000, pending: 1, tomorrow: 1,
  products: 2, customers: 3, serviceAreas: 1, lowStock: 1, pendingRefunds: 0,
  stockAlerts: [{ id: 'p1', name: { en: 'Rohu' }, grams: 1000 }],
  status: [{ status: 'confirmed', count: 2 }], daily: [], recent: [] }
let role = 'super_admin'
const mock = createServer((req, res) => {
  const path = new URL(req.url, 'http://localhost').pathname
  let body = []
  if (path === '/auth/v1/user') body = user
  else if (path === '/rest/v1/user_roles') body = [{ role, user_id: user.id }]
  else if (path === '/rest/v1/profiles' && req.headers.accept?.includes('vnd.pgrst.object')) body = { status: 'active' }
  else if (path === '/rest/v1/rpc/admin_dashboard_summary') body = summary
  else if (path === '/rest/v1/business_settings') body = null
  res.writeHead(200, { 'Content-Type': 'application/json', 'Content-Range': '*/0',
    'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*', 'Access-Control-Allow-Methods': 'GET,POST,OPTIONS' })
  res.end(JSON.stringify(body))
})
await new Promise(resolve => mock.listen(54329, '127.0.0.1', resolve))
// Use a separate project directory so an existing development server stays untouched.
const root = resolve('.')
const fixture = mkdtempSync(join(root, '.admin-browser-'))
for (const name of ['src','public','package.json','tsconfig.json','next-env.d.ts','postcss.config.mjs']) {
  cpSync(join(root, name), join(fixture, name), { recursive: true })
}
const server = spawn(process.execPath, [join(root, 'node_modules/next/dist/bin/next'), 'dev', '--webpack', '-p', '3124'], {
  cwd: fixture,
  env: { ...process.env, NEXT_PUBLIC_SUPABASE_URL: 'http://127.0.0.1:54329',
    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: 'test-key', SUPABASE_SERVICE_ROLE_KEY: 'test-service-key' },
  stdio: ['ignore', 'pipe', 'pipe'],
})
let output = ''
server.stdout.on('data', d => { output += d })
server.stderr.on('data', d => { output += d })
let browser
try {
  for (let i = 0; i < 120; i++) {
    try { await fetch('http://localhost:3124/admin'); break } catch {}
    if (server.exitCode !== null) throw new Error(output)
    await new Promise(r => setTimeout(r, 1000))
  }
  const chrome = ['C:/Program Files/Google/Chrome/Application/chrome.exe',
    'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'].find(existsSync)
  browser = await chromium.launch({ headless: true, ...(chrome ? { executablePath: chrome } : {}) })
  const context = await browser.newContext()
  const token = ['e30', Buffer.from(JSON.stringify({ sub: user.id, exp: Math.floor(Date.now()/1000) + 3600 })).toString('base64url'), 'signature'].join('.')
  const session = { access_token: token, refresh_token: 'test-refresh', expires_at: Math.floor(Date.now()/1000)+3600,
    expires_in: 3600, token_type: 'bearer', user }
  await context.addCookies([{ name: 'sb-127-auth-token', value: 'base64-' + Buffer.from(JSON.stringify(session)).toString('base64url'),
    url: 'http://localhost:3124' }])
  const page = await context.newPage()
  await page.goto('http://localhost:3124/admin')
  await page.getByRole('heading', { name: 'Operations overview' }).waitFor({ timeout: 60000 })
  await page.getByText('Paid ₹1,200').waitFor({ timeout: 60000 })
  for (const width of [320,375,390,430,768,1024,1366,1440,1920]) {
    await page.setViewportSize({ width, height: 900 })
    await page.waitForTimeout(200)
    const dimensions = await page.evaluate(() => ({ viewport: document.documentElement.clientWidth, scroll: document.documentElement.scrollWidth }))
    assert.ok(dimensions.scroll <= dimensions.viewport, 'Horizontal overflow at ' + width + ': ' + JSON.stringify(dimensions))
  }
  await page.keyboard.press('Control+k')
  await page.getByRole('textbox', { name: 'Search admin modules' }).fill('orders')
  await page.getByRole('button', { name: 'Orders & Fulfillment' }).click()
  await page.getByRole('heading', { name: 'Orders & Fulfillment' }).waitFor()
  await page.setViewportSize({ width: 375, height: 800 })
  await page.getByRole('button', { name: 'Open navigation' }).click()
  await page.getByRole('link', { name: 'Products', exact: true }).click()
  await page.getByRole('heading', { name: 'Products', exact: true }).waitFor()
  await page.getByRole('button', { name: 'Add Product' }).click()
  await page.getByLabel('English Name *').fill('Test Rohu')
  let submitted
  await page.route('**/api/admin/products', async route => {
    submitted = route.request().postDataJSON()
    await route.fulfill({ json: { product: {} } })
  })
  await page.getByRole('button', { name: 'Create & Publish Product' }).click()
  await page.getByText('Product created and synced to storefront').waitFor()
  assert.equal(submitted.nameEn, 'Test Rohu')
  await page.route(/\/api\/admin\/customers\?/, async route => {
    const params = new URL(route.request().url()).searchParams
    if (params.has('customer')) return route.fulfill({ json: { orders: [
      { id: 'order-1', reference: 'RF-TEST', status: 'confirmed', delivery_date: '2026-12-25', total_paise: 120000 },
    ], total: 1 } })
    return route.fulfill({ json: { customers: [{ id: user.id, fullName: 'Test Customer', mobileE164: '',
      preferredLanguage: 'en', status: 'active', createdAt: user.created_at, orderCount: 1,
      lifetimeSpendPaise: 120000, addresses: [] }], total: 26 } })
  })
  await page.getByRole('button', { name: 'Open navigation' }).click()
  await page.getByRole('link', { name: 'Customers, Reviews & Support' }).click()
  await page.getByText('Test Customer').waitFor()
  await page.getByRole('button', { name: 'Orders', exact: true }).click()
  await page.getByText('RF-TEST').waitFor()
  await page.getByRole('button', { name: 'Next', exact: true }).click()
  await page.getByText('Page 2 of 2').waitFor()
  role = 'admin'
  await page.goto('http://localhost:3124/admin')
  await page.getByRole('heading', { name: 'Operations overview' }).waitFor()
  await page.getByRole('button', { name: 'Open navigation' }).click()
  assert.equal(await page.getByRole('link', { name: 'System Health' }).count(), 0)
  await page.goto('http://localhost:3124/admin/health')
  // Streamed Next.js not-found responses can retain HTTP 200.
  await page.getByRole('heading', { name: 'This page got away.' }).waitFor()
  assert.equal(await page.getByRole('heading', { name: 'System Health' }).count(), 0)
  console.log('Admin browser smoke passed at nine widths, including navigation, form submission and role restrictions.')
} catch (err) {
  console.error(output.slice(-4000))
  throw err
} finally {
  await browser?.close()
  server.kill()
  await new Promise(resolve => {
    if (server.exitCode !== null || server.signalCode !== null) resolve()
    else server.once('exit', resolve)
  })
  mock.close()
  if (relative(root, fixture).startsWith('.admin-browser-')) rmSync(fixture, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 })
}

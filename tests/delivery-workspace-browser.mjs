// Isolated UI smoke test. No production API or Supabase instance is contacted.
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { cpSync, existsSync, mkdtempSync, mkdirSync, rmSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { chromium } from '@playwright/test'

const root = resolve('.')
const fixture = mkdtempSync(join(root, '.delivery-browser-'))
for (const name of ['src', 'public', 'package.json', 'tsconfig.json', 'next-env.d.ts', 'postcss.config.mjs']) {
  cpSync(join(root, name), join(fixture, name), { recursive: true })
}
const server = spawn(process.execPath, [join(root, 'node_modules/next/dist/bin/next'), 'dev', '--webpack', '-p', '3127'], {
  cwd: fixture, env: { ...process.env, DELIVERY_UI_PREVIEW: '1',
    NEXT_PUBLIC_SUPABASE_URL: '', NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: '' },
  stdio: ['ignore', 'pipe', 'pipe'],
})
let output = ''
server.stdout.on('data', d => { output += d })
server.stderr.on('data', d => { output += d })
let browser
try {
  const url = 'http://localhost:3127/delivery/ui-preview'
  let ready = false
  for (let i = 0; i < 120; i++) {
    try { const r = await fetch(url); if (r.ok) { ready = true; break } } catch {}
    if (server.exitCode !== null) break
    await new Promise(r => setTimeout(r, 1000))
  }
  assert.ok(ready, output)
  const executablePath = ['C:/Program Files/Google/Chrome/Application/chrome.exe',
    'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'].find(existsSync)
  browser = await chromium.launch({ headless: true, ...(executablePath ? { executablePath } : {}) })
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } })
  const now = new Date().toISOString()
  const date = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date())
  const order = (id, status, stage, due = 0) => ({
    id, reference: 'RF-' + id, date, slot: '09:00 – 11:00', area: 'Sodepur',
    status, stage, due, total: 120000, attempt: id, revision: 'revision',
    proof: false, verified: false, items: [{ name: 'Rohu', qty: 2, grams: 500, cut: 'Curry' }],
    ...(status === 'assigned' ? { address: 'Test address', customerName: 'Test Customer' } : {}),
  })
  let data = { user: 'test-user', people: [{ id: 'partner', name: 'Subhamoy Saha',
    phone: '0000000000', is_active: true, available: true }],
    profile: { email: 'partner@example.test', createdAt: now, zones: [{ id: 'zone', name: 'Sodepur' }] },
    rows: [order('1042', 'delivered', 'delivered')],
    events: [{ id: '1', kind: 'delivered', reference: 'RF-1042', at: now },
      { id: '2', kind: 'on_duty', reference: '', at: now }], activityAvailable: true }
  let fail = false
  let suspended = false
  let delay = 0
  const actions = []
  await page.route('**/api/delivery/partner/orders', async route => {
    if (delay) await new Promise(resolve => setTimeout(resolve, delay))
    if (suspended) return route.fulfill({ status: 403, json: { error: 'Access denied' } })
    if (fail) return route.fulfill({ status: 503, json: { error: 'Unavailable' } })
    if (route.request().method() === 'POST') {
      const body = route.request().postDataJSON()
      actions.push(body.op)
      if (body.op === 'duty') data.people[0].available = body.available
      return route.fulfill({ json: { ok: true } })
    }
    return route.fulfill({ json: data })
  })
  const errors = []
  page.on('pageerror', e => errors.push(e.message))
  await page.goto(url)
  await page.getByRole('heading', { name: /Good .*Subhamoy/ }).waitFor()
  await page.addStyleTag({ content: 'nextjs-portal{display:none!important}' })
  mkdirSync(join(root, 'artifacts'), { recursive: true })
  await page.screenshot({ path: join(root, 'artifacts/delivery-desktop.png'), fullPage: true })
  for (const width of [320, 375, 390, 430, 768, 1024, 1366, 1440, 1920]) {
    await page.setViewportSize({ width, height: 850 })
    const size = await page.evaluate(() => [document.documentElement.clientWidth, document.documentElement.scrollWidth])
    assert.ok(size[1] <= size[0], 'Overflow at ' + width + ': ' + size)
  }
  await page.setViewportSize({ width: 390, height: 844 })
  await page.screenshot({ path: join(root, 'artifacts/delivery-mobile.png'), fullPage: true })
  await page.getByRole('switch').click()
  await page.getByRole('button', { name: 'Confirm', exact: true }).click()
  await page.getByRole('switch', { name: 'Off duty' }).waitFor()
  assert.deepEqual(actions, ['duty'])
  await page.getByRole('heading', { name: 'You’re off duty' }).waitFor()
  await page.getByRole('button', { name: 'Go on duty' }).click()
  await page.getByRole('button', { name: 'Confirm', exact: true }).click()
  await page.getByRole('switch', { name: 'On duty' }).waitFor()
  data.rows = [order('1043', 'assigned', 'assigned', 120000), order('1044', 'out_for_delivery', 'moving'), ...data.rows]
  data.rows[2].cash = { state: 'collected', amount: 120000, received: now }
  await page.getByRole('button', { name: 'Orders', exact: true }).click()
  await page.getByRole('button', { name: /Refresh/ }).click()
  await page.getByRole('button', { name: /RF-1043/ }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Accept order' }).waitFor()
  await page.getByRole('button', { name: 'Close', exact: true }).click()
  await page.getByRole('button', { name: 'Cash', exact: true }).click()
  await page.getByRole('button', { name: 'Today', exact: true }).click()
  await page.getByRole('button', { name: 'Submit receipt' }).waitFor()
  await page.getByRole('button', { name: 'Submit receipt' }).click()
  assert.ok(actions.includes('submit'))
  await page.getByRole('button', { name: 'Custom date' }).click()
  await page.getByLabel('Custom date').fill('2020-01-01')
  await page.getByText('No cash records').waitFor()
  await page.getByRole('button', { name: 'Profile', exact: true }).first().click()
  await page.locator('select').first().selectOption('bn')
  await page.getByRole('heading', { name: 'প্রোফাইল', exact: true }).waitFor()
  await page.locator('select').first().selectOption('en')
  await page.getByRole('button', { name: 'Notifications' }).click()
  await page.getByRole('button', { name: 'Mark all read' }).click()
  await page.getByRole('button', { name: 'Close' }).click()
  delay = 700
  const slow = page.waitForResponse(r => r.url().includes('/api/delivery/partner/orders'))
  await page.getByRole('button', { name: 'Orders', exact: true }).click()
  await page.getByRole('button', { name: 'Refresh' }).click()
  await slow
  await page.getByRole('button', { name: 'Home', exact: true }).click()
  delay = 0
  fail = true
  await page.getByRole('button', { name: 'Home', exact: true }).click()
  await page.getByRole('switch').click()
  await page.getByRole('button', { name: 'Confirm' }).click()
  await page.getByRole('alert').first().waitFor()
  suspended = true
  await page.reload()
  await page.getByRole('heading', { name: 'Not available' }).waitFor()
  assert.equal(await page.getByRole('switch').count(), 0)
  assert.deepEqual(errors, [])
  console.log('Delivery browser smoke passed at 9 widths, with local fixture actions and Bengali UI.')
} catch (error) {
  console.error(output)
  throw error
} finally {
  await browser?.close()
  server.kill()
  await new Promise(resolve => server.exitCode !== null ? resolve() : server.once('exit', resolve))
  try { rmSync(fixture, { recursive: true, force: true }) }
  catch { console.warn('Could not remove temporary fixture:', fixture) }
}

import { test, expect } from '@playwright/test'
import { randomUUID } from 'node:crypto'
import { readFileSync } from 'node:fs'

// Only run with a disposable local project and test-only accounts. Build
// with the same loopback URL. Never put invitation links or tokens in git.
const local = process.env.ROJFRESH_LOCAL_E2E === '1'
test.skip(!local, 'Requires disposable loopback Supabase and fixtures')
const env = process.env
const api = '/api/delivery/partner/orders'
function bearer(token) {
  if (!token) throw new Error('Local test account unavailable')
  return { Authorization: 'Bearer ' + token }
}
test('local invitation creates a delivery login', async ({ page }) => {
  if (!env.E2E_INVITE_HASH) throw new Error('Fresh local invitation needed')
  await page.route('**/*', (route) => {
    const url = new URL(route.request().url())
    return url.hostname === '127.0.0.1' ? route.continue() : route.abort()
  })
  await page.goto('/auth/accept-invite#type=invite&token_hash=' + encodeURIComponent(env.E2E_INVITE_HASH))
  const secret = randomUUID() + 'aA9!'
  await page.getByLabel('Create Password').fill(secret)
  await page.getByLabel('Confirm Password').fill(secret)
  await page.getByRole('button', { name: 'Activate Account' }).click()
  await expect(page).toHaveURL(/\/delivery\/dashboard/)
})
test('local admin boundaries and customer account access', async ({ request }) => {
  for (const token of [env.E2E_CUSTOMER, env.E2E_ADMIN, env.E2E_RIDER]) {
    const response = await request.get('/api/super-admin/staff', { headers: bearer(token) })
    expect(response.status()).toBe(403)
  }
  expect((await request.get('/api/super-admin/staff', { headers: bearer(env.E2E_SUPER) })).ok()).toBeTruthy()
  expect(
    (await request.get('/api/customer/account', { headers: bearer(env.E2E_CUSTOMER) })).ok(),
  ).toBeTruthy()
})
test('disposable COD checkout, dispatch, proof, verification and completion', async ({ request }) => {
  const customer = bearer(env.E2E_CUSTOMER),
    admin = bearer(env.E2E_ADMIN),
    rider = bearer(env.E2E_RIDER)
  const photo = readFileSync(env.E2E_PROOF_JPEG)
  const quote = { ...JSON.parse(env.E2E_CART), paymentMethod: 'cod', idempotencyKey: randomUUID() }
  const post = async (url, headers, data, method = 'POST') => {
    const r = await request.fetch(url, { method, headers, data, maxRedirects: 0 })
    expect(r.ok(), url + ' ' + r.status()).toBeTruthy()
    return r.json()
  }
  const { order } = await post('/api/orders', customer, quote)
  expect((await post('/api/orders', customer, quote)).order.id).toBe(order.id)
  for (const status of ['preparing', 'packed']) {
    await post('/api/admin/orders/' + order.id, admin, { status }, 'PATCH')
  }
  await post(api, admin, { op: 'assign', order: order.id, partner: env.E2E_PARTNER_ID })
  const row = async () => {
    const res = await request.get(api, { headers: rider })
    const entry = (await res.json()).rows.find((o) => o.id === order.id)
    if (!entry) throw Error('Assigned order unavailable')
    return entry
  }
  const act = async (op, extra = {}) => {
    const { attempt, revision } = await row()
    return post(api, rider, { op, attempt, revision, ...extra })
  }
  for (const op of ['accept', 'pickup', 'start', 'arrive', 'add']) await act(op)
  const { attempt, revision, due } = await row()
  const stop = { attempt, revision, kind: 'Fish visible', condition: 'Looks OK' }
  await post(
    api,
    { ...rider, 'content-type': 'image/jpeg', 'x-stop': encodeURIComponent(JSON.stringify(stop)) },
    photo,
  )
  const payload = { op: 'code', reference: order.reference }
  expect((await request.post(api, { headers: rider, data: payload })).status()).toBe(403)
  const { code } = await post(api, customer, payload)
  expect(typeof code === 'string' && /^\d{6}$/.test(code)).toBe(true)
  await act('verify', { code })
  if (due > 0) await act('cash', { amount: due })
  await act('finish')
  expect((await row()).stage).toBe('delivered')
})

test('signed-in customer account deep links on phone and desktop',async({browser})=>{
  if(!env.E2E_CUSTOMER_STATE) throw new Error('Disposable local customer browser state required')
  const context=await browser.newContext({storageState:env.E2E_CUSTOMER_STATE.startsWith('{') ? JSON.parse(env.E2E_CUSTOMER_STATE) : env.E2E_CUSTOMER_STATE,baseURL:'http://127.0.0.1:3139'})
  try{
    const page=await context.newPage()
    for(const width of [360,1280]){
      await page.setViewportSize({width,height:800})
      for(const section of ['profile','addresses','orders','privacy']){
        await page.goto('/account')
        await page.locator('.customer-area a[href="/account/'+section+'"]').first().click()
        await expect(page.locator('.customer-area[data-menu="false"]')).toBeVisible()
        await expect(page.locator('.customer-area a[aria-current="page"][href="/account/'+section+'"]')).toHaveCount(1)
        await page.goBack()
        await expect(page.locator('.customer-area[data-menu="true"]')).toBeVisible()
      }
    }
  }finally{await context.close()}
})

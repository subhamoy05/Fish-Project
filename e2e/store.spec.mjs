import { test, expect } from '@playwright/test'

test('delivery map stays opt-in and fails locally without a working key', async ({ page }) => {
  const hydrationErrors = []
  const capture = message => {
    if (/hydration failed|didn't match the client|react error #418/i.test(message)) hydrationErrors.push(message)
  }
  page.on('pageerror', error => capture(error.message))
  page.on('console', message => {
    if (message.type() === 'error') capture(message.text())
  })
  const calls = []
  await page.route(/^https:\/\/(maps\.googleapis|maps\.gstatic|places\.googleapis)\.com\//, route => {
    calls.push(route.request().resourceType())
    return route.abort()
  })
  await page.addInitScript(() => {
    window.gpsAttempts = 0
    navigator.geolocation.getCurrentPosition = () => { window.gpsAttempts++ }
  })
  await page.setViewportSize({ width: 375, height: 812 })
  await page.goto('/')
  const location = page.locator('.market-location').first()
  await expect(location).toBeVisible()
  await expect(location.locator('strong')).toHaveText('Select Delivery Location')
  const openMap = page.getByRole('button', { name: 'Select Location on Map' })
  await expect(openMap).toHaveCount(0)
  await page.reload()
  await expect(location.locator('strong')).toHaveText('Select Delivery Location')
  await location.click()
  await expect(openMap).toBeVisible()
  expect(hydrationErrors).toEqual([])
  expect(calls).toHaveLength(0)
  await openMap.click()
  await expect(page.getByText(/Map unavailable\./)).toBeVisible()
  await expect(page.getByRole('dialog').getByText('Delivery Areas', { exact: true })).toBeVisible()
  expect(calls.length).toBeLessThanOrEqual(1)
  expect(await page.evaluate(() => window.gpsAttempts)).toBe(0)
})

test('shop search, product navigation and responsive storefront', async ({ page }) => {
  await page.addInitScript(() => sessionStorage.setItem('freshcatch:location-dismissed', 'yes'))
  await page.goto('/')
  await expect(page.locator('.product-card').first()).toBeVisible()
  for (const width of [320, 360, 375, 390, 414, 768, 1024, 1280, 1440, 1920]) {
    await page.setViewportSize({ width, height: 850 })
    await expect(page.locator('.site-head')).toBeVisible()
    await expect
      .poll(() => page.evaluate(() => document.documentElement.scrollWidth))
      .toBeLessThanOrEqual(width)
  }
  let titles
  for (const q of ['কাতলা', 'Katla', 'Catla']) {
    await page.goto('/shop?q=' + encodeURIComponent(q))
    const matches = page.locator('.catch-info > a')
    await expect(matches.first()).toContainText(/katla|catla/i)
    const current = await matches.allTextContents()
    if (titles) expect(current).toEqual(titles)
    titles = current
  }
  await page.locator('.catch-info > a').first().click()
  await expect(page).toHaveURL(/\/product\//)
})
test('public policies work without login on phone and desktop', async ({ page }) => {
  for (const width of [360, 1280]) {
    await page.setViewportSize({ width, height: 800 })
    for (const slug of ['terms', 'privacy', 'cancellation', 'refund', 'delivery']) {
      await page.goto('/policies/' + slug)
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
      await expect(page.getByText(/Draft for owner/)).toBeVisible()
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width)
    }
  }
})
test('guest cannot access account, orders or staff APIs', async ({ request }) => {
  for (const route of [
    'customer/account',
    'orders',
    'admin/bootstrap',
    'super-admin/staff',
    'delivery/partner/orders',
  ]) {
    const response = await request.get('/api/' + route)
    expect([401, 403], route).toContain(response.status())
  }
})

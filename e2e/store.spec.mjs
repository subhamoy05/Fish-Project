import { test, expect } from '@playwright/test'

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

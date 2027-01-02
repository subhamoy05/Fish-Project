import { authenticateAccount } from './local-customer.mjs'
import { test, expect, devices } from '@playwright/test'

test('delivery map stays opt-in and supports manual selection without GPS', async ({ page }) => {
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
  await expect(location.locator('strong')).toHaveText('Select your delivery location')
  const map = page.locator('.geoapify-frame')
  await expect(map).toHaveCount(0)
  await page.reload()
  await expect(location.locator('strong')).toHaveText('Select your delivery location')
  await location.click()
  const dialog = page.getByRole('dialog', { name: 'Select Delivery Location' })
  await expect(dialog).toBeVisible()
  await expect(dialog.locator('.geoapify-frame')).toBeVisible()
  await expect(dialog.getByText('Move map to adjust pin')).toBeVisible()
  await expect(dialog.getByRole('button', { name: 'Confirm Location' })).toBeDisabled()
  expect(hydrationErrors).toEqual([])
  expect(calls).toHaveLength(0)
  await page.keyboard.press('Escape')
  await expect(dialog).toHaveCount(0)
  expect(calls.length).toBeLessThanOrEqual(1)
  expect(await page.evaluate(() => window.gpsAttempts)).toBe(0)
})

test('location sheet handles denied GPS and submitted search at narrow widths', async ({ page }) => {
  let searches = 0
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'geolocation', {
      value: { getCurrentPosition: (_, fail) => fail({ code: 1, PERMISSION_DENIED: 1 }) },
    })
  })
  await page.route('**/api/maps/geocode', async route => {
    const body = route.request().postDataJSON()
    if (body.query) searches++
    await route.fulfill({ json: { places: [{ name: body.query ? 'Test address' : 'Reverse address', lat: 22.685, lng: 88.378 }] } })
  })
  for (const width of [320, 360, 375, 390, 430, 768, 1280]) {
    await page.setViewportSize({ width, height: 800 })
    await page.goto('/')
    await page.locator('.market-location, .compact-location').filter({ visible: true }).first().click()
    const dialog = page.getByRole('dialog', { name: 'Select Delivery Location' })
    await expect(dialog.locator('.geoapify-frame')).toBeVisible()
    await expect.poll(() => dialog.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true)
    await expect(dialog.getByRole('button', { name: 'Confirm Location' })).toBeVisible()
    if (width === 375) {
      await dialog.getByRole('button', { name: 'Go to current location' }).click()
      await expect(dialog.getByText(/Location permission denied/)).toBeVisible()
      await dialog.getByRole('textbox', { name: 'Search delivery address' }).fill('test address')
      expect(searches).toBe(0)
      await dialog.getByRole('textbox', { name: 'Search delivery address' }).press('Enter')
      await dialog.getByRole('button', { name: /Test address/ }).click()
      await expect(dialog.getByText('Reverse address')).toBeVisible()
    }
    await page.keyboard.press('Escape')
    await expect(dialog).toHaveCount(0)
  }
})

test('location confirmation uses the selected polygon when neighboring areas share a PIN', async ({ page }) => {
  // Synthetic boundaries exercise the selection logic without changing production zones.
  const zone = (id, name, west, east) => ({
    id, name, pin: '700110', active: true, archived: false, coverage: 'full',
    city: 'Kolkata', state: 'West Bengal', country: 'India', deliveryFeePaise: 0,
    minimumOrderPaise: 0, freeDeliveryAbovePaise: null, dailyCapacity: 30,
    boundaryGeometry: { type: 'Polygon', coordinates: [[[west, 22.68], [east, 22.68],
      [east, 22.69], [west, 22.69], [west, 22.68]]] },
  })
  await page.route('**/api/storefront/bootstrap', async route => {
    const response = await route.fetch()
    const data = await response.json()
    data.delivery.zones = [zone('sodepur-test', 'Sodepur', 88.376, 88.38), zone('agarpara-test', 'Agarpara', 88.372, 88.376)]
    data.delivery.localities = []
    await route.fulfill({ response, json: data })
  })
  await page.route('**/api/maps/geocode', async route => {
    const body = route.request().postDataJSON()
    const name = body.query || 'Reverse address'
    await route.fulfill({ json: { places: [{ name, lat: 22.685, lng: name === 'Agarpara' ? 88.374 : 88.378 }] } })
  })
  const confirmed = []
  await page.route('**/api/delivery/validate', async route => {
    if (route.request().method() === 'GET') {
      await route.fulfill({ json: { zones: [zone('sodepur-test', 'Sodepur', 88.376, 88.38), zone('agarpara-test', 'Agarpara', 88.372, 88.376)], localities: [] } })
      return
    }
    confirmed.push(route.request().postDataJSON().zoneId)
    await route.fulfill({ json: { eligible: true } })
  })
  await page.goto('/')
  const location = page.locator('.market-location, .compact-location').filter({ visible: true }).first()
  for (const name of ['Sodepur', 'Agarpara']) {
    await location.click()
    const dialog = page.getByRole('dialog', { name: 'Select Delivery Location' })
    const search = dialog.getByRole('textbox', { name: 'Search delivery address' })
    await search.fill(name)
    await search.press('Enter')
    await dialog.getByRole('button', { name: new RegExp(name) }).click()
    await expect(dialog.locator('.location-summary')).toContainText(name)
    await dialog.getByRole('button', { name: 'Confirm Location' }).click()
    await expect(dialog).toHaveCount(0)
    await expect(location).toContainText(name)
  }
  expect(confirmed).toEqual(['sodepur-test', 'agarpara-test'])
})

test('low-accuracy GPS moves the center pin and offers manual adjustment', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'geolocation', {
      value: { getCurrentPosition: success => success({ coords: { latitude: 22.69, longitude: 88.39, accuracy: 800 } }) },
    })
  })
  await page.goto('/')
  await page.locator('.market-location, .compact-location').filter({ visible: true }).first().click()
  const dialog = page.getByRole('dialog', { name: 'Select Delivery Location' })
  await dialog.getByRole('button', { name: 'Go to current location' }).click()
  await expect(dialog.getByText(/Low GPS accuracy/)).toBeVisible()
  await expect(dialog.getByText(/GPS accuracy ±800 m/)).toBeVisible()
  await expect(dialog.locator('.geoapify-frame')).toBeVisible()
  await expect(dialog.getByText('Move map to adjust pin')).toBeVisible()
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
  for (const q of ['কাতলা', 'Katla', 'Catla', 'कतला']) {
    await page.goto('/shop?q=' + encodeURIComponent(q))
    const matches = page.locator('.product-card .product-name > a, .catch-info > a')
    await expect(matches.first()).toContainText(/katla|catla/i)
    const current = await matches.allTextContents()
    if (titles) expect(current).toEqual(titles)
    titles = current
  }
  await page.locator('.product-card .product-name > a, .catch-info > a').first().click()
  await expect(page).toHaveURL(/\/product\//)
})
test('public policies work without login on phone and desktop', async ({ page }) => {
  for (const width of [360, 1280]) {
    await page.setViewportSize({ width, height: 800 })
    for (const slug of ['terms', 'privacy', 'cancellation', 'refund', 'delivery']) {
      await page.goto('/policies/' + slug)
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
      await expect(page.locator('.legal-sections section').first()).toBeVisible()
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

test('location search fits light and dark mobile and desktop layouts', async ({ page }) => {
  await page.route('**/api/maps/tiles/**', route => route.abort())
  await page.route('**/api/maps/geocode', route => route.fulfill({ json: { places: [] } }))
  for (const appearance of ['light', 'dark']) {
    await page.goto('/')
    await page.evaluate(value => localStorage.setItem('rojfresh-appearance', value), appearance)
    for (const width of [375, 1280]) {
      await page.setViewportSize({ width, height: 800 })
      await page.goto('/')
      await expect(page.locator('html')).toHaveAttribute('data-appearance', appearance)
      await page.locator('.market-location, .compact-location').filter({ visible: true }).first().click()
      const dialog = page.getByRole('dialog', { name: 'Select Delivery Location' })
      const input = dialog.getByRole('textbox', { name: 'Search delivery address' })
      await input.focus()
      await expect(dialog.getByText('Enter at least 3 characters.')).toHaveCount(0)
      await expect.poll(() => dialog.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true)
      const box = await dialog.locator('.location-search-bar').evaluate(el => ({ height: el.offsetHeight }))
      expect(box.height).toBeGreaterThanOrEqual(44)
      expect(box.height).toBeLessThanOrEqual(46)
      await page.keyboard.press('Escape')
    }
    // Each subsequent initialization should use the latest preference.
    await page.evaluate(() => localStorage.clear())
  }
})

test('responsive storefront layouts stay within the viewport', async ({ page }) => {
  test.setTimeout(180000)
  const errors = []
  page.on('pageerror', error => errors.push(error.message))
  await page.goto('/')
  await expect(page.locator('.market-row')).toBeVisible()
  for (const width of [320, 360, 375, 390, 393, 414, 430, 480, 768, 1024, 1280, 1440]) {
    await page.setViewportSize({ width, height: 844 })
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth),
      { message: 'Horizontal overflow at ' + width }).toBeLessThanOrEqual(1)
    if (width < 768) {
      const search = await page.locator('.market-row .fish-search-box').boundingBox()
      const language = await page.locator('.market-row .language-selector').boundingBox()
      expect(search).toBeTruthy()
      expect(language).toBeTruthy()
      expect(search.x + search.width).toBeLessThanOrEqual(language.x + 1)
      await expect(page.getByRole('navigation', { name: 'Mobile navigation' })).toBeVisible()
    }
  }
  expect(errors).toEqual([])
})

test('responsive customer routes and overlays fit a narrow viewport', async ({ page }) => {
  test.setTimeout(180000)
  await page.setViewportSize({ width: 390, height: 844 })
  const errors = []
  page.on('pageerror', error => errors.push(error.message))
  for (const path of ['/', '/shop', '/product/pabda', '/cart', '/checkout', '/account',
    '/account/wishlist', '/orders', '/policies/terms']) {
    await page.goto(path)
    await expect(page.locator('main').first()).toBeVisible()
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth),
      { message: 'Horizontal overflow on ' + path }).toBeLessThanOrEqual(1)
  }
  await authenticateAccount(page)
  await page.goto('/')
  await page.locator('.account-trigger').click()
  const account = page.getByRole('dialog', { name: 'Account' })
  await expect(account).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(account).toHaveCount(0)
  await page.locator('.market-location').click()
  const location = page.getByRole('dialog', { name: 'Select Delivery Location' })
  await expect(location).toBeVisible()
  await expect.poll(() => location.evaluate(el => el.getBoundingClientRect().width))
    .toBeLessThanOrEqual(390)
  await page.keyboard.press('Escape')
  await expect(location).toHaveCount(0)
  expect(errors).toEqual([])
})

for (const device of ['iPhone 13', 'Pixel 5']) {
  test('responsive emulation on ' + device, async ({ browser, baseURL }) => {
    const { defaultBrowserType, ...settings } = devices[device]
    const context = await browser.newContext({ ...settings, baseURL })
    try {
      const page = await context.newPage()
      await authenticateAccount(page)
      await page.goto('/')
      await expect(page.locator('.market-row')).toBeVisible()
      await expect(page.getByRole('navigation', { name: 'Mobile navigation' })).toBeVisible()
      await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1)
      await page.locator('.account-trigger').click()
      await expect(page.getByRole('dialog', { name: 'Account' })).toBeVisible()
    } finally { await context.close() }
  })
}

test('responsive language and appearance combinations', async ({ page }) => {
  test.setTimeout(120000)
  for (const width of [390, 1280]) {
    await page.setViewportSize({ width, height: 844 })
    for (const lang of ['en', 'bn', 'hi']) {
      await page.goto('/?lang=' + lang)
      await expect(page.locator('html')).toHaveAttribute('lang', lang)
      await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1)
      if (width === 1280) {
        for (const theme of ['Dark', 'Light']) {
          await page.getByRole('radio', { name: theme }).click()
          await expect(page.getByRole('radio', { name: theme })).toHaveAttribute('aria-checked', 'true')
          await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1)
        }
      }
    }
  }
})

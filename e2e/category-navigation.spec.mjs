import { test, expect } from '@playwright/test'

const products = Array.from({ length: 12 }, (_, i) => ({
  id: 'id-' + i, slug: 'fish-' + i, sku: 'sku-' + i, nameEn: 'Fish ' + i,
  categoryId: 'daily', categorySlug: 'daily', categoryName: 'Daily',
  preparationCodes: ['whole'], effectivePricePaise: 50000, sellingPricePaise: 50000,
  discountPercent: 0, discountPaise: 0, inStock: true, totalStockGrams: 5000,
  variants: [{ grams: 500, active: true, availableQuantityGrams: 5000 }],
  imagePath: '/fish/pabda.webp', galleryPaths: [], featured: true,
}))
const catalog = {
  products,
  categories: [{ id: 'daily', slug: 'daily', nameEn: 'Daily', nameBn: 'Daily', nameHi: 'Daily' }],
  preparationOptions: [{ code: 'whole', active: true, chargeType: 'fixed', chargePaise: 0 }],
}

for (const width of [390, 1440]) {
  test('category navigation stays at the top at ' + width + 'px', async ({ page }) => {
    await page.setViewportSize({ width, height: 800 })
    const errors = []
    page.on('pageerror', error => errors.push(error.message))
    let release
    const gate = new Promise(resolve => { release = resolve })
    let requests = 0
    await page.route('**/api/storefront/bootstrap', async route => {
      requests++
      if (requests === 1) await gate
      await route.fulfill({ json: catalog })
    })
    await page.goto('/shop', { waitUntil: 'domcontentloaded' })
    await expect(page.locator('.category-page-skeleton')).toBeVisible()
    await expect(page.locator('footer').filter({ hasText: 'From fresh waters' })).toHaveCount(0)
    release()
    await expect(page.locator('.product-card').first()).toBeVisible()
    const tools = page.locator('.fish-tools')
    await expect(tools).toHaveCSS('position', 'relative')
    await tools.evaluate(el => window.scrollTo({ top: el.getBoundingClientRect().top + window.scrollY + 200, behavior: 'instant' }))
    await expect.poll(() => tools.evaluate(el => el.getBoundingClientRect().bottom)).toBeLessThan(0)
    await page.goto('/')
    const link = page.getByRole('link', { name: /view all fish/i })
    await expect(link).toBeVisible()
    await link.scrollIntoViewIfNeeded()
    const homeScroll = await page.evaluate(() => window.scrollY)
    await link.click()
    await expect(page).toHaveURL(/\/shop$/)
    await expect(page.locator('.product-card').first()).toBeVisible()
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(0)
    if (width === 390) {
      const nav = page.getByRole('navigation', { name: 'Mobile navigation' })
      await expect(nav).toBeVisible()
      expect(await nav.evaluate(el => getComputedStyle(el.parentElement).position)).toBe('fixed')
    }
    await page.goBack()
    await expect(page).toHaveURL(/\/$/)
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(0)
    expect(homeScroll).toBeGreaterThan(0)
    await page.goForward()
    await expect(page).toHaveURL(/\/shop$/)
    await page.reload()
    await expect(page.locator('.product-card').first()).toBeVisible()
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(0)
    await page.goto('/shop#categories')
    await expect(page.locator('.product-card').first()).toBeVisible()
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(0)
    await expect(page).toHaveURL(/\/shop$/)
    expect(errors).toEqual([])
  })
}

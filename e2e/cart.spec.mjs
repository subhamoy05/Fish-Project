import { quoteItem } from '../src/lib/cart-quote.ts'
import { PREP_LABEL_MAP } from '../src/lib/preparation-labels.ts'
import { test, expect } from '@playwright/test'

for (const width of [375, 1280]) {
  test('guest cart verifies once, retries and persists at ' + width, async ({ page, request }) => {
    const { delivery, products } = await (await request.get('/api/storefront/bootstrap')).json()
    const fish = products.find(p => p.slug === 'pabda')
    test.skip(!fish?.inStock, 'Requires live Pabda inventory')
    const zone = delivery.zones.find(z => z.coverage !== 'localities' ||
      delivery.localities.some(l => l.zoneId === z.id))
    const locality = delivery.localities.find(l => l.zoneId === zone.id)
    await page.setViewportSize({ width, height: 844 })
    await page.addInitScript(selection => {
      localStorage.setItem('freshcatch:delivery-location', JSON.stringify(selection))
    }, { zoneId: zone.id, localityId: locality?.id, pin: zone.pin, area: zone.name,
      confirmed: true, validatedAt: new Date().toISOString() })
    await page.goto('/shop?q=Pabda')
    await page.getByLabel('Add Pabda', { exact: true }).first().click()
    const modal = page.locator('.product-detail')
    const button = modal.locator('.purchase-action .primary')
    await expect(button).toContainText('Add to Cart')
    let calls = 0
    await page.route('**/api/storefront/quote', route => {
      calls++
      return calls === 1 ? route.abort('failed') : route.continue()
    })
    await button.click()
    await expect(modal.getByRole('alert')).toHaveText('Unable to connect. Please try again.')
    await modal.getByLabel('Increase Quantity').click()
    await expect(modal.getByRole('alert')).toHaveCount(0)
    await modal.getByLabel('Decrease Quantity').click()
    const response = page.waitForResponse(r => r.url().endsWith('/storefront/quote'))
    await button.evaluate(b => { b.click(); b.click() })
    const quote = await response
    expect(quote.status()).toBe(200)
    const { unitPaise } = await quote.json()
    expect(calls).toBe(2)
    await expect(modal).toHaveCount(0)
    const cart = () => page.evaluate(() => JSON.parse(localStorage.getItem('freshcatch:cart') || '[]'))
    await expect.poll(cart).toMatchObject([{ grams: 500, qty: 1, cut: 'Whole Fish' }])
    await page.reload()
    await page.goto('/cart')
    await expect(page.locator('.cart-lines')).toContainText('Pabda')
    await expect(page.locator('.line-price').first()).toContainText(
      new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', minimumFractionDigits: 0 }).format(unitPaise / 100))
    expect((await cart())[0].qty).toBe(1)
  })
}

test('catalog weights, preparation fees and stock boundaries', async ({ request }) => {
  const catalog = await (await request.get('/api/storefront/bootstrap')).json()
  const date = new Date(Date.now() + 86400000).toISOString().slice(0, 10)
  expect(catalog.products.length).toBeGreaterThan(0)
  for (const product of catalog.products) {
    for (const variant of product.variants) {
      const { grams, availableQuantityGrams: stock } = variant
      for (const code of product.preparationCodes) {
        const prep = catalog.preparationOptions.find(o => o.code === code)
        const quote = qty => quoteItem(catalog, product.id, grams, PREP_LABEL_MAP[code], qty, date)
        if (!variant.active || stock < grams || variant.availableFrom > date || !product.effectivePricePaise) {
          expect(quote(1).code).toBe('unavailable')
          continue
        }
        const fee = prep.chargeType === 'per_kg' ? Math.round(prep.chargePaise * grams / 1000)
          : prep.chargeType === 'fixed' ? prep.chargePaise : 0
        const expected = Math.round(product.effectivePricePaise * grams / 1000) + fee
        expect(quote(1)).toEqual({ unitPaise: expected, variantId: variant.id })
        if (stock >= grams * 2) expect(quote(2).unitPaise).toBe(expected)
        expect(quote(Math.floor(stock / grams) + 1).code).toBe('limited')
        expect(quoteItem(catalog, product.id, grams, 'invalid', 1, date).code).toBe('unavailable')
      }
    }
  }
})

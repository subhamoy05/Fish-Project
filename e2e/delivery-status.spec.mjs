import { test, expect } from '@playwright/test'

test('delivery status fits each language and appearance', async ({ browser }) => {
  test.setTimeout(180000)
  for (const width of [320, 390, 1440]) {
    for (const appearance of ['light', 'dark']) {
      for (const language of ['en', 'hi', 'bn']) {
        const page = await browser.newPage({ viewport: { width, height: 850 }, reducedMotion: 'reduce' })
        await page.addInitScript(({ appearance, language }) => {
          localStorage.setItem('freshcatch:delivery-location', JSON.stringify({ pin: '999999', unsupported: true }))
          localStorage.setItem('rojfresh-appearance', appearance)
          localStorage.setItem('rojfresh-language', language)
        }, { appearance, language })
        let release
        const loading = new Promise(resolve => { release = resolve })
        await page.route('**/api/storefront/bootstrap', async route => {
          await loading
          await route.fulfill({ json: {} })
        })
        await page.goto('/', { waitUntil: 'domcontentloaded' })
        await expect(page.locator('.delivery-status')).toHaveCount(0)
        release()
        const bar = page.locator('.delivery-status')
        await expect(bar).toBeVisible()
        await expect(page.locator('html')).toHaveAttribute('lang', language)
        await expect(page.locator('html')).toHaveAttribute('data-appearance', appearance)
        await expect(bar).toHaveCSS('animation-name', 'none')
        expect(await bar.evaluate(element => element.scrollWidth <= element.clientWidth)).toBe(true)
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
        if (width === 390 && appearance === 'light' && language === 'en') {
          await bar.getByRole('button', { name: 'Change' }).click()
          await expect(page.locator('dialog[open]')).toBeVisible()
        }
        await page.close()
      }
    }
  }
})

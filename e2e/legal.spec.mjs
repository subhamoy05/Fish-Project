import { test, expect } from '@playwright/test'

const policies = [
  ['Terms and Conditions', 'terms'], ['Privacy Policy', 'privacy'], ['Refund Policy', 'refund'],
  ['Cancellation Policy', 'cancellation'], ['Delivery Policy', 'delivery'],
]
for (const width of [375, 768, 1440]) {
  test(`legal dialogs at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 850 })
    await page.goto('/')
    const footer = page.locator('footer.living-footer')
    await footer.scrollIntoViewIfNeeded()
    if (width < 1024) await footer.getByRole('button', { name: 'Legal & policies' }).click()
    for (const [title, slug] of policies) {
      const link = footer.getByRole('link', { name: title, exact: true })
      await link.scrollIntoViewIfNeeded()
      await link.evaluate(element => element.addEventListener('click', () => {
        window.__legalScroll = window.scrollY
      }, { once: true, capture: true }))
      await link.click()
      const scroll = await page.evaluate(() => window.__legalScroll)
      const dialog = page.getByRole('dialog', { name: title })
      await expect(dialog).toBeVisible()
      await expect(dialog.getByRole('heading', { name: title, level: 1 })).toBeVisible()
      await expect(dialog.getByRole('navigation', { name: 'Table of contents' })).toBeVisible()
      expect(await page.evaluate(() => location.pathname)).toBe('/')
      await page.keyboard.press('Escape')
      await expect(dialog).toHaveCount(0)
      await expect(link).toBeFocused()
      expect(await page.evaluate(() => window.scrollY)).toBe(scroll)
      expect((await page.request.get('/policies/' + slug)).status()).toBe(200)
    }
  })
}

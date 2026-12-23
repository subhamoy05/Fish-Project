import { test, expect } from '@playwright/test'

for (const width of [320, 375, 768]) {
  test(`Living Ocean mobile footer at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 })
    await page.goto('/')
    const footer = page.locator('footer.living-footer')
    await footer.scrollIntoViewIfNeeded()
    await expect(footer).toHaveAttribute('data-motion-running', 'true')
    await expect(page.locator('.living-mobile')).toHaveAttribute('data-revealed', 'true')
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBeTruthy()

    const shop = footer.getByRole('button', { name: 'Explore our fresh catch' })
    await shop.click()
    await expect(shop).toHaveAttribute('aria-expanded', 'true')
    await expect(footer.getByRole('link', { name: 'Offers', exact: true })).toBeVisible()
    await shop.click()
    await expect(shop).toHaveAttribute('aria-expanded', 'false')
    await expect(footer.getByRole('link', { name: 'Offers', exact: true })).toHaveCount(0)

    await footer.getByRole('button', { name: 'Discover RojFresh' }).click()
    await footer.getByRole('button', { name: 'Our Process' }).click()
    await expect(page.getByRole('dialog')).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(page.getByRole('dialog')).toHaveCount(0)

    const social = footer.locator('.living-social a')
    for (const link of await social.all()) {
      await expect(link).toHaveAttribute('aria-label', /.+/)
      await expect(link).toHaveAttribute('href', /^https?:\/\//)
      await expect(link).toHaveAttribute('rel', /noopener/)
    }
    await page.evaluate(() => window.scrollTo(0, 0))
    await expect(footer).toHaveAttribute('data-motion-running', 'false')
  })
}

test('reduced motion and desktop footer', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.setViewportSize({ width: 375, height: 844 })
  await page.goto('/')
  const footer = page.locator('footer.living-footer')
  await footer.scrollIntoViewIfNeeded()
  await expect(footer.locator('.living-fish')).toHaveCSS('animation-name', 'none')
  await page.setViewportSize({ width: 1280, height: 844 })
  await expect(footer.getByRole('heading', { name: 'Customer Support' })).toBeVisible()
  await expect(footer.locator('.living-mobile')).toBeHidden()
})

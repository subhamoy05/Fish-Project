import { test, expect } from '@playwright/test'

for (const width of [320, 360, 375, 390, 430, 768, 1440]) {
  test(`Market journey at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 850 })
    await page.goto('/')
    const intro = page.locator('#how')
    const story = page.locator('#about')
    const faq = page.locator('#faq')
    await expect(intro.getByRole('heading', { name: 'How RojFresh Works' })).toBeVisible()
    await story.scrollIntoViewIfNeeded()
    await expect(story.locator('li')).toHaveCount(3)
    for (const image of await story.locator('img').all()) {
      await image.scrollIntoViewIfNeeded()
      await expect.poll(() => image.evaluate(el => el.complete && el.naturalWidth > 0)).toBe(true)
    }
    const first = faq.getByRole('button', { name: 'How much is delivery?' })
    await expect(first).toHaveAttribute('aria-expanded', 'false')
    await first.click()
    await expect(first).toHaveAttribute('aria-expanded', 'true')
    await faq.getByRole('button', { name: 'Can I choose the cut?' }).click()
    await expect(faq.getByRole('button', { name: 'How much is delivery?' })).toHaveAttribute('aria-expanded', 'false')
    await expect(faq.getByRole('button', { name: 'Can I choose the cut?' })).toHaveAttribute('aria-expanded', 'true')
    await faq.getByRole('button', { name: 'Can I choose the cut?' }).press('Enter')
    await expect(faq.getByRole('button', { name: 'Can I choose the cut?' })).toHaveAttribute('aria-expanded', 'false')
    await faq.getByRole('button', { name: 'Contact Support' }).click()
    await expect(page.getByRole('dialog', { name: 'Help & Support' })).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(page.getByRole('dialog')).toHaveCount(0)
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  })
}

test('Market journey respects reduced motion', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('/')
  await page.locator('#how').scrollIntoViewIfNeeded()
  await expect(page.locator('#how img')).toHaveCSS('animation-name', 'none')
  await page.locator('#faq').scrollIntoViewIfNeeded()
  await page.getByRole('button', { name: 'How much is delivery?' }).click()
  await expect(page.locator('#faq').getByRole('button', { name: 'How much is delivery?' })).toHaveAttribute('aria-expanded', 'true')
})

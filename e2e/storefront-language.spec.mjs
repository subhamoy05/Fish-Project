import { test, expect } from '@playwright/test'

test('language persists and shopping controls fit narrow screens', async ({ page }) => {
  for (const width of [320, 360, 375, 390, 430, 768, 1280, 1920]) {
    await page.setViewportSize({ width, height: 850 })
    await page.goto('/')
    const selector = page.locator('.language-selector').first()
    await expect(selector).toBeVisible()
    await selector.getByRole('button', { name: 'हिन्दी' }).click()
    await expect(page.locator('html')).toHaveAttribute('lang', 'hi')
    await expect(page.getByRole('heading', { name: 'श्रेणी के अनुसार खरीदें' })).toBeVisible()
    await page.reload()
    await expect(selector.getByRole('button', { name: 'हिन्दी' })).toHaveAttribute('aria-pressed', 'true')
    await selector.getByRole('button', { name: 'বাংলা' }).click()
    await expect(page.locator('html')).toHaveAttribute('lang', 'bn')
    await expect(page.locator('.mobileFeatures')).toHaveCount(0)
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
    await selector.getByRole('button', { name: 'English' }).click()
  }
})

test('carousel controls and dark appearance remain usable', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('rojfresh-appearance', 'dark'))
  await page.setViewportSize({ width: 390, height: 850 })
  await page.goto('/')
  await expect(page.locator('html')).toHaveAttribute('data-appearance', 'dark')
  const hero = page.getByRole('region', { name: 'Fresh fish selection' })
  await expect(hero.getByRole('button', { name: 'Pause slideshow' })).toBeVisible()
  await expect(hero).not.toHaveAttribute('data-slide', '0', { timeout: 12000 })
  await hero.getByRole('button', { name: 'Pause slideshow' }).click()
  await hero.getByRole('button', { name: /Slide 1:/ }).click()
  await expect(hero).toHaveAttribute('data-slide', '0')
  await hero.evaluate(element => {
    const start = new Touch({ identifier: 1, target: element, clientX: 240, clientY: 80 })
    const end = new Touch({ identifier: 1, target: element, clientX: 100, clientY: 80 })
    element.dispatchEvent(new TouchEvent('touchstart', { bubbles: true, touches: [start] }))
    element.dispatchEvent(new TouchEvent('touchend', { bubbles: true, changedTouches: [end] }))
  })
  await expect(hero).toHaveAttribute('data-slide', '1')
  await hero.getByRole('button', { name: 'Play slideshow' }).click()
  await expect(hero.getByRole('button', { name: 'Pause slideshow' })).toBeVisible()
})

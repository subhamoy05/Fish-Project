import { test, expect } from '@playwright/test'

for (const width of [320, 390, 768, 1440]) {
  test(`appearance persists and fits at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 850 })
    await page.emulateMedia({ colorScheme: 'dark' })
    await page.goto('/account')
    const appearance = page.getByRole('radiogroup', { name: 'Appearance' }).first()
    const option = name => appearance.getByRole('radio', { name })
    await expect(option('Light')).toBeChecked()
    await option('Dark').click()
    await expect(page.locator('html')).toHaveAttribute('data-appearance', 'dark')
    await page.reload()
    await expect(option('Dark')).toBeChecked()
    await option('Dark').focus()
    await page.keyboard.press('ArrowRight')
    await expect(option('System')).toBeChecked()
    await expect(page.locator('html')).toHaveAttribute('data-appearance', 'dark')
    await page.emulateMedia({ colorScheme: 'light' })
    await expect(page.locator('html')).toHaveAttribute('data-appearance', 'light')
    await option('Light').click()
    await expect(option('Light')).toBeChecked()
    await page.goto('/')
    await expect(page.locator('html')).toHaveAttribute('data-appearance', 'light')
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  })
}

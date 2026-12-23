import { test, expect } from '@playwright/test'

for (const width of [320, 390, 768, 1440]) {
  test(`appearance persists and fits at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 850 })
    await page.emulateMedia({ colorScheme: 'dark' })
    await page.goto('/account')
    const appearance = page.getByRole('combobox', { name: 'Appearance' }).first()
    await expect(appearance).toHaveValue('light')
    await appearance.selectOption('dark')
    await expect(page.locator('html')).toHaveAttribute('data-appearance', 'dark')
    await page.reload()
    await expect(appearance).toHaveValue('dark')
    await appearance.selectOption('system')
    await expect(page.locator('html')).toHaveAttribute('data-appearance', 'dark')
    await page.emulateMedia({ colorScheme: 'light' })
    await expect(page.locator('html')).toHaveAttribute('data-appearance', 'light')
    await page.goto('/')
    await expect(page.locator('html')).toHaveAttribute('data-appearance', 'light')
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  })
}

import { test, expect } from '@playwright/test'

test('guest orders layout, motion and authentication entry points', async ({ page }) => {
  await page.goto('/orders')
  const welcome = page.locator('.orders-welcome')
  await expect(welcome).toBeVisible()
  for (const width of [320, 360, 375, 390, 430, 768, 1024, 1440]) {
    await page.setViewportSize({ width, height: 844 })
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width)
    await expect(welcome.getByRole('button', { name: 'Sign In', exact: true })).toBeVisible()
  }
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await expect(welcome.locator('svg').first()).toHaveCSS('animation-name', 'none')
  await page.setViewportSize({ width: 390, height: 844 })
  await expect(page.getByRole('navigation', { name: 'Mobile navigation' }).getByRole('button', { name: 'Orders' }))
    .toHaveAttribute('aria-current', 'page')
  await welcome.getByRole('button', { name: 'Sign In', exact: true }).click()
  await expect(page.getByRole('dialog')).toBeVisible()
  await page.keyboard.press('Escape')
  await welcome.getByRole('button', { name: 'Create New Account' }).click()
  await expect(page.getByRole('dialog')).toBeVisible()
  await page.keyboard.press('Escape')
  await page.getByRole('button', { name: 'Help and Support', exact: true }).first().click()
  await expect(page.getByRole('dialog')).toBeVisible()
})

test('unavailable location stays on orders until the customer chooses to change it', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('freshcatch:delivery-location', JSON.stringify({ pin: '000000', unsupported: true }))
  })
  await page.goto('/orders')
  await expect(page.getByText('Delivery is currently unavailable at your selected location.')).toBeVisible()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Sign In', exact: true })).toBeVisible()
  await page.getByRole('button', { name: 'Change Location', exact: true }).click()
  await expect(page.getByRole('dialog')).toBeVisible()
})

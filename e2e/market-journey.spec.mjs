import { test, expect } from '@playwright/test'

async function openStorefront(page, options) {
  await page.goto('/', options)
  await expect(page.locator('.desktop-header-slot')).toHaveAttribute('data-interactive', '')
}

for (const width of [320, 360, 375, 390, 430, 768, 1024, 1280, 1366, 1440, 1920]) {
  test(`Market journey at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 850 })
    await openStorefront(page)
    await expect(page.locator('.desktop-header-slot')).toHaveAttribute('data-interactive', '')
    const intro = page.locator('#how')
    const story = page.locator('#about')
    const faq = page.locator('#faq')
    await expect(intro.getByRole('heading', { name: 'From market to kitchen.' })).toBeVisible()
    const steps = intro.getByRole('list', { name: 'Market to kitchen process' })
    await expect(steps.getByRole('listitem')).toHaveCount(3)
    await expect(steps.locator('li').first().locator('div').last()).toHaveCSS('animation-duration', '9s')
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

test('Homepage shopping controls stay connected', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 850 })
  await openStorefront(page)
  await expect(page.locator('.desktop-header-slot')).toHaveAttribute('data-interactive', '')
  const hero = page.getByRole('region', { name: 'Fresh fish selection' })
  await expect(hero).toBeVisible()
  await hero.getByRole('button', { name: /Slide 2:/ }).click()
  await expect(hero).toHaveAttribute('data-slide', '1')
  await hero.getByRole('button', { name: 'Play slideshow' }).click()
  await expect(hero.getByRole('button', { name: 'Pause slideshow' })).toBeVisible()
  await hero.getByRole('button', { name: 'Pause slideshow' }).click()
  const categories = page.getByRole('navigation', { name: 'Fish categories' })
  await expect(categories).toBeVisible()
  const cards = page.locator('.product-card')
  await expect(cards.first()).toBeVisible()
  const save = cards.first().getByRole('button', { name: /^Save / })
  if (await save.count()) {
    await save.click()
    await expect(save).toHaveAttribute('aria-pressed', 'true')
    await save.click()
    await expect(save).toHaveAttribute('aria-pressed', 'false')
  }
  if (await categories.getByRole('button').count() > 1) {
    await categories.getByRole('button').nth(1).click()
    await expect(categories.getByRole('button').nth(1)).toHaveAttribute('aria-pressed', 'true')
    await categories.getByRole('button', { name: 'All Fish' }).click()
  }
  await cards.first().getByRole('button', { name: /Choose cut and weight for/ }).click()
  await expect(page.getByRole('dialog', { name: 'Choose options' })).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog', { name: 'Choose options' })).toHaveCount(0)
  await expect(page.getByRole('navigation', { name: 'Mobile navigation' })).toBeVisible()
  const search = page.getByRole('combobox', { name: 'Search fish by name' })
  await search.fill('Katla')
  await expect(page.locator('.product-card').first()).toContainText(/Katla|Catla|কাতলা/i)
  await page.getByRole('button', { name: 'Clear search' }).click()
})

test('Market journey respects reduced motion', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await openStorefront(page, { waitUntil: 'networkidle' })
  await expect(page.locator('.desktop-header-slot')).toHaveAttribute('data-interactive', '')
  await page.locator('#how').scrollIntoViewIfNeeded()
  for (const image of await page.locator('#how img').all()) {
    await expect(image).toHaveCSS('animation-name', 'none')
  }
  await expect(page.locator('#how [aria-label="Market to kitchen process"] li').first().locator('div').last()).toHaveCSS('animation-name', 'none')
  await page.locator('#faq').scrollIntoViewIfNeeded()
  await page.getByRole('button', { name: 'How much is delivery?' }).click()
  await expect(page.locator('#faq').getByRole('button', { name: 'How much is delivery?' })).toHaveAttribute('aria-expanded', 'true')
})

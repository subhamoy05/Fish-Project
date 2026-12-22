// Run against a local storefront with the configured catalog and Chrome installed.
import { chromium } from 'playwright'
import assert from 'node:assert/strict'

const base = process.env.BASE_URL || 'http://127.0.0.1:3000'
const browser = await chromium.launch({ channel: 'chrome' })
const page = await browser.newPage()
page.setDefaultTimeout(10000)
const errors = []
page.on('pageerror', error => errors.push(error.message))
page.on('console', message => {
  if (message.type() === 'error') console.warn(message.text())
})
const drawer = page.locator('.drawer[data-variant=navigation]')
const field = page.locator('#fish-query')
const resize = width => page.setViewportSize({ width, height: 850 })

async function checkDrawer(width, mode) {
  const trigger = page.locator(width < 768 ? '.menu-toggle' : '.market-nav > button')
  await trigger.click()
  const close = drawer.getByRole('button', { name: 'Close', exact: true })
  await close.waitFor()
  const rect = await close.boundingBox()
  assert(rect.width >= 44 && rect.height >= 44)
  if (mode === 'outside') await page.mouse.click(width - 10, 120)
  else if (mode === 'escape') await page.keyboard.press('Escape')
  else await close.click()
  await drawer.waitFor({ state: 'detached' })
  await page.waitForFunction(() => !document.body.hasAttribute('data-scroll-locked') &&
    getComputedStyle(document.body).overflow !== 'hidden')
  await page.waitForFunction(() => document.activeElement?.matches('.menu-toggle,.market-nav > button'))
}

async function checkSearch() {
  await field.fill('xyzxyzxyz')
  await page.locator('.fish-options[role=status]').waitFor()
  await page.locator('.fish-clear').click()
  await page.waitForFunction(() => document.querySelector('#fish-query').value === '' && !new URLSearchParams(location.search).has('q'))
  assert.equal(await field.inputValue(), '')
  for (const term of ['রুই', 'rohu']) {
    await field.fill(term)
    await page.locator('.fish-options li').first().waitFor()
    await field.press('ArrowDown')
    assert(await field.getAttribute('aria-activedescendant'))
    await field.press('ArrowUp')
    await field.press('Escape')
    assert.equal(await field.getAttribute('aria-expanded'), 'false')
    await field.press('Enter')
    await page.waitForURL(url => url.searchParams.get('q') === term)
  }
  await page.locator('.fish-clear').click()
  await page.waitForFunction(() => document.querySelector('#fish-query').value === '' && !new URLSearchParams(location.search).has('q'))
  await field.click()
  await page.getByRole('listbox', {name: 'Recent searches'}).waitFor()
  await field.press('Escape')
  await field.blur()
}

try {
  for (const route of ['/', '/shop']) {
    await page.goto(base + route, { waitUntil: 'domcontentloaded' })
    await page.locator('.market-row select option').nth(1).waitFor({state:'attached'})
    for (const width of [320,375,390,430,768,1024,1280,1440,1920]) {
      await resize(width)
      await page.waitForFunction(() => document.fonts.status === 'loaded')
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)
      assert(overflow <= 0, route + ' ' + width + ' overflow ' + overflow)
      assert((await field.boundingBox()).width >= 160)
      const overlap = await page.locator('.market-row').evaluate(row => {
        const boxes = Array.from(row.children, el => el.getBoundingClientRect()).filter(rect => rect.width)
        return boxes.some((a, i) => boxes.slice(i+1).some(b =>
          a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom))
      })
      assert(!overlap, 'Overlapping controls at ' + width)
      if (process.env.SCREENSHOTS && route === '/' && [375,1440].includes(width)) {
        await page.waitForTimeout(800) // Allow the existing hero entrance to finish.
        await page.screenshot({path: 'header-' + width + '.png'})
      }
      await checkDrawer(width, 'close')
      if (route === '/' && [375,1440].includes(width)) {
        await checkDrawer(width, 'escape')
        await checkDrawer(width, 'outside')
        await checkDrawer(width, 'close')
      }
      await checkSearch()
      console.log(route, width, 'passed')
    }
  }
  await page.locator('.market-row select').selectOption({index:1})
  await page.waitForURL(url => !!url.searchParams.get('category'))
  await page.locator('.market-row select').selectOption('')
  await page.locator('.market-account > button').click()
  await page.getByRole('link', {name:'Sign In', exact:true}).waitFor()
  await page.keyboard.press('Escape')
  await resize(375)
  await page.locator('.menu-toggle').click()
  await drawer.waitFor()
  await resize(1024)
  await drawer.waitFor({state:'detached'})
  await resize(375)
  await page.locator('.menu-toggle').click()
  await drawer.locator('a[href="/"]').click()
  await page.waitForURL(base + '/')
  await drawer.waitFor({state:'detached'})
  await field.fill('রুই')
  await page.locator('.fish-options li').first().waitFor()
  await field.press('ArrowDown')
  await field.press('Enter')
  await page.waitForURL('**/product/**')
  assert.deepEqual(errors, [])
} finally {
  await browser.close()
}

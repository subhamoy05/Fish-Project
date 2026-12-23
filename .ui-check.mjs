import { chromium } from '@playwright/test'
import { spawn } from 'node:child_process'
const server = spawn(process.execPath, ['node_modules/next/dist/bin/next','start','-p','3307','-H','127.0.0.1'], {stdio:'ignore'})
process.on('exit', () => server.kill())
for (let i=0;i<90;i++) {
  try { await fetch('http://127.0.0.1:3307'); break } catch { await new Promise(r=>setTimeout(r,1000)) }
}
const browser = await chromium.launch({headless:true, executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe', args:['--no-proxy-server']})
for (const width of [375, 768, 1024, 1280, 1440, 1920, 2560]) {
  const page = await browser.newPage({viewport:{width,height:900}})
  const errors = []
  page.on('pageerror', e => errors.push(e.message))
  await page.goto('http://127.0.0.1:3307', {waitUntil:'domcontentloaded', timeout:90000})
  await page.locator('h1').first().waitFor({timeout:90000})
  await page.locator('html[data-brand-entered=true]').waitFor({timeout:90000})
  await page.waitForTimeout(1200)
  const result = await page.evaluate(() => ({
    viewport: innerWidth, scroll: document.documentElement.scrollWidth,
    hero: document.querySelector('section[aria-roledescription="carousel"]')?.getBoundingClientRect().toJSON(),
    row: document.querySelector('.market-row')?.getBoundingClientRect().toJSON(),
    nav: document.querySelector('.market-nav')?.getBoundingClientRect().toJSON(),
    benefits: getComputedStyle(document.querySelector('.store-benefits') || document.body).display,
    image: document.querySelector('[data-state="current"] img')?.naturalWidth
  }))
  console.log(JSON.stringify({width, result, errors}))
  if (width === 1440 || width === 375) await page.screenshot({path: '.ui-' + width + '.png'})
  if (width === 1440) {
    await page.locator('.desktop-language-menu summary').click()
    await page.locator('.desktop-language-options button').nth(1).click()
    await page.locator('.desktop-language-menu summary').click()
    await page.locator('.desktop-language-options button').nth(2).click()
    await page.locator('.desktop-language-menu summary').click()
    await page.locator('.desktop-language-options button').nth(0).click()
    await page.evaluate(() => window.scrollTo(0,0))
    await page.locator('.appearance-dark').click()
    await page.waitForTimeout(1200)
    await page.locator('.appearance-system').click()
    await page.waitForTimeout(1200)
    await page.getByRole('button', {name:'Next slide'}).click()
    console.log('interactions', await page.locator('section[aria-roledescription="carousel"]').getAttribute('data-slide'))
    await page.locator('#fish-query').fill('rohu')
    await page.locator('#fish-query').fill('')
    await page.locator('.compact-location').click()
    await page.getByRole('button', {name:'Close location selector'}).click()
    await page.locator('.market-account > button').click()
    await page.getByRole('button', {name:'Sign In'}).click()
    await page.keyboard.press('Escape')
    await page.locator('.market-cart').click()
    await page.keyboard.press('Escape')
    console.log('Search, location, account and cart controls exercised')
  }
  await page.close()
}
await browser.close()
server.kill()

import { chromium } from '@playwright/test'
import { existsSync } from 'node:fs'
import { mkdir } from 'node:fs/promises'
import { spawn } from 'node:child_process'

const edge = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'
const server = process.env.BRANDING_CHECK_URL ? null : spawn(process.execPath, [
  'node_modules/next/dist/bin/next', 'start', '-H', '127.0.0.1', '-p', '4299',
], { stdio: 'ignore' })
const base = process.env.BRANDING_CHECK_URL || 'http://127.0.0.1:4299'
let browser
await mkdir('docs/branding', { recursive: true })
try {
  for (let attempt = 0; attempt < 60; attempt++) {
    try { if ((await fetch(base + '/logo.svg')).ok) break } catch {}
    await new Promise(resolve => setTimeout(resolve, 500))
  }
  browser = await chromium.launch(existsSync(edge) ? { executablePath: edge } : {})
  for (const width of [320, 375, 390, 768, 1024, 1440, 1920]) {
    const page = await browser.newPage({ viewport: { width, height: 900 }, deviceScaleFactor: 1 })
    await page.goto(base, { waitUntil: 'domcontentloaded', timeout: 60000 })
    const logo = page.locator('.site-head .brand img').first()
    await logo.waitFor({ state: 'visible', timeout: 30000 })
    await logo.evaluate(img => img.decode())
    await page.emulateMedia({ reducedMotion: 'reduce' })
    if (width === 375 || width === 1440) {
      await page.waitForLoadState('networkidle', { timeout: 15000 }).catch(() => {})
    }
    for (const path of width === 320 ? ['/logo.svg', '/favicon.ico', '/favicon-32x32.png', '/apple-touch-icon.png', '/icon-192.png', '/icon-512.png', '/maskable-icon-512.png', '/manifest.webmanifest', '/robots.txt', '/sitemap.xml', '/social-share.jpg'] : []) {
      const response = await page.request.get(base + path)
      if (!response.ok()) throw new Error(path + ' returned ' + response.status())
    }
    const result = await page.evaluate(() => ({
      width: innerWidth,
      documentWidth: document.documentElement.scrollWidth,
      logo: document.querySelector('.site-head .brand img')?.getBoundingClientRect().toJSON(),
      title: document.title,
    }))
    console.log(JSON.stringify(result))
    if (result.documentWidth > width) process.exitCode = 1
    if (width === 375 || width === 1440) {
      await page.screenshot({ path: 'docs/branding/' + (width === 375 ? 'mobile' : 'desktop') + '.png' })
    }
    await page.close()
  }
} finally { await browser?.close(); server?.kill() }

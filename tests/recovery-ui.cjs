const { chromium } = require('@playwright/test')
const fs = require('node:fs/promises')
const path = require('node:path')
async function run() {
  const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH ||
    (process.platform === 'win32' ? 'C:/Program Files/Google/Chrome/Application/chrome.exe' : undefined) })
  await fs.mkdir('artifacts/recovery', { recursive: true })
  for (const [name, width, height] of [['desktop', 1440, 900], ['mobile', 390, 844]]) {
    const page = await browser.newPage({ viewport: { width, height } })
    const user = { id: '00000000-0000-4000-8000-000000000001', aud: 'authenticated', role: 'authenticated', email: 'test@example.invalid' }
    const token = [Buffer.from('{"alg":"HS256","typ":"JWT"}').toString('base64url'),
      Buffer.from(JSON.stringify({ sub: user.id, exp: Math.floor(Date.now()/1000)+3600, role: 'authenticated' })).toString('base64url'), 'test'].join('.')
    await page.route('**/auth/v1/**', async route => {
      const url = new URL(route.request().url())
      const headers = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': 'GET,POST,PUT,OPTIONS' }
      const json = url.pathname.endsWith('/verify') ? { user, access_token: token, refresh_token: 'fixture', expires_in: 3600, token_type: 'bearer' }
        : url.pathname.endsWith('/user') ? user : {}
      await route.fulfill({ status: 200, headers, json })
    })
    await page.route('http://localhost:39123/**', async route => {
      const url = new URL(route.request().url())
      const file = url.pathname === '/reset-password' ? '.next/server/app/reset-password.html'
        : url.pathname === '/auth/reset-password' ? '.next/server/app/auth/reset-password.html'
        : url.pathname.startsWith('/_next/static/') ? '.next/static/' + url.pathname.slice('/_next/static/'.length)
        : 'public/' + url.pathname.slice(1)
      try {
        const body = await fs.readFile(file)
        const ext = path.extname(file)
        await route.fulfill({ body, contentType: ({ '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.woff2': 'font/woff2' })[ext] || 'application/octet-stream' })
      } catch { await route.abort() }
    })
    await page.goto('http://localhost:39123/reset-password')
    await page.getByRole('heading', { name: 'This link can’t be used' }).waitFor()
    await page.waitForTimeout(800)
    await page.screenshot({ path: 'artifacts/recovery/' + name + '.png', fullPage: true })
    console.log(name, 'invalid state visible, document width', await page.evaluate(() => document.documentElement.scrollWidth))
    if (name === 'desktop') {
      for (const size of [320, 360, 375, 390, 393, 414, 430, 768, 1024, 1440, 1920]) {
        await page.setViewportSize({ width: size, height: 900 })
        const scrollWidth = await page.evaluate(() => document.documentElement.scrollWidth)
        if (scrollWidth > size) throw new Error('Horizontal overflow at ' + size)
      }
      await page.setViewportSize({ width, height })
    }
    const back = await page.getByRole('link', { name: 'Back to sign in' }).getAttribute('href')
    if (back !== '/?auth=login') throw new Error('Unexpected sign-in destination')
    await page.goto('http://localhost:39123/auth/reset-password')
    await page.getByRole('heading', { name: /This link can.t be used/ }).waitFor()
    await page.getByRole('button', { name: 'Get a new link' }).waitFor()
    console.log(name, 'storefront recovery route uses the ocean design')
    await page.goto('http://localhost:39123/reset-password?error_code=otp_expired')
    await page.getByRole('heading', { name: 'This link can’t be used' }).waitFor()
    await page.getByRole('button', { name: 'Get a new link' }).click()
    await page.getByRole('heading', { name: 'Reset your password' }).waitFor()
    console.log(name, 'request form visible', await page.getByRole('textbox', { name: 'Email address' }).isVisible())
    await page.getByRole('textbox', { name: 'Email address' }).fill('test@example.invalid')
    await page.getByRole('button', { name: 'Send reset link' }).click()
    await page.getByRole('heading', { name: 'Check your inbox' }).waitFor({ timeout: 10000 })
    console.log(name, 'cooldown disabled', await page.getByRole('button', { name: /Resend email in/ }).isDisabled())
    await page.getByRole('button', { name: 'Change email' }).click()
    await page.goto('http://localhost:39123/reset-password?verify=1#type=recovery&token_hash=fixture')
    await page.getByRole('heading', { name: 'Create a new password' }).waitFor({ timeout: 10000 })
    await page.getByLabel('New password', { exact: true }).fill('FixturePassword123!')
    await page.getByLabel('Confirm new password').fill('DifferentPassword123!')
    await page.getByRole('button', { name: 'Update password' }).click()
    await page.getByRole('alert').filter({ hasText: 'Passwords do not match.' }).waitFor()
    await page.getByLabel('Confirm new password').fill('FixturePassword123!')
    await page.getByRole('button', { name: 'Update password' }).click()
    await page.getByRole('heading', { name: 'Password updated!' }).waitFor({ timeout: 10000 })
    console.log(name, 'mock recovery and validation passed')
    await page.close()
  }
  await browser.close()
}
run().catch(error => { console.error(error); process.exitCode = 1 })

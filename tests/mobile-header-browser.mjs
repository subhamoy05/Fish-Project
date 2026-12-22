// Run against a local Next server with Chrome installed.
// BASE_URL and CHROME_PATH can override the defaults.
import { spawn } from 'node:child_process'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import assert from 'node:assert/strict'

const profile = process.env.DEBUG_PORT ? null : await mkdtemp(join(tmpdir(), 'tazamachh-header-'))
const chrome = profile && spawn(process.env.CHROME_PATH || 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', [
  '--headless=new', '--disable-gpu', '--no-first-run', '--remote-debugging-port=9330',
  `--user-data-dir=${profile}`, 'about:blank',
], { stdio: 'ignore' })
const delay = ms => new Promise(resolve => setTimeout(resolve, ms))
let socket
try {
  let targets
  for (let i = 0; i < 100; i++) {
    try { targets = await (await fetch(`http://127.0.0.1:${process.env.DEBUG_PORT || 9330}/json/list`)).json(); break } catch { await delay(100) }
  }
  const page = targets?.find(target => target.type === 'page' && target.url === 'about:blank')
    || targets?.find(target => target.type === 'page' && !target.url.startsWith('chrome-extension:'))
  assert.ok(page, 'Browser page debugging endpoint available')
  socket = new WebSocket(page.webSocketDebuggerUrl)
  await new Promise((resolve, reject) => { socket.onopen = resolve; socket.onerror = reject })
  let id = 0
  const pending = new Map()
  socket.onmessage = event => {
    const msg = JSON.parse(event.data)
    if (msg.id && pending.has(msg.id)) {
      const { resolve, reject } = pending.get(msg.id)
      pending.delete(msg.id)
      if (msg.error) reject(new Error(msg.error.message))
      else resolve(msg.result)
    }
  }
  const send = (method, params = {}) => new Promise((resolve, reject) => {
    const requestId = ++id
    pending.set(requestId, { resolve, reject })
    socket.send(JSON.stringify({ id: requestId, method, params }))
  })
  const evaluate = async expression => {
    const result = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true })
    if (result.exceptionDetails) throw new Error(result.exceptionDetails.text)
    return result.result.value
  }
  await send('Page.enable')
  await send('Page.addScriptToEvaluateOnNewDocument', { source: "sessionStorage.setItem('freshcatch:location-dismissed','yes')" })
  const routes = [
    ['/', 'full'], ['/shop', 'full'], ['/shop?category=river', 'full'],
    ['/product/rohu', 'compact'], ['/cart', 'compact'], ['/checkout', 'compact'],
    ['/orders', 'compact'], ['/order/test', 'compact'], ['/account', 'compact'],
    ['/account?tab=settings', 'compact'], ['/login', 'minimal'], ['/register', 'minimal'],
    ['/login?complete=1', 'minimal'],
  ]
  for (const width of process.argv.includes('--quick') ? [390] : [320, 360, 375, 390, 430, 767]) {
    await send('Emulation.setDeviceMetricsOverride', { width, height: 800, deviceScaleFactor: 1, mobile: false })
    for (const [path, variant] of routes) {
      await send('Page.navigate', { url: (process.env.BASE_URL || 'http://localhost:3000') + path })
      let state
      for (let i = 0; i < 120; i++) {
        await delay(250)
        state = await evaluate(`(() => {
          const head = document.querySelector('.site-head');
          const compact = document.querySelector('.mobile-route-header');
          const shown = el => !!el && getComputedStyle(el).display !== 'none' && el.getBoundingClientRect().height > 0;
          return { url: location.pathname + location.search, ready: document.readyState === 'complete' && !!head,
            full: shown(head), compact: shown(compact),
            width: document.documentElement.scrollWidth,
            headerHeight: compact?.getBoundingClientRect().height || 0,
            variant: head?.dataset.mobileVariant, text: document.body?.innerText.slice(0, 500) };
        })()`)
        if (state.url === path && state.ready && state.variant === variant &&
          state.full === (variant === 'full') && state.compact === (variant !== 'full')) break
      }
      assert.ok(state.url === path && state.ready && state.variant === variant, `${width} ${path}: route rendered ${JSON.stringify(state)}`)
      assert.equal(state.full, variant === 'full', `${width} ${path}: full header`)
      assert.equal(state.compact, variant !== 'full', `${width} ${path}: route header`)
      assert.ok(state.width <= width, `${width} ${path}: horizontal overflow ${state.width}`)
      if (variant !== 'full') assert.ok(state.headerHeight <= 64, `${width} ${path}: compact height`)
    }
    console.log(`Passed mobile routes at ${width}px`)
  }
  const base = process.env.BASE_URL || 'http://localhost:3000'
  const waitFor = async expression => {
    for (let i = 0; i < 120; i++) {
      try { if (await evaluate(expression)) return } catch { /* document navigating */ }
      await delay(250)
    }
    throw new Error(`Timed out: ${expression}`)
  }
  // RecoveryForm canonicalizes the old address to the standalone reset page.
  await send('Page.navigate', { url: base + '/auth/reset-password' })
  await waitFor("location.pathname === '/reset-password' && !!document.querySelector('h1')")
  assert.equal(await evaluate("document.querySelectorAll('.site-head,.mobile-route-header').length"), 0)
  assert.ok(await evaluate("document.documentElement.scrollWidth <= innerWidth"))
  await send('Page.navigate', { url: base + '/' })
  await waitFor("location.pathname === '/' && !!document.querySelector('.shopping-scroll-bar')")
  await delay(1500)
  await evaluate("window.scrollTo({top: 1000, behavior: 'instant'})")
  await delay(400)
  assert.ok(await evaluate('window.scrollY > 700'), 'home scrolls down')
  await evaluate("window.scrollTo({top: 700, behavior: 'instant'})")
  await waitFor("document.querySelector('.shopping-scroll-bar')?.dataset.visible === 'true'")
  await evaluate("window.scrollTo({top: 1000, behavior: 'instant'})")
  await waitFor("document.querySelector('.shopping-scroll-bar')?.inert === true")
  await send('Page.navigate', { url: base + '/cart' })
  await waitFor("location.pathname === '/cart' && !!document.querySelector('.mobile-route-header')")
  await evaluate('history.back()')
  await waitFor("location.pathname === '/' && !!document.querySelector('.shopping-scroll-bar')")
  await send('Page.reload')
  await waitFor("location.pathname === '/' && !!document.querySelector('.shopping-scroll-bar')")
  await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false })
  await send('Page.navigate', { url: base + '/cart' })
  await waitFor("location.pathname === '/cart' && !!document.querySelector('.site-head')")
  assert.equal(await evaluate("getComputedStyle(document.querySelector('.site-head')).display !== 'none'"), true)
  assert.equal(await evaluate("getComputedStyle(document.querySelector('.mobile-route-header')).display === 'none'"), true)
  console.log('Passed scroll, history, refresh and desktop header checks')
} finally {
  socket?.close()
  if (chrome && chrome.exitCode === null) {
    const exited = new Promise(resolve => chrome.once('exit', resolve))
    chrome.kill()
    await exited
  }
  if (profile) await rm(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 })
}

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

  const base = process.env.BASE_URL || 'http://127.0.0.1:3177'
  const waitFor=async expr=>{
    for(let i=0;i<80;i++) {
      if(await evaluate(expr))return
      await delay(150)
    }
    throw Error(expr+': '+await evaluate('document.body.innerText.slice(0,500)'))
  }
  const click=async selector=>{
    const q='document.querySelector('+JSON.stringify(selector)+')'
    await waitFor('!!'+q)
    await evaluate(q+'.click()')
    await delay(450)
  }
  const snap=async name=>{const {data}=await send('Page.captureScreenshot');(await import('node:fs')).writeFileSync('shop-'+name+'.png',Buffer.from(data,'base64'))}
  const resize=async width=>{
    await send('Emulation.setDeviceMetricsOverride',{width,height:800,deviceScaleFactor:1,mobile:false})
    await delay(400)
  }
  await resize(360)
  await send('Page.navigate',{url:base+'/shop'})
  await waitFor("!!document.querySelector('.catch-card')")
  await delay(800)
  for(const w of [320,360,375,390,414,430,768,1024,1440]){
    await resize(w)
    const result=await evaluate("({width:document.documentElement.scrollWidth,columns:getComputedStyle(document.querySelector('.catch-grid')).gridTemplateColumns.split(' ').length,search:[...document.querySelectorAll('[aria-label=\\\"Search fish\\\"]')].filter(el=>el.offsetHeight && getComputedStyle(el).visibility==='visible').length,cards:document.querySelectorAll('.catch-card').length})")
    console.log(w,result)
    if([320,390,768,1440].includes(w))await snap(w)
    assert.ok(result.width<=w && result.search===1)
  }
  await resize(390)
  await evaluate("window.scrollTo({top:740,behavior:'instant'})")
  await delay(400)
  await snap('scroll')
  await evaluate("window.scrollTo({top:0,behavior:'instant'})")
  await delay(400)
  await click('.fish-rail button:nth-child(2)')
  await waitFor("location.search.includes('category')")
  await click('.fish-rail button:first-child')
  await click('.fish-tools button')
  await snap('filters')
  await click('.fish-filters button')
  await click('.fish-filters footer button:last-child')
  console.log('Budget',await evaluate("document.querySelector('.catch-grid')?.innerText.slice(0,200)"))
  assert.ok(await evaluate("Array.from(document.querySelectorAll('.catch-buy b')).every(el=>Number(el.innerText.slice(1))<200)"))
  await click('.fish-chips button:last-child')
  await click('.fish-tools button:last-child')
  await click('.fish-sort button:nth-child(2)')
  await evaluate("window.scrollTo({top:650,behavior:'instant'})")
  await delay(350)
  await evaluate("window.scrollTo({top:450,behavior:'instant'})")
  await waitFor("document.querySelector('.shopping-scroll-bar').dataset.visible==='true'")
  await click('.shopping-scroll-bar [aria-label="Search fish"]')
  await snap('search')
  console.log('focus',await evaluate('document.activeElement.tagName'))
  await send('Input.insertText',{text:'রুই'})
  await delay(700)
  await snap('results')
  await waitFor("document.querySelector('.catch-info')?.innerText.includes('Rohu')")
  await click('.catch-buy button')
  await snap('options')
  await click('.sheet .panel-head button')
  await click('.catch-photo a')
  await waitFor("location.pathname.startsWith('/product/')")
  await evaluate('history.back()')
  await waitFor("document.querySelector('.find-field input')?.value==='রুই'")
  await click('.find-head button')
  console.log('Back to',await evaluate('location.href'))
  await evaluate(`(async()=>{
    const {delivery:d}=await (await fetch('/api/storefront/bootstrap')).json()
    const z=d.zones.find(z=>z.active&&z.pin==='700109')||d.zones.find(z=>z.active)
    const l=d.localities.find(l=>l.zoneId===z.id&&l.active)
    localStorage.setItem('freshcatch:delivery-location',JSON.stringify({confirmed:true,zoneId:z.id,localityId:l?.id,pin:z.pin,area:l?.name||z.name,validatedAt:new Date().toISOString()}))
  })()`)
  assert.equal(await evaluate('location.search'),'?sort=low')
  await evaluate("window.scrollTo({top:650,behavior:'instant'})")
  await delay(350)
  await evaluate("window.scrollTo({top:450,behavior:'instant'})")
  await waitFor("document.querySelector('.shopping-scroll-bar').dataset.visible==='true'")
  await click('.shopping-scroll-bar [aria-label="Search fish"]')
  await waitFor("document.querySelector('.find-suggest')?.innerText.includes('রুই')")
  await click('.find-suggest h2 button')
  await evaluate("document.querySelector('.find-field input').focus()")
  await send('Input.insertText',{text:'zzznotafish'})
  await waitFor("!!document.querySelector('.find-empty')")
  await click('.find-field button')
  await waitFor("!!document.querySelector('.find-suggest')")
  await send('Page.navigate',{url:base+'/shop'})
  await waitFor("!!document.querySelector('.market-delivery')")
  await click('.catch-photo button')
  await waitFor("document.querySelector('.catch-photo button').ariaPressed==='true'")
  await click('.catch-photo button')
  await click('.catch-buy button')
  await click('.sheet .cut-options button:nth-child(2)')
  await click('.sheet .purchase-action button')
  await waitFor("!!document.querySelector('.catch-quantity')")
  await delay(2600)
  await snap('cart')
  await click('.catch-quantity button:last-child')
  await click('.sheet .btn.primary')
  await click('.sheet .purchase-action button')
  await waitFor("document.querySelector('.market-cart b')?.innerText==='2'")
  await click('.catch-quantity button:nth-child(2)')
  await waitFor("document.querySelectorAll('.variant-row').length===2")
  console.log('Cart',await evaluate("document.querySelector('.sheet').innerText"))
  await click('.sheet .panel-head button')
  await evaluate("window.scrollTo({top:860,behavior:'instant'})")
  await delay(400)
  const oldY=await evaluate("scrollY")
  console.log('Before detail',oldY)
  await click('.catch-card:nth-child(7) .catch-photo a')
  await waitFor("location.pathname.startsWith('/product/')")
  await delay(500)
  await evaluate('history.back()')
  await waitFor("!!document.querySelector('.catch-card')")
  await delay(800)
  console.log('Restored scroll',await evaluate('scrollY'))
  assert.ok(Math.abs(await evaluate('scrollY')-oldY)<3)
  await evaluate("Array.from(document.querySelectorAll('.catch-buy button')).at(-1)?.scrollIntoView({block:'center',behavior:'instant'})")
  await delay(500)
  console.log('Last action',await evaluate("Array.from(document.querySelectorAll('.catch-buy button')).at(-1).getBoundingClientRect().bottom"))
  await send('Network.enable')
  await send('Network.setBlockedURLs',{urls:['*/api/storefront/bootstrap*']})
  await send('Page.reload')
  await waitFor("document.body.innerText.includes('Unable to load fish')")
  await send('Network.setBlockedURLs',{urls:[]})
  await click('.fish-shop>button:last-child')
  await waitFor("!!document.querySelector('.catch-card')")
  console.log('Retry passed')
} finally {
  socket?.close()
  chrome?.kill()
  if(profile) await rm(profile,{recursive:true,force:true,maxRetries:6})
}

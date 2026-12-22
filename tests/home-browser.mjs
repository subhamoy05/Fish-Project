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

  const base = process.env.BASE_URL || 'http://127.0.0.1:3128'
  await send('Page.navigate',{url:base})
  await delay(4500)
  for(const width of [320,360,370,390,430,768,1024,1440]){
    await send('Emulation.setDeviceMetricsOverride',{width,height:800,deviceScaleFactor:1,mobile:false})
    await delay(350)
    const result = await evaluate("({header:!!document.querySelector('.site-head'),width:document.documentElement.scrollWidth,items:document.querySelectorAll('.product-card').length})")
    console.log(width,result)
    assert.ok(result.header)
    if([360,1440].includes(width)) (await import('node:fs')).writeFileSync((process.env.CAPTURE || 'after')+width+'.png',Buffer.from((await send('Page.captureScreenshot')).data,'base64'))
    if(result.width>width) process.exitCode=1
  }
  const size = (height=800) => send('Emulation.setDeviceMetricsOverride',{width:360,height,deviceScaleFactor:1,mobile:false})
  await size()
  const check = async expression => {
    for(let i=0;i<70;i++){
      if(await evaluate(expression)) return
      await delay(200)
    }
    throw new Error(expression+' '+await evaluate('document.body.innerText.slice(0,600)'))
  }
  const click = async selector => {
    await check('!!document.querySelector('+JSON.stringify(selector)+')')
    await evaluate('document.querySelector('+JSON.stringify(selector)+').click()')
    await delay(380)
  }
  await check("!!document.querySelector('.counter-card')")
  assert.ok(await evaluate("document.querySelector('.counter-copy button').getBoundingClientRect().bottom<740"))
  await evaluate("document.querySelectorAll('.counter-copy button')[5].scrollIntoView({block:'center',behavior:'instant'})")
  await delay(350)
  assert.ok(await evaluate("document.querySelectorAll('.counter-copy button')[5].getBoundingClientRect().bottom<740"))
  await evaluate('window.scrollBy({top:-80,behavior:\'instant\'})')
  await check("document.querySelector('.shopping-scroll-bar').dataset.visible==='true'")
  await click('.shopping-scroll-bar button[aria-label="Search fish"]')
  assert.ok(await evaluate("document.activeElement.id==='fish-query'"))
  await evaluate("document.activeElement.blur()")
  await click('.fish-counter .counter-filters button:nth-child(2)')
  assert.ok(await evaluate("Array.from(document.querySelectorAll('.counter-copy b')).every(el=>Number(el.innerText.slice(1))<200)"))
  await click('.counter-status button')
  await evaluate("document.documentElement.style.fontSize='200%'")
  await delay(300)
  console.log('200%',await evaluate("document.documentElement.scrollWidth"),await evaluate("getComputedStyle(document.querySelector('.product-grid')).gridTemplateColumns"))
  await evaluate("document.documentElement.style.fontSize='';document.querySelector('#faq summary:last-of-type').scrollIntoView({block:'center',behavior:'instant'})")
  await delay(300)
  console.log('FAQ',await evaluate("document.querySelector('#faq summary').getBoundingClientRect().bottom"))
  await evaluate("localStorage.setItem('freshcatch:delivery-location',JSON.stringify({pin:'000000',unsupported:true}))")
  await send('Page.reload')
  await check("document.querySelector('.market-location')?.innerText.includes('Change area')")
  await evaluate(`(async()=>{
    const {delivery:d}=await (await fetch('/api/storefront/bootstrap')).json()
    const z=d.zones.find(z=>z.active&&z.pin==='700109')||d.zones.find(z=>z.active)
    const l=d.localities.find(l=>l.zoneId===z.id&&l.active)
    localStorage.setItem('freshcatch:delivery-location',JSON.stringify({confirmed:true,zoneId:z.id,localityId:l?.id,pin:z.pin,area:l?.name||z.name,validatedAt:new Date().toISOString()}))
  })()`)
  await send('Page.reload')
  await check("!!document.querySelector('.market-delivery')")
  console.log('area',await evaluate("document.querySelector('.market-delivery').innerText"))
  await size(400)
  await evaluate("document.querySelector('#fish-query').focus()")
  await send('Input.insertText',{text:'xyznoresult'})
  await check("document.body.innerText.includes('No matching')")
  await evaluate("document.querySelector('#fish-query').select()")
  await send('Input.insertText',{text:'রুই'})
  await delay(650)
  console.log('results',await evaluate("document.body.innerText.slice(0,350)"))
  await size()
  await evaluate("document.querySelector('.counter-copy button').focus()")
  const position = await evaluate('scrollY')
  await click('.counter-copy button')
  await click('.sheet .cut-options button:nth-child(2)')
  const price=await evaluate("document.querySelector('.sheet .purchase-action button').innerText.split('· ').pop()")
  const grams=await evaluate("document.querySelector('.sheet .pills .selected').innerText")
  console.log('portion',price,grams)
  await send('Network.enable')
  await send('Network.setBlockedURLs',{urls:['*/api/storefront/bootstrap*']})
  await click('.sheet .purchase-action button')
  await check("!!document.querySelector('.sheet [role=alert]')")
  await send('Network.setBlockedURLs',{urls:[]})
  await evaluate("const btn=document.querySelector('.sheet .purchase-action button');btn.click();btn.click()")
  await check("document.querySelector('.market-cart b')?.innerText==='1'")
  assert.equal(await evaluate("document.querySelector('.market-cart b').innerText"),'1')
  await delay(500)
  console.log('focus restored',await evaluate("document.activeElement.matches('.counter-copy button')"),'scroll delta',await evaluate('scrollY')-position)
  await click('.market-cart')
  const cart=await evaluate("document.querySelector('.cart-lines').innerText")
  console.log('cart',cart)
  assert.ok(cart.includes(price)&&cart.includes(grams))
  await click('.drawer .panel-head button')
  assert.equal(await evaluate("document.querySelector('#fish-query').value"),'রুই')
  // Override read-only responses in this temporary browser profile only.
  await send('Page.addScriptToEvaluateOnNewDocument',{source:`
    const originalFetch = window.fetch.bind(window)
    window.fetch = async (...args) => {
      const response = await originalFetch(...args)
      if (!String(args[0]).includes('/api/storefront/bootstrap')) return response
      const payload = await response.json()
      payload.reviews = []
      const total = JSON.parse(localStorage.getItem('freshcatch:cart'))[0]
      const limit = Number(sessionStorage.getItem('test-gap') || '8000')
      for (const zone of payload.delivery.zones) {
        zone.deliveryFeePaise=4900
        zone.freeDeliveryAbovePaise=Math.round(total.product.price*total.grams/10)+limit
        zone.cutoffTime=limit?'23:59':'01:00'
      }
      return Response.json(payload)
    }
    const NativeDate=Date
    window.Date=class extends NativeDate {
      constructor(...args){super(...(args.length?args:[new NativeDate().setUTCHours(8,0,0,0)]))}
    }
  `})
  await send('Page.reload')
  await check("document.querySelector('.market-delivery')?.innerText.includes('Add ₹80 more')")
  const before = await evaluate("document.querySelector('.market-delivery').innerText")
  assert.equal(await evaluate("document.querySelectorAll('.reviews').length"),0)
  await evaluate("sessionStorage.setItem('test-gap','0')")
  await send('Page.reload')
  await check("document.querySelector('.market-delivery')?.innerText.includes('Free delivery')")
  const after = await evaluate("document.querySelector('.market-delivery').innerText")
  console.log('Fixture windows',before,after)
  assert.notEqual(before.split(' · ')[0],after.split(' · ')[0])
} finally {
  socket?.close()
  chrome?.kill()
  if(profile) await rm(profile,{recursive:true,force:true,maxRetries:6})
}

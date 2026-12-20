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

  const base = process.env.BASE_URL || 'http://127.0.0.1:3142'
  await send('Page.navigate',{url:base})
  await delay(3000)
  const nav = '.shopping-bottom-navigation nav'
  const waitFor = async expr => {
    for(let i=0;i<80;i++){
      if(await evaluate(expr)) return
      await delay(100)
    }
    throw Error(expr+' '+await evaluate("location.pathname+' '+document.body.innerText.slice(0,160)"))
  }
  const current = label => waitFor("document.querySelector('.shopping-bottom-navigation nav [aria-current=page]')?.innerText==='"+label+"'")
  const tap = async index => {
    const point = await evaluate("(()=>{const r=document.querySelectorAll('.shopping-bottom-navigation nav button')["+index+"].getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2}})()")
    for(const type of ['mousePressed','mouseReleased']) await send('Input.dispatchMouseEvent',{type,...point,button:'left',clickCount:1})
    await delay(340)
  }
  await current('Home')
  for(const width of [320,360,390,414,430,768]){
    await send('Emulation.setDeviceMetricsOverride',{width,height:800,deviceScaleFactor:1,mobile:false})
    await delay(380)
    const rects = await evaluate("Array.from(document.querySelectorAll('"+nav+" button'),b=>[b.clientWidth,b.clientHeight,b.scrollWidth,b.querySelector('svg').clientWidth])")
    console.log(width,rects)
    assert.ok(rects.length===5 && rects.every(([w,h,s,i])=>w>=44&&h>=64&&s<=w+1&&i===26))
    if(width===390 || width===320) (await import('node:fs')).writeFileSync('nav-'+width+'.png',Buffer.from((await send('Page.captureScreenshot',{clip:{x:0,y:724,width:width-15,height:76,scale:2}})).data,'base64'))
    await tap(2)
    await waitFor("document.activeElement.id==='fish-query' && !document.querySelector('.shopping-bottom-navigation').offsetHeight")
    await evaluate('document.activeElement.blur()')
    await tap(1)
    await current('Categories')
    await tap(3)
    await current('Orders')
    await tap(4)
    await current('Account')
    await tap(0)
    await current('Home')
    console.log('All five passed',width)
  }
  await evaluate('history.back()')
  await current('Account')
  await evaluate('history.forward()')
  await current('Home')
  console.log('History passed')
} finally {
  socket?.close()
  chrome?.kill()
  if(profile) await rm(profile,{recursive:true,force:true,maxRetries:6})
}

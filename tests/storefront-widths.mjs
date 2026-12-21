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

  const base = process.env.BASE_URL || 'http://127.0.0.1:3128'
  await send('Page.navigate',{url:base})
  await delay(3000)
  for(const width of [320,360,370,375,390,414,430,768,1024,1280,1440,1920]){
    await send('Emulation.setDeviceMetricsOverride',{width,height:800,deviceScaleFactor:1,mobile:false})
    await delay(350)
    const result = await evaluate("({header:!!document.querySelector('.site-head'),width:document.documentElement.scrollWidth,items:document.querySelectorAll('.product-card').length})")
    console.log(width,result)
    assert.ok(result.header)
    if([390,1440].includes(width)) (await import('node:fs')).writeFileSync((process.env.CAPTURE || 'after')+width+'.png',Buffer.from((await send('Page.captureScreenshot')).data,'base64'))
    if(result.width>width) process.exitCode=1
  }
  await send('Page.navigate',{url:base+'/shop?q='+encodeURIComponent('কাতলা')})
  await delay(600)
  for(let i=0;i<60;i++){
    if(await evaluate("location.pathname==='/shop' && !!document.querySelector('.catch-info > a')")) break
    await delay(250)
  }
  const titles = () => evaluate("Array.from(document.querySelectorAll('.catch-info > a'),a=>a.textContent)")
  const bn = await titles()
  await send('Page.navigate',{url:base+'/shop?q=Catla'})
  await delay(600)
  for(let i=0;i<60;i++){
    if(await evaluate("location.pathname==='/shop' && !!document.querySelector('.catch-info > a')")) break
    await delay(250)
  }
  console.log('Bengali results',bn,'English',await titles())
  assert.ok(bn.some(name => /catla|katla/i.test(name)))
  assert.deepEqual(await titles(),bn)
} finally {
  socket?.close()
  chrome?.kill()
  if(profile) await rm(profile,{recursive:true,force:true,maxRetries:6})
}

const { chromium } = require('playwright')
const fs = require('fs')
const { spawn } = require('child_process')
const server = spawn(process.execPath,[require.resolve('next/dist/bin/next'),'start','--port','3287','--hostname','127.0.0.1'],{stdio:'ignore'})
server.unref()
process.on('exit',()=>server.kill())
;(async () => {
  for(let i=0;i<80;i++) {
    try { await fetch('http://127.0.0.1:3287/icon.svg',{signal:AbortSignal.timeout(1000)}); break } catch { await new Promise(r=>setTimeout(r,250)) }
  }
  fs.mkdirSync('docs/screenshots', { recursive: true })
  const systemChrome = 'C:/Program Files/Google/Chrome/Application/chrome.exe'
  const executablePath = process.env.CHROME_PATH || (fs.existsSync(systemChrome) ? systemChrome : undefined)
  const browser = await chromium.launch({headless:true, args:['--no-proxy-server'], executablePath})
  const sizes = process.env.AUTH_SCREENSHOTS_ONLY ? [[390,844],[1440,900]] : [[320,568],[360,800],[390,844],[430,932],[768,1024],[820,1180],[1024,768],[1366,768],[1440,900],[1920,1080],[844,390]]
  for (const [width,height] of sizes) {
    const page=await browser.newPage({viewport:{width,height}})
    await page.addInitScript(()=>sessionStorage.setItem('rojfresh-splash-seen','1'))
    const errors=[]
    page.on('pageerror',e=>errors.push(e.message))
    if (width === 390 || width === 1440) {
      await page.goto('http://127.0.0.1:3287/', {waitUntil:'domcontentloaded'})
      const headerAccount = page.locator('.account-trigger')
      const mobileAccount = page.getByRole('navigation', {name:'Mobile navigation'}).getByRole('button', {name:'Account', exact:true})
      for (const trigger of [headerAccount, mobileAccount]) {
        if (!await trigger.isVisible()) continue
        await trigger.hover()
        if (await page.locator('#rojfresh-account-panel').count()) throw Error('Guest menu appeared on hover')
        const before = page.url()
        await trigger.click()
        await page.locator('dialog.rf-login-backdrop-root[open]').waitFor()
        if (page.url() !== before || await page.locator('#rojfresh-account-panel').count()) throw Error('Guest account did not open directly')
        if (await page.locator('dialog.rf-login-backdrop-root[open]').count() !== 1) throw Error('Duplicate login dialogs')
        await page.keyboard.press('Escape')
        await page.locator('dialog.rf-login-backdrop-root[open]').waitFor({state:'hidden'})
      }
    }
    await page.goto('http://127.0.0.1:3287/?auth=login',{waitUntil:'domcontentloaded',timeout:90000})
    const dialog=page.locator('dialog.rf-login-backdrop-root')
    await dialog.waitFor({state:'visible',timeout:30000}).catch(async e=>{
      console.log('page',page.url(),'errors',errors, (await page.locator('body').innerText()).slice(0,300))
      throw e
    })
    await page.waitForTimeout(500)
    await page.evaluate(()=>document.fonts.ready)
    const metrics=await dialog.locator('.rf-login-card').evaluate(el=>({width:el.clientWidth,scrollWidth:el.scrollWidth,height:el.clientHeight,scrollHeight:el.scrollHeight}))
    if(width===1440 || width===390) await page.screenshot({path:'docs/screenshots/auth-'+width+'.png'})
    if(width===390) {
      await page.evaluate(()=>document.documentElement.dataset.appearance='dark')
      await page.screenshot({path:'docs/screenshots/auth-mobile-dark.png'})
      await page.evaluate(()=>document.documentElement.dataset.appearance='light')
    }
    await dialog.getByRole('button',{name:'Create an account'}).click()
    await dialog.getByPlaceholder('e.g. Ananya Chatterjee').waitFor()
    if(width===390 || width===1440) {
      await page.waitForTimeout(300)
      await page.screenshot({path:'docs/screenshots/auth-register-'+width+'.png'})
    }
    await dialog.getByRole('button',{name:'Sign in',exact:true}).click()
    await page.waitForTimeout(500)
    await dialog.getByRole('button',{name:'Forgot password?'}).click()
    if(width===390 || width===1440) {
      await page.waitForTimeout(300)
      await page.screenshot({path:'docs/screenshots/auth-reset-'+width+'.png'})
    }
    await dialog.getByRole('button',{name:'Back to Sign In'}).click()
    await dialog.getByRole('button',{name:'Show password'}).click()
    await page.keyboard.press('Escape')
    await dialog.waitFor({state:'hidden'})
    console.log(width,height,JSON.stringify(metrics),'errors',errors.length)
    await page.close()
  }
  await browser.close()
})().catch(e=>{console.error(e);process.exit(1)})

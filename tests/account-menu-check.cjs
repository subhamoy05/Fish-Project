const { chromium } = require('playwright')
const { spawn } = require('child_process')
require('@next/env').loadEnvConfig(process.cwd())
const server = spawn(process.execPath,[require.resolve('next/dist/bin/next'),'start','--port','3288','--hostname','127.0.0.1'],{stdio:'ignore'})
server.unref()
process.on('exit',()=>server.kill())
;(async()=>{
  for(let i=0;i<60;i++){
    try { await fetch('http://127.0.0.1:3288/icon.svg',{signal:AbortSignal.timeout(1000)}); break }
    catch { await new Promise(r=>setTimeout(r,250)) }
  }
  const systemChrome='C:/Program Files/Google/Chrome/Application/chrome.exe'
  const executablePath=process.env.CHROME_PATH || (require('fs').existsSync(systemChrome) ? systemChrome : undefined)
  const browser=await chromium.launch({executablePath,args:['--no-proxy-server']})
  try {
    for(const roles of [['customer'],['customer','admin'],['customer','super_admin'],['customer','delivery_staff']]) {
      const context=await browser.newContext({viewport:{width:1440,height:900}})
      const id='11111111-1111-4111-8111-111111111111'
      const user={id,email:'test@example.com',aud:'authenticated',role:'authenticated',app_metadata:{},user_metadata:{},created_at:new Date().toISOString()}
      const enc=v=>Buffer.from(JSON.stringify(v)).toString('base64url')
      const token=enc({alg:'HS256',typ:'JWT'})+'.'+enc({sub:id,exp:Math.floor(Date.now()/1000)+3600,role:'authenticated'})+'.test'
      const session={access_token:token,refresh_token:'test',token_type:'bearer',expires_in:3600,expires_at:Math.floor(Date.now()/1000)+3600,user}
      const ref=new URL(process.env.NEXT_PUBLIC_SUPABASE_URL).hostname.split('.')[0]
      await context.addCookies([{name:'sb-'+ref+'-auth-token',value:'base64-'+enc(session),domain:'127.0.0.1',path:'/'}])
      await context.route('**/*',async route=>{
        const url=new URL(route.request().url())
        if(url.origin !== 'http://127.0.0.1:3288') return route.abort()
        if(url.pathname==='/api/customer/account') return route.fulfill({json:{user,roles,profile:{id,full_name:'Test Customer'},addresses:[],notifications:[],coupons:[],wishlistProductIds:[]}})
        if(url.pathname==='/api/orders') return route.fulfill({json:{orders:[]}})
        return route.continue()
      })
      const page=await context.newPage()
      const hydrationErrors=[]
      const checkHydration=message=>{
        if (/hydration|did not match|server rendered HTML|React error #418/i.test(message)) hydrationErrors.push(message)
      }
      page.on('console',message=>{ if(message.type()==='error') checkHydration(message.text()) })
      page.on('pageerror',error=>checkHydration(error.message))
      await page.goto('http://127.0.0.1:3288/')
      await page.locator('.account-trigger').getByText('My Account').waitFor({timeout:30000})
      await page.locator('.account-trigger').click()
      const panel=page.locator('#rojfresh-account-panel')
      await panel.waitFor()
      const workspace=panel.getByRole('link',{name:'Switch Workspace'})
      if(await workspace.count() !== (roles.length>1?1:0)) throw Error('Unexpected workspace link for '+roles)
      for(const name of ['My Profile','My Orders','Saved Addresses','Account Settings']) await panel.getByRole('link',{name}).waitFor()
      await page.keyboard.press('Escape')
      await panel.waitFor({state:'hidden'})
      if(hydrationErrors.length) throw Error(hydrationErrors.join('\n'))
      console.log('Mock account menu verified',roles.join(','))
      await context.close()
    }
  } finally { await browser.close(); server.kill() }
})().catch(e=>{console.error(e);server.kill();process.exitCode=1})

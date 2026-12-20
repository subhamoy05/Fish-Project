import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {runInNewContext} from 'node:vm'
import {createClient} from '@supabase/supabase-js'
import {openInvitation} from '../src/lib/accept-invite.ts'

const url=hash=>new URL('https://store.example.invalid/auth/accept-invite#'+hash)
const user={id:'invited',email:'rider@example.invalid'}
const encode=obj=>Buffer.from(JSON.stringify(obj)).toString('base64url')
const access_token=[encode({alg:'HS256',typ:'JWT'}),encode({sub:user.id,exp:Math.floor(Date.now()/1000)+3600}),'dGVzdA'].join('.')
const session={user,access_token,refresh_token:'test',expires_in:3600,token_type:'bearer'}
const link='type=invite&token_hash=fixture'
const legacy='type=invite&access_token='+access_token+'&refresh_token=test'
test('homepage and previous reset target forward invite fragments before storefront auth',()=>{
 const source=readFileSync('src/instrumentation-client.ts','utf8')
 for(const pathname of ['/','/reset-password']){
 const actions=[]
 runInNewContext(source,{URLSearchParams,location:{pathname,hash:'#'+legacy,search:'',replace:p=>actions.push(p)},history:{replaceState:(_,__,p)=>actions.push(p)}})
 assert.deepEqual(actions,[pathname,'/auth/accept-invite#'+legacy])
 }
})
for(const [role,destination] of Object.entries({delivery_partner:'/delivery/dashboard',admin:'/admin/dashboard',super_admin:'/super-admin/dashboard',customer:'/'})){
 test('verified setup, password and persisted session for '+role,async()=>{
 const storage=new Map()
 let updates=0
 const client=persistSession=>createClient('https://example.invalid','test',{
 auth:{persistSession,storageKey:'test',storage:persistSession?{getItem:k=>storage.get(k)??null,setItem:(k,v)=>storage.set(k,v),removeItem:k=>storage.delete(k)}:undefined,autoRefreshToken:false,detectSessionInUrl:false},
 global:{fetch:async(input,options)=>{
 const path=new URL(input).pathname
 if(path.endsWith('/verify')){
 assert.equal(JSON.parse(options.body).type,'invite')
 return Response.json(session)
 }
 assert.ok(path.endsWith('/user'))
 if(options.method==='PUT'){
 updates++
 assert.equal(JSON.parse(options.body).password,'Example-test-123')
 }
 return Response.json(user)
 }}
 }).auth
 const browser=client(true)
 const setup=await openInvitation(client(false),browser,url(role==='admin'?legacy:link),async token=>{
 assert.equal(token,access_token)
 return {...user,role,destination}
 })
 assert.equal((await browser.getSession()).data.session,null)
 await assert.rejects(setup.activate('Example-test-123','mismatch'),/match/)
 assert.equal(updates,0)
 assert.equal(await setup.activate('Example-test-123','Example-test-123'),destination)
 assert.equal(updates,1)
 assert.equal((await client(true).getSession()).data.session.user.id,user.id)
 })
}
test('expired, missing, wrong user, removed role and network failures fail closed',async()=>{
 const auth={verifyOtp:async()=>({data:{session}}),getUser:async()=>({data:{user}})}
 const browser={getSession:async()=>({data:{session:null}})}
 await assert.rejects(openInvitation(auth,browser,url('error_code=otp_expired')),/expired/)
 await assert.rejects(openInvitation(auth,browser,url('type=invite')),/session/)
 await assert.rejects(openInvitation(auth,browser,url('type=recovery')),/Invalid/)
 await assert.rejects(openInvitation(auth,browser,url(link),async()=>{throw Error('Role missing')}),/Role missing/)
 await assert.rejects(openInvitation(auth,browser,url(link),async()=>{throw TypeError('Network')}),/Network/)
 const setup=await openInvitation(auth,browser,url(link),async()=>user)
 browser.getSession=async()=>({data:{session:{user:{id:'other'}}}})
 await assert.rejects(setup.activate('password','password'),/Another account/)
})

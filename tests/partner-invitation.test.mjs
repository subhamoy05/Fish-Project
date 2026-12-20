import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {runInNewContext} from 'node:vm'
import ts from 'typescript'

const source=readFileSync('src/app/api/admin/delivery-partners/route.ts','utf8')
const {outputText}=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}})
async function invite(env, error=null, failure=false){
 const calls=[]
 const db={auth:{admin:{inviteUserByEmail:async(email,options)=>{
 calls.push(options.redirectTo)
 return {data:{user:{id:'rider',email}},error}
 }}},from:()=>({upsert:async()=>({error:failure}),insert(){return this},select(){return this},single:async()=>({data:{id:'partner'}})})}
 const exports={}
 runInNewContext(outputText,{exports,URL,process:{env},require:name=>name==='next/server'?{NextResponse:Response}:{requireStaffRole:async()=>({ok:true,user:{id:'admin'},admin:db}),writeAuditLog:async()=>{}}})
 const result=await exports.POST(new Request('http://localhost:3000/api/admin/delivery-partners',{method:'POST',body:JSON.stringify({action:'create_partner',name:'Test',phone:'9000000000',email:'test@example.invalid'})}))
 return {calls,status:result.status,...await result.json()}
}
test('local invite uses loopback only during development',async()=>{
 const local=await invite({NODE_ENV:'development'})
 assert.deepEqual(local.calls,['http://localhost:3000/auth/accept-invite'])
 assert.match(local.message,/accepted/)
 const prod=await invite({NODE_ENV:'production'})
 assert.equal(prod.calls.length,0)
 assert.match(prod.error,/APP_ORIGIN/)
})
test('invite distinguishes mail errors from incomplete account setup',async()=>{
 const env={APP_ORIGIN:'https://store.example.invalid/'}
 const limited=await invite(env,{status:429,message:'limited'})
 assert.equal(limited.status,429)
 assert.deepEqual(limited.calls,['https://store.example.invalid/auth/accept-invite'])
 assert.match(limited.error,/rate limit/)
 assert.match((await invite(env,null,true)).error,/setup is incomplete/)
})

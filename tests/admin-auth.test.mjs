import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'
import ts from 'typescript'
import * as workspaces from '../src/lib/workspaces.ts'

// Exercise the real request guard with isolated Supabase and cookie adapters.
function guard(roles, lookupFailed = false) {
  const source = readFileSync(new URL('../src/lib/supabase-server.ts', import.meta.url), 'utf8')
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  })
  const client = {
    auth: { getUser: async token => ({
      data: { user: token === 'invalid' ? null : { id: 'verified', user_metadata: { role: 'super_admin' } } },
    }) },
    from(table) {
      if(table==='profiles'||table==='delivery_partners') return {select(){return this},eq(){return this},single(){return {data:{status:'active'}}},maybeSingle(){return {data:table==='profiles'?{status:'active'}:{id:'partner',is_active:true}}}}
      assert.equal(table, 'user_roles')
      return { select: () => ({ eq(column, value) {
        assert.equal(column, 'user_id')
        assert.equal(value, 'verified')
        return { data: roles.map(role => ({ role })), error: lookupFailed ? { message: 'Unavailable' } : null }
      } }) }
    },
  }
  const modules = {
    './workspaces': workspaces,
    'server-only': {},
    '@supabase/supabase-js': { createClient: () => client },
    '@supabase/ssr': { createServerClient: () => client },
    'next/headers': { cookies: async () => ({ getAll: () => [] }) },
    'next/server': { NextResponse: Response },
  }
  const exports = {}
  runInNewContext(outputText, { exports, require: name => modules[name], process: { env: {
    NEXT_PUBLIC_SUPABASE_URL: 'https://example.invalid',
    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: 'public-test',
    SUPABASE_SERVICE_ROLE_KEY: 'server-test',
  } } })
  return exports
}

const request = new Request('https://example.invalid/api/admin/bootstrap')
test('only assigned admin roles grant access, regardless of user metadata', async () => {
  for (const role of ['customer', 'delivery_staff', 'owner', 'operations_manager', 'admin', 'super_admin']) {
    const api = guard(['customer', role])
    assert.equal((await api.requireStaffRole(request)).ok, ['admin', 'super_admin'].includes(role))
    assert.equal((await api.requireStaffRole(request, api.SUPER_ADMIN_ROLES)).ok, role === 'super_admin')
  }
})

test('invalid bearer cannot inherit a valid cookie and lookup errors fail closed', async () => {
  const invalid = new Request(request, { headers: { Authorization: 'Bearer invalid' } })
  assert.equal((await guard(['admin']).requireStaffRole(invalid)).response.status, 401)
  assert.equal((await guard(['admin'], true).requireStaffRole(request)).ok, false)
})

test('shared role landing selects workspaces and validates destinations',()=>{
 const {landing}=guard([])
 assert.equal(landing(['customer'],'/checkout'),'/checkout')
 assert.equal(landing(['customer'],'//example.com'),'/')
 assert.equal(landing(['customer'],'/admin/staff'),'/')
 assert.equal(landing(['customer'],'/delivery/dashboard'),'/delivery/status')
 assert.equal(landing(['customer','delivery_staff'],'/delivery/dashboard','accepted'),'/delivery/dashboard')
 assert.equal(landing(['delivery_staff','customer']),'/workspaces')
 assert.equal(landing(['admin','delivery_staff']),'/workspaces')
 assert.equal(landing(['admin'],'/admin/staff'),'/admin/dashboard')
 assert.equal(landing(['super_admin','admin']),'/workspaces')
 assert.equal(landing(['super_admin'],'/admin/audit'),'/admin/audit')
 assert.equal(landing(['customer'], '/delivery/dashboard', 'suspended'), '/delivery/status')
})

import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'
import ts from 'typescript'
import { NextResponse } from 'next/server.js'
import * as business from '../../src/business.ts'
import * as locality from '../../src/lib/approved-locality.ts'
import * as maps from '../../src/lib/map-config.ts'
import * as address from '../../src/lib/address-resolution.ts'
import * as catalog from '../../src/lib/catalog-import.ts'

// Isolate the authenticated route boundary. Read saved addresses from PostgreSQL.
// Any RPC or direct write here is a failure, even if the handler catches it.
export function validationRoutes(client, customer) {
  const writes = []
  const admin = {
    rpc(name) {
      writes.push(name)
      throw Error('unexpected RPC')
    },
    from(table) {
      if (table !== 'customer_addresses') throw Error('unexpected table')
      const filters = {}
      return {
        select() {
          return this
        },
        eq(k, v) {
          filters[k] = v
          return this
        },
        is(k, v) {
          filters[k] = v
          return this
        },
        async maybeSingle() {
          const { rows } = await client.query(
            'select * from customer_addresses where id=$1 and customer_id=$2 and deleted_at is null',
            [filters.id, filters.customer_id],
          )
          return { data: rows[0] }
        },
        update() {
          writes.push('update')
          throw Error('unexpected update')
        },
      }
    },
  }
  const authenticate = async () => ({ ok: true, admin, user: { id: customer } })
  const auth = { requireStaffRole: authenticate, requireAuthUser: authenticate }
  const modules = {
    'next/server': { NextResponse },
    '@/business': business,
    '@/lib/approved-locality': locality,
    '@/lib/address-resolution': address,
    '@/lib/catalog-import': catalog,
    '../../../../lib/map-config': maps,
    '../../../../lib/supabase-server': auth,
    '../../../../../lib/supabase-server': auth,
  }
  function load(path) {
    const source = readFileSync('src/app/api/' + path + '/route.ts', 'utf8')
    const { outputText } = ts.transpileModule(source, {
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
    })
    const exports = {}
    runInNewContext(outputText, { exports, require: (name) => modules[name], TextDecoder, Buffer })
    return exports
  }
  const bulk = load('admin/products/bulk'),
    addresses = load('customer/addresses')
  const send = (fn, payload) => fn(new Request('http://localhost/', { method: fn.name, body: JSON.stringify(payload) }))
  return {
    writes,
    bulk: (body) => send(bulk.POST, body),
    create: (body) => send(addresses.POST, body),
    update: (body) => send(addresses.PATCH, body),
  }
}

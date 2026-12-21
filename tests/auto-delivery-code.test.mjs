import test from 'node:test'
import assert from 'node:assert/strict'
import crypto from 'node:crypto'
import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'
import ts from 'typescript'

test('automatic delivery code requires ownership and a valid photo, survives refresh and expires', async () => {
  const source = readFileSync(
    'src/app/api/delivery/partner/orders/route.ts',
    'utf8',
  )
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
    },
  })
  const exports = {}
  const stop = {
    id: 'attempt',
    revision: 'photo',
    stage: 'arrived',
    delivery_proofs: [],
    sends: 0,
    tries: 0,
  }
  const db = {
    from(table) {
      const filters = {}
      return {
        select() {
          return this
        },
        is() {
          return this
        },
        eq(k, v) {
          filters[k] = v
          return this
        },
        async maybeSingle() {
          return {
            data:
              table === 'orders'
                ? filters.customer_id === 'owner'
                  ? { id: 'order', status: 'out_for_delivery' }
                  : null
                : stop,
          }
        },
      }
    },
    async rpc(name, { args, op }) {
      assert.equal(name, 'stop_action')
      if (op === 'verify')
        return { data: { ok: stop.verifier === args.digest } }
      stop.sends++
      stop.issued = new Date().toISOString()
      stop.verifier = args.digest
      return { data: { ok: true } }
    },
  }
  let actor = 'other'
  const auth = async () => ({
    ok: true,
    user: { id: actor },
    roles: [actor === 'rider' ? 'delivery_staff' : 'customer'],
    admin: db,
  })
  const env = { DELIVERY_CODE_SECRET: 'test-only' }
  runInNewContext(outputText, {
    exports,
    Response,
    process: { env },
    require: (name) =>
      name === 'node:crypto' ? crypto : { requireAuthUser: auth },
  })
  async function call(extra = {}) {
    const res = await exports.POST(
      new Request('http://localhost/api/delivery/partner/orders', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ op: 'code', reference: 'test', ...extra }),
      }),
    )
    return res.json()
  }
  assert.ok((await call()).error)
  actor = 'owner'
  assert.equal((await call()).state, 'waiting')
  assert.equal(stop.sends, 0)
  stop.delivery_proofs.push({ state: 'valid', condition: 'Looks OK' })
  const { code } = await call()
  assert.match(code, /^\d{6}$/)
  assert.equal((await call()).code, code)
  assert.equal(stop.sends, 1)
  actor = 'rider'
  assert.ok((await call()).error)
  assert.equal((await call({ op: 'verify', code })).ok, true)
  actor = 'owner'
  stop.verified = stop.revision
  assert.equal((await call()).state, 'verified')
  stop.issued = new Date(Date.now() - 601000).toISOString()
  assert.equal((await call()).state, 'expired')
  assert.equal(stop.sends, 1)
  assert.ok((await call({ retry: true })).code)
  assert.equal(stop.sends, 2)

  // Reproduce a deployment without the optional delivery key.
  delete env.DELIVERY_CODE_SECRET
  assert.match((await call()).error, /unavailable/)
  env.SUPABASE_SERVICE_ROLE_KEY = 'sb_publishable_' + 'a'.repeat(40)
  assert.match((await call()).error, /unavailable/)
  env.SUPABASE_SERVICE_ROLE_KEY = crypto.randomBytes(32).toString('hex')
  Object.assign(stop, {issued:null, verified:null, verifier:null, sends:0})
  const fallback = await call()
  assert.match(fallback.code, /^\d{6}$/)
  assert.equal((await call()).code, fallback.code)
  assert.equal(stop.sends, 1)
  actor = 'rider'
  assert.equal((await call({ op:'verify', code:fallback.code })).ok, true)
  actor='owner'
  Object.assign(stop,{verified:null,verifier:null,revision:'new-photo'})
  assert.equal((await call()).state,'waiting')
  stop.issued=new Date(Date.now()-61000).toISOString()
  assert.match((await call()).code,/^\d{6}$/)
})

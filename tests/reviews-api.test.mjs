import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { randomUUID } from 'node:crypto'
import { runInNewContext } from 'node:vm'
import ts from 'typescript'
import sharp from 'sharp'
import { createClient } from '@supabase/supabase-js'
import { compressReviewImage } from '../src/lib/review-images.ts'
import { reviewTags } from '../src/lib/review-tags.ts'
import { mapOrderRow } from '../src/lib/order-details.ts'

function route(fetch, signedIn = true) {
  const admin = createClient('https://example.invalid', 'test', { global: { fetch } })
  const auth = { ok: true, admin, user: { id: randomUUID() }, roles: ['customer'] }
  const modules = {
    '@/lib/supabase-server': {
      createSupabaseAdmin: () => admin,
      requireAuthUser: () => (signedIn ? auth : { ok: false, response: new Response(null, { status: 401 }) }),
      requireStaffRole: () => ({ ok: false, response: new Response(null, { status: 403 }) }),
    },
    '@/lib/review-images': { compressReviewImage },
    '@/lib/review-tags': { reviewTags },
    '@/lib/order-details': { mapOrderRow },
  }
  const source = readFileSync('src/app/api/reviews/route.ts', 'utf8')
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  })
  const exports = {}
  runInNewContext(outputText, { exports, require: (name) => modules[name], Response, URL, crypto })
  return exports
}

const url = 'https://example.invalid/api/reviews'
test('public projection signs only approved images and masks account details', async () => {
  const product = randomUUID()
  const api = route(async (input, options) => {
    const endpoint = new URL(input)
    if (endpoint.pathname.endsWith('/product_ratings')) return Response.json([])
    if (endpoint.pathname.endsWith('/reviews')) {
      assert.equal(endpoint.searchParams.get('published'), 'eq.true')
      assert.equal(endpoint.searchParams.get('product_id'), 'eq.' + product)
      assert.equal(endpoint.searchParams.get('approved'), 'neq.{}')
      assert.doesNotMatch(endpoint.searchParams.get('select'), /customer_id|order_id|photos|reason/)
      return Response.json([{ id: randomUUID(), profiles: { full_name: 'Private' }, approved: ['approved.webp'] }])
    }
    assert.match(endpoint.pathname, /sign\/review-images/)
    assert.deepEqual(JSON.parse(options.body).paths, ['approved.webp'])
    return Response.json([{ path: 'approved.webp', signedURL: '/signed' }])
  }, false)
  const result = await api.GET(new Request(url + '?product=' + product + '&photos=yes'))
  assert.equal(result.status, 200)
  const { reviews } = await result.json()
  assert.equal(reviews[0].name, 'P•••')
  assert.ok(reviews[0].images[0].url)
  assert.equal(reviews[0].profiles, undefined)
  assert.equal((await api.GET(new Request(url + '?scope=mine'))).status, 401)
  assert.equal((await api.GET(new Request(url + '?scope=admin'))).status, 403)
})

test('multipart review API limits photos, verifies ownership and sends compressed webp to private storage', async () => {
  const item = randomUUID()
  let uploads = 0,
    saved = false
  const api = route(async (input, options) => {
    const endpoint = new URL(input)
    if (endpoint.pathname.endsWith('/order_items')) {
      assert.equal(endpoint.searchParams.get('id'), 'eq.' + item)
      assert.equal(endpoint.searchParams.get('orders.status'), 'eq.delivered')
      assert.ok(endpoint.searchParams.get('orders.customer_id'))
      return Response.json([{ id: item }])
    }
    if (endpoint.pathname.includes('/object/review-images/')) {
      assert.equal((await sharp(options.body).metadata()).format, 'webp')
      uploads++
      return Response.json({ Key: 'ok' })
    }
    if (endpoint.pathname.endsWith('/change_review')) {
      const { payload } = JSON.parse(options.body)
      assert.equal(payload.photos.length, 3)
      assert.equal(payload.rating, 1)
      saved = true
    }
    return Response.json([])
  })
  const bytes = await sharp({ create: { width: 50, height: 30, channels: 3, background: 'blue' } })
    .png()
    .toBuffer()
  async function post(count, op = 'create') {
    const body = new FormData()
    body.set('item', item)
    body.set('id', randomUUID())
    body.set('op', op)
    body.set('rating', '1')
    for (let i = 0; i < count; i++) body.append('file', new File([bytes], 'file.png', { type: 'image/png' }))
    const request = new Request(url, { method: 'POST', body, headers: { 'x-review': '1' } })
    request.headers.set('content-length', String((await request.clone().arrayBuffer()).byteLength))
    return api.POST(request)
  }
  assert.equal((await post(0, 'publish')).status, 403)
  assert.equal((await post(4)).status, 400)
  assert.equal(uploads, 0)
  assert.equal((await post(3)).status, 200)
  assert.equal(uploads, 3)
  assert.ok(saved)
})

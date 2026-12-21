import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { randomUUID } from 'node:crypto'
import { PGlite } from '@electric-sql/pglite'
import sharp from 'sharp'
import { compressReviewImage } from '../src/lib/review-images.ts'

test('review image validation, conversion and size limits', async () => {
  const image = await sharp({ create: { width: 1800, height: 200, channels: 3, background: 'blue' } })
    .png()
    .toBuffer()
  const file = (bytes, type = 'image/png') => new File([bytes], 'image.png', { type })
  const result = await compressReviewImage(file(image))
  const metadata = await sharp(result).metadata()
  assert.equal(metadata.width, 1440)
  assert.equal(metadata.format, 'webp')
  await assert.rejects(compressReviewImage(file(image, 'image/jpeg')))
  await assert.rejects(compressReviewImage(file('invalid')))
  await assert.rejects(compressReviewImage(file(Buffer.alloc(5242881))))
})

test('item reviews, permissions, publication and moderation', async (t) => {
  const db = new PGlite()
  t.after(() => db.close())
  const migration = (name) => readFileSync('supabase/migrations/' + name + '.sql', 'utf8')
  const original = migration('202612140003_production_hardening').match(
    /create table if not exists public.reviews [\s\S]*?\);/,
  )[0]
  const [owner, other, admin, order, item, item2, item3, product, product2] = Array.from({ length: 9 }, () =>
    randomUUID(),
  )
  await db.exec(`
 create role anon;create role authenticated;create role service_role bypassrls;
 create schema storage;
 create table storage.objects(bucket_id text);
 create table storage.buckets(id text,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);
 create table profiles(id uuid primary key);
 create table user_roles(user_id uuid,role text);
 create table orders(id uuid primary key,status text,customer_id uuid);
 create table products(id uuid primary key,name jsonb);
 create table order_items(id uuid primary key,order_id uuid,product_id uuid);
 ${original}
 alter table reviews enable row level security;
 create policy "published reviews are public" on reviews using(true);
 create policy "customers manage own reviews" on reviews using(true);
 create policy "admins moderate reviews" on reviews using(true);
 insert into profiles values('${owner}'),('${other}'),('${admin}');
 insert into user_roles values('${owner}','customer'),('${other}','customer'),('${admin}','admin');
 insert into orders values('${order}','confirmed','${owner}');
 insert into products values('${product}','{}'),('${product2}','{}');
 insert into order_items values('${item}','${order}','${product}'),('${item2}','${order}','${product}'),('${item3}','${order}','${product2}');
 grant all on all tables in schema public to service_role;
 `)
  await db.exec(migration('20261221000100_item_reviews'))
  const query = async (sql) => (await db.query(sql)).rows
  const action = (actor, op, p) => db.query('select change_review($1,$2,$3)', [actor, op, JSON.stringify(p)])
  const first = { item, rating: 1, photos: ['a', 'b'] }
  await db.exec('set role authenticated')
  await assert.rejects(query('select * from reviews'), /permission denied/)
  await assert.rejects(action(owner, 'create', first), /permission denied/)
  await db.exec('set role service_role')
  for (const status of ['pending_payment', 'cancelled', 'out_for_delivery']) {
    await db.exec("update orders set status='" + status + "'")
    await assert.rejects(action(owner, 'create', first), /denied/)
  }
  await db.exec("update orders set status='delivered'")
  await assert.rejects(action(other, 'create', first), /denied/)
  await assert.rejects(action(owner, 'create', { item, rating: 6 }), /check constraint/)
  await assert.rejects(action(owner, 'create', { item, rating: 5, cutting: 0 }), /check constraint/)
  await action(owner, 'create', first)
  await assert.rejects(action(owner, 'create', first), /duplicate key/)
  await action(owner, 'create', { item: item2, rating: 5, body: 'test' })
  await action(owner, 'create', { item: item3, rating: 4 })
  assert.equal((await query('select * from reviews')).length, 3)
  const summary = () => query('select * from product_ratings')
  assert.deepEqual(await summary(), [])
  const current = async (id) => (await query("select id,revision from reviews where order_item_id='" + id + "'"))[0]
  const row = await current(item)
  await assert.rejects(action(other, 'edit', { ...row, rating: 4 }), /denied/)
  await assert.rejects(action(other, 'delete', row), /denied/)
  await assert.rejects(action(owner, 'publish', { ...row, reason: 'x' }), /denied/)
  await assert.rejects(action(admin, 'publish', row), /denied/)
  await action(admin, 'publish', { ...row, photos: ['a'], reason: 'checked' })
  await action(admin, 'publish', { ...(await current(item2)), reason: 'checked' })
  assert.equal(Number((await summary())[0].average), 3)
  assert.equal(Number((await summary())[0].written), 1)
  assert.deepEqual((await query('select approved from reviews where rating=1'))[0].approved, ['a'])
  await action(other, 'report', { id: row.id, reason: 'photo' })
  await action(admin, 'resolve', { ...(await current(item)), reason: 'reviewed' })
  await action(admin, 'reply', { ...(await current(item)), reason: 'response' })
  assert.equal((await query('select * from review_reports')).length, 0)
  await assert.rejects(action(owner, 'edit', row), /stale/)
  await action(owner, 'edit', { ...(await current(item)), rating: 3 })
  assert.equal(Number((await summary())[0].average), 5)
  assert.equal((await query('select * from review_cleanup')).length, 2)
  await action(admin, 'reject', { ...(await current(item)), reason: 'policy' })
  assert.equal((await query('select * from review_audit')).length, 5)
  await action(owner, 'delete', await current(item2))
  assert.deepEqual(await summary(), [])
})

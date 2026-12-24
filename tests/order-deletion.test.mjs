import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { PGlite } from '@electric-sql/pglite'
import { validOrderFilters, addBusinessMonths, businessMidnight } from '../src/lib/order-deletion-filters.ts'

// Isolated in-memory PostgreSQL. No Supabase connection or production data.
const fixture = `
create role anon; create role authenticated; create role service_role;
create type public.order_status as enum ('pending_payment','confirmed','procurement_pending','procured','preparing','packed','assigned','out_for_delivery','delivered','delivery_failed','cancelled');
create type public.payment_status as enum ('pending','authorized','paid','failed','expired','partially_refunded','refunded');
create table profiles(id uuid primary key,status text,account_status text,full_name text,mobile_e164 text);
create table service_areas(id uuid primary key,name text,pin text);
create table user_roles(user_id uuid references profiles,role text,primary key(user_id,role));
create table orders(id uuid primary key,reference text,customer_id uuid references profiles,status order_status,
 payment_status payment_status,created_at timestamptz default now(),updated_at timestamptz default now(),
 total_paise int,stock_restored_at timestamptz,delivery_partner_id uuid,service_area_id uuid,delivery_address_snapshot jsonb,delivery_date date);
create table product_variants(id uuid primary key,available_quantity_grams bigint);
create table order_items(id uuid primary key,order_id uuid not null references orders,variant_id uuid,quantity int,gross_grams int);
create table order_status_history(id uuid primary key default gen_random_uuid(),order_id uuid references orders on delete cascade);
create table capacity_reservations(id uuid primary key default gen_random_uuid(),order_id uuid references orders on delete cascade);
create table payments(id uuid primary key default gen_random_uuid(),order_id uuid not null references orders, status text);
create table refunds(id uuid primary key default gen_random_uuid(),order_id uuid not null references orders,payment_id uuid references payments);
create table refund_transactions(id uuid primary key default gen_random_uuid(),order_id uuid not null references orders on delete cascade,order_reference text);
create table delivery_partners(id uuid primary key,user_id uuid);
create table delivery_assignments(id uuid primary key default gen_random_uuid(),order_id uuid references orders,delivery_partner_id uuid);
create table rider_locations(id uuid primary key default gen_random_uuid(),assignment_id uuid references delivery_assignments on delete cascade);
create table stop_attempts(id uuid primary key default gen_random_uuid(),order_id uuid not null references orders,closed timestamptz,hold boolean,verifier text);
create table stop_cash(attempt uuid primary key references stop_attempts,amount int,state text);
create table delivery_proofs(id uuid primary key default gen_random_uuid(),order_id uuid not null references orders,
 attempt uuid references stop_attempts,photo_path text);
create table delivery_locations(order_id uuid primary key references orders on delete cascade);
create table order_cancellations(id uuid primary key default gen_random_uuid(),order_id uuid references orders on delete cascade);
create table wallet_ledger(id uuid primary key default gen_random_uuid(),order_id uuid references orders);
create table support_tickets(id uuid primary key default gen_random_uuid(),order_id uuid references orders);
create table coupon_redemptions(id uuid primary key default gen_random_uuid(),order_id uuid not null references orders);
create table reviews(id uuid primary key default gen_random_uuid(),order_id uuid not null references orders,order_item_id uuid references order_items,
 published boolean default false,status text default 'pending',verified boolean default false);
create table review_reports(id uuid primary key default gen_random_uuid(),review_id uuid references reviews on delete cascade);
create table notifications(id uuid primary key default gen_random_uuid(),payload jsonb,customer_id uuid,
 channel text,template text,status text,sent_at timestamptz);
`
const id = n => '00000000-0000-4000-8000-' + String(n).padStart(12, '0')
const migration = readFileSync('supabase/migrations/20261224170000_super_admin_order_deletion.sql', 'utf8')

test('filters reject malformed dates, IDs and empty values', () => {
  assert.equal(validOrderFilters({ from: '2026-02-30' }), false)
  assert.equal(validOrderFilters({ from: '2026-12-02', to: '2026-12-01' }), false)
  assert.equal(validOrderFilters({ customer: 'not-a-uuid' }), false)
  assert.equal(validOrderFilters({ status: '' }), false)
  assert.equal(validOrderFilters({ from: '2026-12-01', to: '2026-12-31', status: 'cancelled' }), true)
  assert.equal(addBusinessMonths('2026-03-31', -1), '2026-02-28')
  assert.equal(businessMidnight('2026-12-01'), '2026-11-30T18:30:00.000Z')
})

test('order deletion migration enforces roles, snapshots, retention and rollback', async () => {
  const db = new PGlite()
  const q = async (sql, params = []) => (await db.query(sql, params)).rows
  const value = async (sql, params) => Object.values((await q(sql, params))[0])[0]
  try {
    await db.exec(fixture)
    await db.exec(migration)
    await q("insert into profiles(id,status,account_status,full_name) values ($1,'active','active','Super'),($2,'active','active','Owner'),($3,'active','active','Customer')", [id(1),id(2),id(3)])
    await q("insert into user_roles values ($1,'super_admin'),($2,'owner'),($3,'customer')", [id(1),id(2),id(3)])
    await q('insert into product_variants values ($1,10000)', [id(4)])
    for (let i = 10; i < 16; i++) {
      await q("insert into orders(id,reference,customer_id,status,payment_status,total_paise) values ($1,$2,$3,$4,'pending',15000)",
        [id(i), 'ORD-' + i, id(3), ['confirmed','delivered','cancelled','assigned','packed','pending_payment'][i-10]])
      await q('insert into order_items values ($1,$2,$3,2,500)', [id(i+100),id(i),id(4)])
      await q('insert into order_status_history(order_id) values ($1)', [id(i)])
    }
    const preview = (actor, mode, ids = [], filters = {}) =>
      value('select super_admin_preview_order_deletion($1,$2,$3,$4,null)', [actor,mode,ids,filters])
    const start = (job, confirmation = 'DELETE', recent = false) =>
      value('select super_admin_start_order_deletion($1,$2,$3,$4)', [id(1),job,confirmation,recent])
    const run = job => value('select super_admin_run_order_deletion($1)', [job])
    await assert.rejects(preview(id(2),'ids',[id(10)]), /Forbidden/)
    await assert.rejects(preview(id(3),'ids',[id(10)]), /Forbidden/)
    await assert.rejects(preview(id(1),'filter',[],{}), /Invalid selection/)
    await assert.rejects(preview(id(1),'ids',[]), /Invalid selection/)
    const page = await value('select super_admin_order_page($1,$2,$3,$4,$5,$6)',
      [id(1), { search: 'Customer', status: 'confirmed' }, 'created', false, 0, 25])
    assert.equal(page.total, 1)
    assert.deepEqual(page.ids, [id(10)])
    const global = await preview(id(1),'all')
    await assert.rejects(start(global.id, 'DELETE ALL ORDERS', false), /Recent authentication/)
    await assert.rejects(start(global.id, 'DELETE', true), /Recent authentication/)
    const stale = await preview(id(1),'ids',[id(10)])
    await start(stale.id)
    await q("update orders set status='packed' where id=$1", [id(10)])
    assert.equal((await run(stale.id)).status, 'stale')
    assert.equal(await value('select count(*)::int from orders'), 6)
    await q("update orders set status='confirmed' where id=$1", [id(10)])
    await q("insert into payments(order_id,status) values ($1,'pending')", [id(10)])
    await q("insert into refund_transactions(order_id,order_reference) values ($1,'ORD-10')", [id(10)])
    await q("insert into wallet_ledger(order_id) values ($1)", [id(10)])
    await q("insert into coupon_redemptions(order_id) values ($1)", [id(10)])
    await q("insert into support_tickets(order_id) values ($1)", [id(10)])
    await q("insert into reviews(order_id,order_item_id,published,status,verified) values ($1,$2,true,'published',true)", [id(10),id(110)])
    await q("insert into stop_attempts(id,order_id) values ($1,$2),($3,$4)", [id(200),id(10),id(201),id(10)])
    await q("insert into stop_cash values ($1,15000,'collected')", [id(200)])
    await q("insert into delivery_proofs(order_id,attempt,photo_path) values ($1,$2,$3),($1,$4,$5)",
      [id(10),id(200),id(200)+'/'+id(300)+'.jpg',id(201),id(201)+'/'+id(301)+'.jpg'])
    await q("insert into notifications(payload) values ($1)", [{ order_id: id(10) }])
    await q('insert into delivery_partners values ($1,$2)', [id(400),id(401)])
    await q('insert into delivery_assignments(order_id,delivery_partner_id) values ($1,$2)', [id(10),id(400)])
    const p = await preview(id(1),'ids',[id(10),id(11)])
    assert.equal(p.total, 2)
    await start(p.id)
    assert.equal((await run(p.id)).status, 'completed')
    assert.equal(await value('select count(*)::int from orders'), 4)
    assert.equal(await value('select available_quantity_grams::int from product_variants'), 11000)
    assert.equal(await value('select count(*)::int from payments where order_id is null and order_reference=\'ORD-10\''), 1)
    assert.equal(await value('select count(*)::int from refund_transactions where order_id is null'), 1)
    assert.equal(await value('select count(*)::int from stop_cash'), 1)
    assert.equal(await value('select count(*)::int from stop_attempts where order_id is null and hold'), 1)
    assert.equal(await value('select count(*)::int from delivery_proofs'), 1)
    assert.equal(await value('select count(*)::int from order_file_cleanup'), 1)
    assert.equal(await value('select count(*)::int from reviews where order_id is null and order_item_id is null'), 1)
    assert.equal(await value("select count(*)::int from notifications where payload ? 'order_id'"), 0)
    assert.equal(await value("select count(*)::int from notifications where template='order_history_updated'"), 1)
    assert.equal(await value("select count(*)::int from notifications where template='delivery_orders_updated' and customer_id=$1", [id(401)]), 1)
    assert.equal((await run(p.id)).processed, 2)
    const filtered = await preview(id(1),'filter',[],{ status: 'cancelled' })
    await start(filtered.id); await run(filtered.id)
    assert.equal(await value('select count(*)::int from orders'), 3)
    const rollback = await preview(id(1),'ids',[id(13),id(15)])
    await start(rollback.id)
    await q('delete from product_variants where id=$1', [id(4)])
    await assert.rejects(run(rollback.id), /Missing inventory variant/)
    assert.equal(await value('select count(*)::int from orders'), 3)
    assert.equal(await value('select processed from order_deletion_jobs where id=$1', [rollback.id]), 0)
    await q('insert into product_variants values ($1,11000)', [id(4)])
    await db.exec('create table unknown_dependency(id uuid primary key,order_id uuid references orders on delete cascade)')
    await assert.rejects(preview(id(1),'all'), /Unreviewed order dependency/)
    await db.exec('drop table unknown_dependency')
    const all = await preview(id(1),'all')
    await start(all.id,'DELETE ALL ORDERS',true)
    assert.equal((await run(all.id)).status, 'completed')
    assert.equal(await value('select count(*)::int from orders'), 0)
    assert.equal(await value('select count(*)::int from profiles'), 3)
    assert.equal(await value("select count(*)::int from order_deletion_audit where result='completed'"), 3)
    // A large selection is frozen once and processed in bounded batches.
    await db.exec(`insert into orders(id,reference,customer_id,status,payment_status,total_paise)
      select gen_random_uuid(),'BULK-'||n,'${id(3)}','delivered','paid',100 from generate_series(1,1000) n`)
    const bulk = await preview(id(1),'all')
    assert.equal(bulk.total, 1000)
    await start(bulk.id,'DELETE ALL ORDERS',true)
    const batch = await run(bulk.id)
    assert.equal(batch.processed, 50)
    assert.equal(batch.status, 'running')
    assert.equal(await value('select count(*)::int from orders'), 950)
  } finally { await db.close() }
})

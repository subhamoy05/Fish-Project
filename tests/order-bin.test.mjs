import test from 'node:test'
import assert from 'node:assert/strict'
import { PGlite } from '@electric-sql/pglite'
import { readFileSync } from 'node:fs'

test('order bin: roles, rollback, financial holds, restore, purge and audit', async (t) => {
  const db = new PGlite()
  t.after(() => db.close())
  const [admin, superId, rider, buyer, a, b, c] = Array.from({ length: 7 }, () => crypto.randomUUID())
  await db.exec(`create role authenticated;create role anon;create role service_role bypassrls;
 create table profiles(id uuid primary key,status text);
 create table user_roles(user_id uuid,role text);
 create table orders(id uuid primary key,created_at timestamptz default now(),reference text,status text,payment_status text,refund_status text,refund_amount_paise integer,total_paise int default 4200);
 create table payments(order_id uuid references orders,status text);
 create table refunds(order_id uuid references orders,status text);
 create table refund_transactions(order_id uuid references orders on delete cascade,refund_status text);
 create table audit_logs(actor_id uuid,action text,entity text,entity_id uuid,metadata jsonb);
 insert into user_roles values ('${admin}','admin'),('${superId}','super_admin'),('${rider}','delivery_staff'),('${buyer}','customer');
 insert into profiles select user_id,'active' from user_roles;
 insert into orders(id,status,payment_status) values ('${a}','delivered','paid'),('${b}','cancelled','refunded'),('${c}','cancelled','expired');
 grant all on all tables in schema public to service_role;`)
  await db.exec(readFileSync('supabase/migrations/20261220235900_order_bin.sql', 'utf8'))
  const run = (who, ids, action = 'delete', typed = null) =>
    db.query('select manage_order_bin($1,$2,$3,$4)', [who, ids, action, typed])
  const rows = async () => (await db.query('select * from orders order by id')).rows
  const before = await rows()
  await db.exec('set role authenticated')
  await assert.rejects(run(superId, [a]), /permission denied/)
  await assert.rejects(db.exec('delete from orders'), /permission denied/)
  await assert.rejects(db.exec('update orders set deleted_at=now()'), /permission denied/)
  await db.exec('set role service_role')
  for (const actor of [rider, buyer]) await assert.rejects(run(actor, [a]), /Forbidden/)
  await assert.rejects(run(admin, [a, b]), /Forbidden/)
  await run(admin, [a])
  await assert.rejects(run(admin, [a]), /changed/)
  await run(admin, [a], 'restore')
  await assert.rejects(run(superId, [a, crypto.randomUUID()]), /changed/)
  assert.deepEqual(await rows(), before)
  for (const status of ['pending_payment', 'confirmed', 'processing', 'packed', 'out_for_delivery']) {
    await db.query('update orders set status=$1 where id=$2', [status, b])
    await assert.rejects(run(superId, [a, b]), /eligible/)
  }
  await db.exec(
    `update orders set status='cancelled' where id='${b}';insert into payments values ('${a}','pending')`,
  )
  await assert.rejects(run(admin, [a]), /eligible/)
  await db.exec(`update payments set status='paid';insert into refunds values ('${b}','requested')`)
  await assert.rejects(run(superId, [a, b]), /eligible/)
  await db.exec("update refunds set status='succeeded'")
  await run(superId, [a, b])
  assert.ok((await rows()).filter((o) => o.deleted_by === superId).length === 2)
  await run(admin, [a, b], 'restore')
  assert.deepEqual(await rows(), before)
  await run(admin, [c])
  await assert.rejects(run(admin, [c], 'purge', 'DELETE'), /Forbidden/)
  await assert.rejects(run(superId, [c], 'purge'), /Confirmation/)
  await assert.rejects(run(superId, [c], 'purge', 'DELETE'), /Retention/)
  await db.exec(
    `update orders set purge_after=now() where id='${c}';insert into refund_transactions values ('${c}','completed')`,
  )
  await assert.rejects(run(superId, [c], 'purge', 'DELETE'), /Dependent/)
  assert.equal((await db.query('select * from refund_transactions')).rows.length, 1)
  await db.exec('truncate refund_transactions')
  await run(superId, [c], 'purge', 'DELETE')
  assert.equal((await rows()).length, 2)
  assert.equal((await db.query('select * from audit_logs')).rows.length, 8)
})

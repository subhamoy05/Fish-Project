import test from 'node:test'
import assert from 'node:assert/strict'
import { PGlite } from '@electric-sql/pglite'
import { readFileSync } from 'node:fs'
import {
  openCamera,
  stopCamera,
} from '../src/components/delivery/camera-stream.ts'

test('rear video only, shuts down stream', async () => {
  let stopped = false
  Object.defineProperty(navigator, 'mediaDevices', {
    value: {
      getUserMedia: async (opt) => {
        assert.equal(opt.audio, false)
        assert.equal(opt.video.facingMode.ideal, 'environment')
        return {
          getTracks: () => [
            {
              stop() {
                stopped = true
              },
            },
          ],
        }
      },
    },
  })
  const el = { srcObject: await openCamera() }
  stopCamera(el)
  assert.ok(stopped)
  assert.equal(el.srcObject, null)
})

test('private proof and single use COD handover', async (t) => {
  const db = new PGlite()
  t.after(() => db.close())
  const [admin, rider, owner, partner, order] = Array.from({ length: 5 }, () =>
    crypto.randomUUID(),
  )
  const sql = (s) => db.exec(s)
  await sql(`create role anon;create role authenticated;create role service_role bypassrls;
 create schema auth;create function auth.uid() returns uuid language sql as 'select null::uuid';
 create type app_role as enum('super_admin','admin','delivery_staff','customer');
 create table auth.users(id uuid,banned_until timestamptz,email_confirmed_at timestamptz);
 create schema storage;create table storage.buckets(id text primary key,name text,public boolean);
 create table storage.objects(bucket_id text);alter table storage.objects enable row level security;
 create table profiles(id uuid primary key,status text default 'active');
 create table user_roles(user_id uuid,role app_role,unique(user_id,role));
 create table delivery_partners(id uuid primary key,user_id uuid,is_active boolean,assigned_zone_ids text[]);
 create type order_status as enum('packed','assigned','out_for_delivery','delivered','delivery_failed','cancelled');
 create table orders(id uuid primary key,reference text,delivery_date date,customer_id uuid,status order_status,delivery_partner_id uuid,delivery_status text,service_area_id uuid,payment_status text,total_paise int,delivery_address_snapshot jsonb,updated_at timestamptz);
 create table delivery_proofs(order_id uuid unique,captured_by uuid,photo_path text);
 create table delivery_assignments(order_id uuid unique,rider_id uuid,delivery_partner_id uuid,assigned_by uuid,assigned_at timestamptz,status text,started_at timestamptz,completed_at timestamptz,delivered_at timestamptz,failure_reason text,delivery_notes text);
 create table audit_logs(actor_id uuid,action text,entity text,entity_id uuid,metadata jsonb);
 create table order_status_history(order_id uuid,from_status order_status,to_status order_status,actor_id uuid,note text);
 create table payments(order_id uuid,provider text,status text);
 create function dispatch_delivery(uuid,uuid,uuid,text,text) returns void language sql as 'select';
 insert into profiles(id) values('${admin}'),('${rider}'),('${owner}');
 insert into auth.users select id,null,now() from profiles;
 insert into user_roles values('${admin}','admin'),('${rider}','delivery_staff');
 insert into delivery_partners values('${partner}','${rider}',true,'{}');
 insert into orders(id,reference,customer_id,status,payment_status,total_paise,delivery_address_snapshot) values('${order}','TM-A','${owner}','packed','pending',32000,'{"paymentMethod":"cod"}');`)
  await sql(
    readFileSync('supabase/migrations/20261220225612_handover.sql', 'utf8'),
  )
  await sql("insert into user_roles values('" + admin + "','super_admin')")
  await assert.rejects(
    db.query("select change_staff($1,$1,null,true,'test')", [admin]),
    /Last active/,
  )
  await sql(
    "grant usage on schema storage to authenticated;grant all on storage.objects to authenticated;create policy broad on storage.objects for all using(true) with check(true);insert into storage.objects values('delivery-proofs')",
  )
  await sql('set role authenticated')
  assert.equal((await db.query('select * from storage.objects')).rows.length, 0)
  await assert.rejects(
    sql("insert into storage.objects values('delivery-proofs')"),
  )
  await assert.rejects(sql('select * from stop_attempts'))
  await assert.rejects(sql("select stop_action(null,'finish','{}')"))
  await sql('reset role; grant all on all tables in schema public to service_role; set role service_role')
  let args = { partner, order }
  const call = async (op, user = rider, extra = {}) =>
    (
      await db.query('select stop_action($1,$2,$3) result', [
        user,
        op,
        JSON.stringify({ ...args, ...extra }),
      ])
    ).rows[0].result
  await assert.rejects(call('assign', owner))
  await assert.rejects(sql("update orders set status='delivered'"))
  await call('assign', admin)
  await assert.rejects(call('assign', admin))
  args = (await db.query('select id attempt,revision from stop_attempts'))
    .rows[0]
  await assert.rejects(call('pickup'))
  await assert.rejects(call('accept', owner))
  for (const op of ['accept', 'pickup', 'start', 'arrive']) await call(op)
  await assert.rejects(call('finish'))
  await sql('update delivery_partners set is_active=false')
  await assert.rejects(call('retake'))
  await sql('update delivery_partners set is_active=true')
  const photo = { path: 'x.jpg', kind: 'Fish visible', condition: 'Looks OK' }
  const ticket = await call('retake')
  await assert.rejects(call('save', rider, photo))
  Object.assign(args, ticket)
  await call('save', rider, photo)
  await assert.rejects(call('code', rider, { reference: 'TM-A', digest: 'ok' }))
  await call('code', owner, { reference: 'TM-A', digest: 'ok' })
  assert.ok((await call('verify', rider, { digest: 'incorrect' })).error)
  await call('verify', rider, { digest: 'ok' })
  await assert.rejects(call('finish'))
  await assert.rejects(call('cash', rider, { amount: 1 }))
  await call('cash', rider, { amount: 32000 })
  await call('finish')
  await call('finish')
  await call('submit')
  await assert.rejects(call('submit'))
  await assert.rejects(call('confirm', rider))
  await call('confirm', admin)
  assert.equal(
    (await db.query("select amount from stop_cash where state='confirmed'"))
      .rows[0].amount,
    32000,
  )
  assert.equal(
    (
      await db.query(
        "select * from order_status_history where to_status='delivered'",
      )
    ).rows.length,
    1,
  )

  const prepaid = crypto.randomUUID()
  await sql(
    "insert into orders(id,reference,customer_id,status,payment_status,total_paise) values('" +
      prepaid +
      "','TM-B','" +
      owner +
      "','packed','authorized',48000)",
  )
  args = { order: prepaid, partner }
  await assert.rejects(call('assign', admin))
  await sql("update orders set payment_status='paid' where reference='TM-B'")
  await call('assign', admin)
  const arrive = async () => {
    args = (
      await db.query(
        'select id attempt,revision from stop_attempts where closed is null',
      )
    ).rows[0]
    for (const op of ['accept', 'pickup', 'start', 'arrive']) await call(op)
    Object.assign(args, await call('retake'))
  }
  await arrive()
  await call('save', rider, {
    ...photo,
    path: 'damage.jpg',
    condition: 'Leaking / damaged',
  })
  await assert.rejects(call('finish'))
  const prior = args
  await call('assign', admin, {
    order: prepaid,
    partner,
    note: 'Returned, replacement packed',
  })
  await arrive()
  await assert.rejects(
    call('save', rider, { ...prior, ...photo, path: 'stale.jpg' }),
  )
  await call('save', rider, { ...photo, path: 'new.jpg' })
  await call('code', owner, { reference: 'TM-B', digest: 'new' })
  await call('verify', rider, { digest: 'new' })
  Object.assign(args, await call('retake'))
  await assert.rejects(call('finish'))
  await call('save', rider, { ...photo, path: 'retake.jpg' })
  await assert.rejects(call('finish'))
  await sql(
    "update stop_attempts set issued=now()-interval '11 minutes' where closed is null",
  )
  await call('code', owner, { reference: 'TM-B', digest: 'again' })
  await call('verify', rider, { digest: 'again' })
  await sql('begin')
  await sql("update orders set status='cancelled' where reference='TM-B'")
  await assert.rejects(call('finish'))
  await sql('rollback')
  await call('finish')
  assert.equal(
    (await db.query('select count(*)::int n from stop_cash')).rows[0].n,
    1,
  )
})

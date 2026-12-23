import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { randomUUID } from 'node:crypto'
import { PGlite } from '@electric-sql/pglite'

const sql = (name) => readFileSync('supabase/migrations/' + name + '.sql', 'utf8')
test('COD only, rollback, replay, 5kg contention, cancellation and limits', async (t) => {
  const db = new PGlite()
  t.after(() => db.close())
  const exec = async (s) => {
    try {
      await db.exec(s)
    } catch (e) {
      throw new Error(e.message + ' at ' + s.slice(+e.position - 30, +e.position + 40))
    }
  }
  await exec(
    `create role service_role;create role anon;create role authenticated;create schema auth;create table auth.users(id uuid primary key);`,
  )
  await exec(
    sql('202612110001_initial_schema')
      .split('create type public.app_role')
      .map((s, i) => (i ? 'create type public.app_role' + s.split('alter table public.profiles')[0] : ''))
      .join(''),
  )
  await exec(
    sql('202612140003_production_hardening')
      .split('create table if not exists public.coupons')[1]
      .split('alter table public.coupons')
      .map((s, i) => (i ? '' : 'create table if not exists public.coupons' + s))
      .join(''),
  )
  await exec(sql('202612190001_order_cancellation_system').split('-- Add configurable')[0])
  await exec(sql('202612190002_cancellation_refund_complete').split('-- 5.')[0])
  await exec(`create table daily_prices(id int);create table daily_inventory(id int);
 alter table profiles add status text default 'active';
 alter table customer_addresses add gps_accuracy float,add confirmed_locality_key text,add location_confirmed_at timestamptz,
 add house_no text,add building text,add street text,add landmark text,add instructions text,add city text,add state text;
 alter table orders add delivery_address_snapshot jsonb,add delivery_latitude float,add delivery_longitude float,add delivery_pincode text;`)
  await exec(sql('20261221000200_checkout'))
  await exec(sql('20261223170822_verified_zone_postal_pins'))
  await exec(sql('20261223000200_legal_cancellation_refunds'))
  const [a, b, p, v, z, c] = Array.from({ length: 6 }, () => randomUUID())
  await exec(`insert into auth.users values('${a}'),('${b}');
 insert into products(id,sku,slug,name,active) values('${p}','test','test','{}',true);
 insert into product_variants(id,product_id,grams,active,available_quantity_grams,selling_price_paise) values('${v}','${p}',1000,true,5000,100);
 insert into service_areas(id,name,pin) values('${z}','isolated','123456');
 insert into coupons(id,code,active,max_redemptions,discount_paise) values('${c}','TEST',true,1,10)`)
  await exec(`update service_areas set boundary='{"supportedPins":["123456","654321"]}' where id='${z}'`)
  const one = async (s, args = []) => (await db.query(s, args)).rows[0]
  assert.equal(
    (
      await one(
        "select has_function_privilege('authenticated',(select oid from pg_proc where proname='checkout_cod'),'execute') allowed",
      )
    ).allowed,
    false,
  )
  assert.equal(
    (
      await one(
        "select has_function_privilege('anon',(select oid from pg_proc where proname='cancel_checkout'),'execute') allowed",
      )
    ).allowed,
    false,
  )
  const revision = (await one('select checkout_revision() r')).r
  const order = (customer, key, qty = 4, extra = {}, coupon = null, limit = 50) =>
    one('select checkout_cod($1,$2,$3,$4,$5,$6,$7,100,$8,$9,0,null) result', [
      customer,
      revision,
      {
        customer_id: customer,
        reference: key,
        idempotency_key: key,
        service_area_id: z,
        delivery_date: '2099-01-02',
        delivery_window: '[2099-01-02 07:00,2099-01-02 11:00]',
        delivery_latitude: 22,
        delivery_longitude: 88,
        delivery_pincode: '123456',
        delivery_address_snapshot: { paymentMethod: 'cod' },
        status: 'confirmed',
        payment_status: 'pending',
        subtotal_paise: 100 * qty,
        discount_paise: coupon ? 10 : 0,
        delivery_fee_paise: 200,
        total_paise: 100 * qty + 200 - (coupon ? 10 : 0),
        ...extra,
      },
      [
        {
          product_id: p,
          variant_id: v,
          gross_grams: 1000,
          quantity: qty,
          preparation: {},
          unit_price_paise: 100,
        },
      ],
      { address_line: 'test', locality: 'test' },
      coupon,
      limit,
      'Test',
      customer === a ? '+910000000001' : '+910000000002',
    ])
  const stock = async () => (await one('select available_quantity_grams n from product_variants')).n
  await assert.rejects(order(a, 'bad-pin', 1, { delivery_pincode: 'bad' }), /Invalid postal PIN/)
  await assert.rejects(order(a, 'alternate-pin', 0, { delivery_pincode: '654321' }), /Invalid line/)
  for (const payment_status of ['authorized', 'paid'])
    await assert.rejects(order(a, 'invalid', 4, { payment_status }), /Invalid checkout/)
  await exec('alter table payments add constraint inject_failure check(false)')
  await assert.rejects(order(a, 'rollback'), /inject_failure/)
  await exec('alter table payments drop constraint inject_failure')
  assert.equal(await stock(), 5000)
  assert.equal((await one('select count(*)::int n from orders')).n, 0)
  const alternate = (await order(a, 'postal-correction', 1, { delivery_pincode: '654321' })).result.id
  assert.equal((await one('select delivery_pincode from orders where id=$1', [alternate])).delivery_pincode, '654321')
  await one("select cancel_checkout('confirmed','pending',$1,$2,'test')", [alternate, a])
  const outcomes = await Promise.allSettled([order(a, 'A'), order(b, 'B')])
  if (outcomes[0].status === 'rejected') throw outcomes[0].reason
  assert.match(outcomes[1].reason.message, /Insufficient inventory/)
  assert.equal(await stock(), 1000)
  const id = outcomes[0].value.result.id
  assert.deepEqual((await order(a, 'A')).result, { id, replayed: true })
  assert.equal((await one('select status from payments')).status, 'pending')
  await assert.rejects(order(b, 'capacity', 1, {}, null, 1), /Slot full/)
  const cancel = () => one("select cancel_checkout('confirmed','pending',$1,$2,'test') result", [id, a])
  await assert.rejects(one("select cancel_checkout('confirmed','pending',$1,$2,'test')", [id, b]), /ineligible/)
  await exec("update orders set delivery_date=(now() at time zone 'Asia/Kolkata')::date")
  await assert.rejects(cancel(), /window closed/)
  await exec("update orders set delivery_date='2099-01-02'")
  assert.equal((await cancel()).result.ok, true)
  await assert.rejects(cancel(), /ineligible|Order changed/)
  assert.equal(await stock(), 5000)
  const paidOrder = (await order(a, 'coupon1', 1, {}, c)).result.id
  await assert.rejects(order(b, 'coupon2', 1, {}, c), /no rows/)
  assert.equal(await stock(), 4000)
  const lateOrder = (await order(b, 'late', 1)).result.id
  await exec('update products set active=false')
  await assert.rejects(order(b, 'stale', 1), /Quote changed/)
  await exec(`insert into user_roles(user_id,role) values('${a}','admin');
    update orders set payment_status='paid' where id='${paidOrder}';
    update orders set delivery_date=(now() at time zone 'Asia/Kolkata')::date where id='${lateOrder}';
    update payments set status='paid',provider='manual' where order_id='${paidOrder}'`)
  await assert.rejects(one("select cancel_checkout('confirmed','pending',$1,$2,'test')", [lateOrder,b]), /window closed/)
  assert.equal((await one("select cancel_checkout('confirmed','pending',$1,$2,'Approved late',null,'none',0,'admin') result",
    [lateOrder,a])).result.ok, true)
  const refund = (action, amount, key, method = null, reference = null, confirmation = null) =>
    one("select manage_refund($1,$2,$3,$4,$5,null,null,$6,'Review reason',$7,$8) result",
      [paidOrder,a,action,amount,method,reference,confirmation,key])
  const tx = (await refund('request', 100, 'partial')).result.id
  assert.equal((await refund('request', 100, 'partial')).result.id, tx)
  await assert.rejects(refund('request', 999999, 'excess'), /exceeds/)
  await refund('review', null, tx)
  await refund('approve', null, tx, 'original')
  await refund('process', null, tx)
  await assert.rejects(refund('complete', null, tx), /confirmation/)
  await refund('complete', null, tx, null, 'UTR123', 'manual_transfer')
  await assert.rejects(refund('complete', null, tx, null, 'UTR123', 'manual_transfer'), /transition/)
  await assert.rejects(one("select cancel_checkout('confirmed','paid',$1,$2,'test')", [paidOrder,a]), /Existing refund/)
  const remainder = (await refund('request', 190, 'remainder')).result.id
  await refund('review', null, remainder)
  await refund('approve', null, remainder, 'bank')
  await assert.rejects(refund('process', null, remainder), /Destination required/)
  await one('select save_refund_destination($1,$2,$3,$4,$5,$6)', [paidOrder,a,remainder,'bank','cipher','Bank ••••1234'])
  await refund('process', null, remainder)
  await refund('complete', null, remainder, null, 'UTR124', 'manual_transfer')
  assert.equal((await one('select refund_status from orders where id=$1', [paidOrder])).refund_status, 'completed')
  await exec(readFileSync('supabase/rollback/20261221000200_checkout.sql', 'utf8'))
})

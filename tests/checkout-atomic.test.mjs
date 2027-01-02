import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { randomUUID } from 'node:crypto'
import { PGlite } from '@electric-sql/pglite'

import { seedCheckout, checkoutFor } from './checkout-fixture.mjs'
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
  const fixture = await seedCheckout(exec)
  const { a, b, p, c } = fixture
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
  const order = checkoutFor(one, revision, fixture)
  const stock = async () => {
    const row = await one(
      'select available_quantity_grams n,received_grams-reserved_grams-sold_grams balance from product_variants join daily_inventory on variant_id=product_variants.id',
    )
    assert.equal(row.n, row.balance)
    return row.n
  }
  const report = async () => (await one("select revenue_report(null,null,'day') r")).r
  assert.deepEqual(await report(), { count: 0, net: 0, gross: 0, series: [] })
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
  await assert.rejects(
    one("select cancel_checkout('confirmed','pending',$1,$2,'test')", [lateOrder, b]),
    /window closed/,
  )
  assert.equal(
    (
      await one("select cancel_checkout('confirmed','pending',$1,$2,'Approved late',null,'none',0,'admin') result", [
        lateOrder,
        a,
      ])
    ).result.ok,
    true,
  )
  const refund = (action, amount, key, method = null, reference = null, confirmation = null) =>
    one("select manage_refund($1,$2,$3,$4,$5,null,null,$6,'Review reason',$7,$8) result", [
      paidOrder,
      a,
      action,
      amount,
      method,
      reference,
      confirmation,
      key,
    ])
  const tx = (await refund('request', 100, 'partial')).result.id
  assert.equal((await refund('request', 100, 'partial')).result.id, tx)
  await assert.rejects(refund('request', 999999, 'excess'), /exceeds/)
  await refund('review', null, tx)
  assert.equal((await report()).net, 290)
  await refund('approve', null, tx, 'original')
  await refund('process', null, tx)
  await assert.rejects(refund('complete', null, tx), /confirmation/)
  await refund('complete', null, tx, null, 'UTR123', 'manual_transfer')
  await assert.rejects(refund('complete', null, tx, null, 'UTR123', 'manual_transfer'), /transition/)
  await assert.rejects(
    one("select cancel_checkout('confirmed','paid',$1,$2,'test')", [paidOrder, a]),
    /Existing refund/,
  )
  assert.equal((await report()).net, 190)
  const remainder = (await refund('request', 190, 'remainder')).result.id
  await refund('review', null, remainder)
  await refund('approve', null, remainder, 'bank')
  await assert.rejects(refund('process', null, remainder), /Destination required/)
  await one('select save_refund_destination($1,$2,$3,$4,$5,$6)', [
    paidOrder,
    a,
    remainder,
    'bank',
    'cipher',
    'Bank ••••1234',
  ])
  await refund('process', null, remainder)
  await refund('complete', null, remainder, null, 'UTR124', 'manual_transfer')
  assert.equal((await one('select refund_status from orders where id=$1', [paidOrder])).refund_status, 'completed')
  assert.equal((await report()).net, 0)
  await t.test('bulk prices, import rollback and competing requests', async () => {
    const adjust = (ids, percent) => one('select bulk_catalog($1,$2,$3,null)', [ids, a, percent])
    const price = async () => (await one('select selling_price_paise n from daily_prices where product_id=$1', [p])).n
    await assert.rejects(adjust([p], 10), /Missing/)
    const item = { sku: 'test', slug: 'test', name: { en: 'Fish' }, active: true, sell: 100 }
    const upload = (rows) => one('select import_catalog($1,$2) n', [JSON.stringify(rows), a])
    assert.equal((await upload([item])).n, 1)
    await assert.rejects(
      upload([
        { ...item, sell: 500 },
        { ...item, sku: 'zzz' },
      ]),
      /duplicate/,
    )
    await assert.rejects(adjust([p, randomUUID()], 10), /Unknown/)
    await assert.rejects(adjust([p], null), /Invalid/)
    await assert.rejects(adjust([p], -100), /Invalid/)
    assert.equal(await price(), 100)
    await exec('alter table daily_prices add constraint price_fault check(selling_price_paise<110)')
    await assert.rejects(adjust([p], 10), /price_fault/)
    assert.equal(await price(), 100)
    await exec('alter table daily_prices drop constraint price_fault')
    await Promise.all([adjust([p], 10), adjust([p], 10)])
    assert.equal(await price(), 121)
    await one('select bulk_catalog($1,$2,null,6000)', [[p], a])
    assert.equal(await stock(), 6000)
    const variants = (expected) =>
      one('select save_variants($1,$2)', [
        p,
        JSON.stringify([
          { grams: 500, stock: 1, active: true },
          { grams: 1000, stock: 5000, expected, active: true },
        ]),
      ])
    await assert.rejects(variants(5000), /Stock changed/)
    assert.equal((await one('select count(*)::int n from product_variants')).n, 1)
    await variants(6000)
    assert.equal((await one('select available_quantity_grams n from product_variants where grams=1000')).n, 5000)
    await assert.rejects(one('select delete_catalog_product($1)', [p]), /unavailable/)
    const spare = { ...item, sku: 'spare', slug: 'spare' }
    await upload([spare])
    await one("select delete_catalog_product(id) from products where sku='spare'")
    assert.equal((await one("select count(*)::int n from products where sku='spare'")).n, 0)
    assert.ok((await one('select count(*)::int n from stock_movements')).n > 4)
  })
  await t.test('large import commits products and daily prices together', async () => {
    const result = await one(
      `select import_catalog(jsonb_agg(jsonb_build_object('sku','bulk'||i,'slug','bulk'||i,
      'name',jsonb_build_object('en','Product '||i),'sell',115,'active',true)),$1) n from generate_series(1,10000) i`,
      [a],
    )
    assert.equal(result.n, 0)
    assert.equal((await one('select count(*)::int n from daily_prices where selling_price_paise=115')).n, 10000)
  })
  await t.test('owned default switches roll back on constraints and reject deleted targets', async () => {
    const save = async (id, patch, remove = false) =>
      (await one('select (save_address($1,$2,$3,$4)).id', [a, id, patch, remove])).id
    const current = async () =>
      (await one('select id from customer_addresses where customer_id=$1 and is_default', [a])).id
    const fields = { label: 'Home', locality: 'town', address_line: 'street', pin: '123456', is_default: true }
    const first = await save(null, fields),
      second = await save(null, { ...fields, is_default: false })
    await assert.rejects(save(second, { is_default: true, label: null }), /null/)
    await assert.rejects(save(randomUUID(), { is_default: true }), /no rows/)
    await assert.rejects(one('select save_address($1,$2,$3,false)', [b, first, { is_default: true }]), /no rows/)
    assert.equal(await current(), first)
    await Promise.all([save(first, { is_default: true }), save(second, { is_default: true })])
    assert.equal(await current(), second)
    await save(second, {}, true)
    await assert.rejects(save(second, { is_default: true }), /no rows/)
    assert.equal(await current(), first)
  })
  await t.test('report beyond 200 orders, filters and payment states', async () => {
    await exec(`insert into orders(idempotency_key,reference,customer_id,address_id,service_area_id,delivery_date,delivery_window,status,payment_status,subtotal_paise,total_paise)
      select 'report'||i,'report'||i,customer_id,address_id,service_area_id,'2098-02-01'::date+(i>200)::int,delivery_window,'confirmed','paid',100,100
      from orders cross join generate_series(1,204) i where id='${paidOrder}';
      update orders set payment_status='failed' where reference='report202';
      update orders set payment_status='refunded' where reference='report203';
      update orders set payment_status='pending' where reference='report204'`)
    assert.equal((await report()).net, 20100)
    assert.equal((await one("select revenue_report('2098-02-01','2098-02-01','week') r")).r.net, 20000)
    assert.equal((await one("select revenue_report('2098-02-01','2098-02-02','month') r")).r.series.length, 1)
  })
  await exec(readFileSync('supabase/rollback/20261221000200_checkout.sql', 'utf8'))
})

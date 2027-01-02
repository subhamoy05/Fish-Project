import { validationRoutes } from './route-validation.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { mkdtemp } from 'node:fs/promises'
import { createServer } from 'node:net'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { setTimeout as delay } from 'node:timers/promises'
import EmbeddedPostgres from 'embedded-postgres'
import { Client } from 'pg'
import { seedCheckout, checkoutFor } from '../checkout-fixture.mjs'

const host = '127.0.0.1'
async function cluster(t) {
  const probe = createServer()
  await new Promise((resolve, reject) => probe.once('error', reject).listen(0, host, resolve))
  const { port } = probe.address()
  await new Promise((resolve) => probe.close(resolve))
  const password = randomUUID()
  const server = new EmbeddedPostgres({
    databaseDir: await mkdtemp(join(tmpdir(), 'rojfresh-test-')),
    port,
    user: 'qa',
    password,
    authMethod: 'scram-sha-256',
    persistent: false,
    initdbFlags: ['--locale=C', '--encoding=UTF8'],
    postgresFlags: ['-h', host, '-c', 'statement_timeout=15000'],
    onLog: (msg) => {
      if (/FATAL|PANIC/.test(msg)) console.error(msg)
    },
  })
  await server.initialise()
  await server.start()
  const clients = []
  t.after(async () => {
    try {
      await Promise.all(clients.map((c) => c.end()))
    } finally {
      await server.stop()
    }
  })
  for (let i = 0; i < 3; i++) {
    const client = new Client({ host, port, password, user: 'qa', database: 'postgres', ssl: false })
    await client.connect()
    clients.push(client)
  }
  return clients
}
const one =
  (client) =>
  async (sql, args = []) =>
    (await client.query(sql, args)).rows[0]

test('native Postgres integrity', async (t) => {
  const [admin, left, right] = await cluster(t)
  const inspect = one(admin),
    a1 = one(left),
    a2 = one(right)
  const info = await inspect(
    "select version(), current_setting('transaction_isolation') isolation, current_setting('fsync') fsync, pg_is_in_recovery() standby",
  )
  t.diagnostic(JSON.stringify(info))
  assert.equal(info.standby, false)
  assert.equal(info.fsync, 'on')
  assert.equal(info.isolation, 'read committed')
  assert.equal(new Set([admin.processID, left.processID, right.processID]).size, 3)
  const fixture = await seedCheckout((sql) => admin.query(sql))
  const gps = readFileSync('supabase/migrations/202612140008_maps_gps_delivery_partners.sql', 'utf8')
  await admin.query(
    gps.slice(gps.indexOf('-- 2. Extend customer_addresses'), gps.indexOf('-- 3. Create delivery_partners')),
  )
  await admin.query(`alter table customer_addresses alter column house_no set not null,
 alter column building set not null,alter column street set not null,
 alter column landmark set not null,alter column instructions set not null`)
  const { a, b, p, v } = fixture
  await admin.query(`alter role service_role bypassrls;
 grant usage on schema public to service_role;
 grant all on all tables in schema public to service_role;
 grant usage on all sequences in schema public to service_role;`)
  for (const client of [left, right]) await client.query('set role service_role')
  await t.test('independent transactions and rollback', async () => {
    await left.query('begin')
    try {
      await left.query("update products set sku='changed' where id=$1", [p])
      assert.equal((await a1('select sku from products')).sku, 'changed')
      assert.equal((await a2('select sku from products')).sku, 'test')
    } finally {
      await left.query('rollback')
    }
    assert.equal((await a1('select sku from products')).sku, 'test')
  })
  // Tests below hold the first writer open until the observer proves lock contention.
  async function race(first, second, visible, finish = 'commit') {
    await left.query('begin')
    let pending
    try {
      const firstResult = await first()
      pending = second().then(
        (value) => ({ value }),
        (error) => ({ error }),
      )
      const deadline = Date.now() + 5000
      for (;;) {
        const { blocked } = await inspect('select $1::int = any(pg_blocking_pids($2)) blocked', [
          left.processID,
          right.processID,
        ])
        if (blocked) break
        assert.ok(Date.now() < deadline, 'second backend never blocked on first')
        await delay(10)
      }
      await visible()
      await left.query(finish)
      return [firstResult, await pending]
    } catch (error) {
      await left.query('rollback')
      await pending
      throw error
    }
  }
  await admin.query(
    "insert into profiles(id,full_name,mobile_e164) values ($1,'A','+910000000001'),($2,'B','+910000000002')",
    [a, b],
  )
  await t.test('cart creation, increment, replay, replacement, rollback and removal', async () => {
    const line = {product_id:p,grams:1000,preparation_code:'whole',preparation_label:'Whole Fish',quantity:1}
    const mutate = (run, op='merge', rows=[line], id=null) =>
      run('select mutate_cart($1,$2,$3,$4) items',[a,op,JSON.stringify(rows),id])
    const check = async n => {
      const rows = (await admin.query('select quantity from cart_items where customer_id=$1',[a])).rows
      assert.deepEqual(rows,n ? [{quantity:n}] : [])
    }
    assert.equal((await inspect("select has_function_privilege('authenticated','mutate_cart(uuid,text,jsonb,uuid,uuid)','execute') allowed")).allowed,false)
    const id=randomUUID()
    const [,added]=await race(()=>mutate(a1),()=>mutate(a2,'merge',[line],id),()=>check(0))
    assert.ifError(added.error)
    await mutate(a1,'merge',[line],id)
    await check(2)
    await assert.rejects(mutate(a1,'merge',[{...line,quantity:2}],id), /Request reused/)
    await assert.rejects(mutate(a1,'merge',[{...line,quantity:4}]), /Insufficient stock/)
    await assert.rejects(mutate(a1,'replace',[{...line,grams:123}]), /Invalid variant/)
    await assert.rejects(mutate(a1,'replace',[{...line,preparation_label:null}]),{code:'23502'})
    await check(2)
    await admin.query("create function cart_fault() returns trigger language plpgsql as $$ begin raise exception 'delete fault'; end $$; create trigger cart_fault after delete on cart_items for each row execute function cart_fault()")
    await assert.rejects(mutate(a1,'replace'),/delete fault/)
    await admin.query('drop trigger cart_fault on cart_items')
    await check(2)
    const [,replaced]=await race(()=>mutate(a1,'replace'),()=>mutate(a2,'replace',[{...line,quantity:3}]),()=>check(2))
    assert.ifError(replaced.error)
    await check(3)
    const [,removed]=await race(()=>mutate(a1),()=>mutate(a2,'remove',[]),()=>check(3))
    assert.ifError(removed.error)
    await check(0)
  })
  const q = randomUUID(),
    missing = randomUUID()
  await admin.query(
    "insert into products(id,sku,slug,name) values($1,'second','second','{}'),($2,'missing','missing','{}')",
    [q, missing],
  )
  await admin.query(
    'insert into daily_prices(product_id,effective_date,purchase_price_paise,selling_price_paise) values($1,business_date(),50,100),($2,business_date(),50,200)',
    [p, q],
  )
  const prices = async () =>
    (
      await admin.query(
        'select selling_price_paise from daily_prices where product_id=any($1) order by array_position($1::uuid[],product_id)',
        [[p, q]],
      )
    ).rows.map((r) => r.selling_price_paise)
  const adjust = (run, ids, pct) => run('select bulk_catalog($1,$2,$3,null) n', [ids, a, pct])
  await t.test('prices reject invalid inputs, missing prices and zero after rounding', async () => {
    for (const pct of [null, undefined, '', 'bad', 'NaN', 'Infinity', '-Infinity', -91, -90, 500.01, 0.001]) {
      await assert.rejects(adjust(a1, [p, q], pct), /Invalid adjustment|invalid input syntax/)
    }
    for (const ids of [[], [p, p], [p, null], [p, randomUUID()], [p, 'bad'], [p, missing]])
      await assert.rejects(
        adjust(a1, ids, 10),
        /Invalid adjustment|Unknown or duplicate|invalid input syntax|Missing or invalid/,
      )
    await admin.query(
      'insert into daily_prices(product_id,effective_date,purchase_price_paise,selling_price_paise) values($1,business_date(),0,0)',
      [missing],
    )
    await assert.rejects(adjust(a1, [p, missing], 10), /Missing or invalid/)
    await admin.query('update daily_prices set selling_price_paise=1 where product_id=$1', [missing])
    await assert.rejects(adjust(a1, [p, missing], -89), /Missing or invalid/)
    assert.equal((await adjust(a1, [p, q], 0)).n, 2)
    assert.deepEqual(await prices(), [100, 200])
    await left.query('begin')
    try {
      await adjust(a1, [p, q], -10)
      await adjust(a1, [p, q], 500)
      assert.equal((await a1('select selling_price_paise n from daily_prices where product_id=$1', [p])).n, 540)
    } finally {
      await left.query('rollback')
    }
  })
  await t.test('injected failure at second price write rolls back both rows', async () => {
    await admin.query(`create sequence fail_counter;
     grant usage on sequence fail_counter to service_role;
     create function fail_second() returns trigger language plpgsql as $$
     begin if nextval('public.fail_counter')=2 then raise exception 'second price fault'; end if; return new; end $$;
     create trigger price_fault before update on daily_prices for each row execute function fail_second()`)
    try {
      await assert.rejects(adjust(a1, [p, q], 15), /second price fault/)
      assert.equal((await inspect('select last_value::int n from fail_counter')).n, 2)
      assert.deepEqual(await prices(), [100, 200])
    } finally {
      await admin.query('drop trigger price_fault on daily_prices')
    }
  })
  await t.test('reversed overlapping bulk updates serialize without lost writes', async () => {
    const [first, second] = await race(
      () => adjust(a1, [p, q], 10),
      () => adjust(a2, [q, p], 10),
      async () => assert.deepEqual(await prices(), [100, 200]),
    )
    assert.equal(first.n, 2)
    assert.ifError(second.error)
    assert.equal(second.value.n, 2)
    assert.deepEqual(await prices(), [121, 242])
  })
  const revision = (await inspect('select checkout_revision() r')).r
  const checkout = (run) =>
    checkoutFor(
      (sql, args) =>
        run(
          sql,
          args.map((x) => (Array.isArray(x) ? JSON.stringify(x) : x)),
        ),
      revision,
      fixture,
    )
  const stock = async (n, movements, orders) => {
    const row = await inspect(
      `select available_quantity_grams as actual,received_grams-reserved_grams-sold_grams as balance,
    (select count(*)::int from stock_movements where variant_id=$1) as movements,
    (select sum(quantity_grams)::int from stock_movements where variant_id=$1) as ledger,
    (select count(*)::int from orders) as orders from product_variants v join daily_inventory d on d.variant_id=v.id
    where d.inventory_date=business_date() and v.id=$1`,
      [v],
    )
    assert.deepEqual(row, { actual: n, balance: n, ledger: n, movements, orders })
  }
  await t.test('payment failure and inventory failure both roll back stock, orders and movements', async () => {
    await admin.query('alter table payments add constraint payment_fault check(false)')
    try {
      await assert.rejects(checkout(a1)(a, 'payment-fail'), /payment_fault/)
    } finally {
      await admin.query('alter table payments drop constraint payment_fault')
    }
    await stock(5000, 1, 0)
    await admin.query('alter table daily_inventory add constraint inventory_fault check(received_grams>=5000)')
    try {
      await assert.rejects(checkout(a1)(a, 'inventory-fail'), /inventory_fault/)
    } finally {
      await admin.query('alter table daily_inventory drop constraint inventory_fault')
    }
    await stock(5000, 1, 0)
  })
  const cancel = (run, id) => run("select cancel_checkout('confirmed','pending',$1,$2,'Test') result", [id, a])
  await t.test(
    'distinct delivery days compete for one variant, insufficient stock fails, cancellation restores once',
    async () => {
      const [order, other] = await race(
        () => checkout(a1)(a, 'order-a'),
        () =>
          checkout(a2)(b, 'order-b', 4, {
            delivery_date: '2099-01-03',
            delivery_window: '[2099-01-03 07:00,2099-01-03 11:00]',
          }),
        () => stock(5000, 1, 0),
      )
      assert.match(other.error?.message, /Insufficient inventory/)
      await stock(1000, 2, 1)
      const id = order.result.id
      const [done, retry] = await race(
        () => cancel(a1, id),
        () => cancel(a2, id),
        () => stock(1000, 2, 1),
      )
      assert.equal(done.result.ok, true)
      assert.match(retry.error?.message, /ineligible|Order changed/)
      await stock(5000, 3, 1)
    },
  )
  await t.test('simultaneous duplicate checkout returns original order and deducts once', async () => {
    const [order, other] = await race(
      () => checkout(a1)(a, 'same'),
      () => checkout(a2)(a, 'same'),
      () => stock(5000, 3, 1),
    )
    assert.ifError(other.error)
    assert.deepEqual(other.value.result, { id: order.result.id, replayed: true })
    await stock(1000, 4, 2)
    await cancel(a1, order.result.id)
    await stock(5000, 5, 2)
  })
  await t.test('one remaining place, cancellation, released and expired pending reservations', async () => {
    const book=(run,user,key)=>checkout(run)(user,key,1,{},null,1)
    const [,other]=await race(()=>book(a1,a,'last-a'),()=>book(a2,b,'last-b'),async()=>{})
    assert.match(other.error?.message,/Slot full/)
    const count=async n=>assert.equal((await inspect('select count(*)::int n from capacity_orders')).n,n)
    await count(1)
    await admin.query("update orders set status='pending_payment' where reference='last-a'; update capacity_reservations set expires_at=now()-interval '1 minute'")
    await count(0)
    await book(a2,b,'next')
    await count(1)
    await admin.query("update orders set delivery_date=business_date()+1 where reference='next'")
    assert.equal((await a1('select upcoming_capacity() rows')).rows[0].booked,1)
    assert.equal((await inspect("select business_date() = (now() at time zone 'Asia/Kolkata')::date ok")).ok,true)
    await admin.query('update capacity_reservations set released_at=now()')
    await count(0)
    assert.deepEqual((await a1('select upcoming_capacity() rows')).rows,[])
  })
  const save = (run, id, changes, owner = a, remove = false) =>
    run('select id,updated_at::text as version from save_address($1,$2,$3,$4)', [owner, id, changes, remove])
  const defaults = async (id) =>
    assert.deepEqual(
      (
        await admin.query(
          'select id from customer_addresses where customer_id=$1 and is_default and deleted_at is null',
          [a],
        )
      ).rows,
      [{ id }],
    )
  const fields = {
    address_line: 'House 1',
    locality: 'Town',
    pin: '123456',
    label: 'Home',
    house_no: '1',
    building: '',
    street: 'Main',
    landmark: '',
    instructions: '',
  }
  const home = await save(a1, null, fields)
  const work = await save(a1, null, { ...fields, label: 'Work' })
  const other = await save(a1, null, { ...fields, label: 'Other' })
  const promote = { is_default: true }
  await t.test('invalid, missing, foreign and stale address changes preserve the old default', async () => {
    await defaults(home.id)
    await assert.rejects(save(a1, randomUUID(), promote), { code: 'P0002' })
    await assert.rejects(save(a1, work.id, promote, b), { code: 'P0002' })
    await assert.rejects(save(a1, work.id, { ...promote, expected_version: '2000-01-01' }), { code: '40001' })
    await assert.rejects(save(a1, work.id, { ...promote, label: null }), { code: '23502' })
    await assert.rejects(save(a1, null, { ...fields, ...promote, address_line: null }), { code: '23502' })
    await defaults(home.id)
  })
  await t.test('database fault after demotion rolls back default flag and timestamp', async () => {
    await admin.query(`create function address_failure() returns trigger language plpgsql as $$
   begin
    if exists(select from public.customer_addresses where customer_id=new.customer_id and is_default) then
      raise exception 'unexpected existing default';
    end if;
    raise exception 'fault after demotion';
   end $$;
   create trigger fail_promotion before update on customer_addresses for each row
     when (new.is_default and not old.is_default) execute function address_failure()`)
    try {
      await assert.rejects(save(a1, work.id, promote), /fault after demotion/)
    } finally {
      await admin.query('drop trigger fail_promotion on customer_addresses')
    }
    await defaults(home.id)
    assert.equal(
      (await inspect('select updated_at::text as version from customer_addresses where id=$1', [home.id])).version,
      home.version,
    )
  })
  await t.test('competing promotions commit in lock order, exactly one default remains', async () => {
    const [first, second] = await race(
      () => save(a1, work.id, { ...promote, expected_version: work.version }),
      () => save(a2, other.id, { ...promote, expected_version: other.version }),
      () => defaults(home.id),
    )
    assert.equal(first.id, work.id)
    assert.ifError(second.error)
    await defaults(other.id)
  })
  await t.test('concurrent stale write fails without removing the winning default', async () => {
    const version = (await inspect('select updated_at::text as version from customer_addresses where id=$1', [home.id]))
      .version
    const change = { ...promote, expected_version: version }
    const [, retry] = await race(
      () => save(a1, home.id, change),
      () => save(a2, home.id, change),
      () => defaults(other.id),
    )
    assert.equal(retry.error?.code, '40001')
    await defaults(home.id)
    await save(a1, work.id, {}, a, true)
    await assert.rejects(save(a1, work.id, promote), { code: 'P0002' })
    await defaults(home.id)
  })
  await t.test('invalid route inputs fail before any write', async () => {
    const routes = validationRoutes(left, a)
    const payload = { action: 'adjust_price_percent', productIds: [p, q] }
    for (const percent of [undefined, null, false, '', 0.001, 500.01, -90, -100, '0', 'NaN', 'Infinity', {}, []])
      assert.equal((await routes.bulk({ ...payload, percent })).status, 400)
    for (const productIds of [[], [p, p], [p, 'invalid'], null, [null]])
      assert.equal((await routes.bulk({ ...payload, productIds, percent: 10 })).status, 400)
    for (const sellingPriceRupees of [undefined, null, '', -1, 0, '0.00', 'bad', 'NaN', 'Infinity', '0.001']) {
      const rows = [
        { nameEn: 'Valid', sku: 'test', sellingPriceRupees: 12 },
        { nameEn: 'Invalid', sku: 'second', sellingPriceRupees },
      ]
      const response = await routes.bulk({ action: 'import_csv', rows })
      assert.equal(response.status, 400)
      const report = await response.json()
      assert.deepEqual([report.status,report.totalRows,report.successCount,report.failedCount,report.skippedCount,report.errors[0].row],
        ['failed',2,0,1,1,3])
    }
    for (const body of [
      {},
      { isDefault: 'yes' },
      { street: 'Main', houseNo: '1', receiverPhone: 'bad' },
      { localityId: 55 },
    ])
      assert.equal((await routes.create({ isDefault: true, ...body })).status, 400)
    for (const body of [{ pin: 'bad' }, { isDefault: 'yes' }, { id: 'invalid' }, { localityId: {} }])
      assert.equal((await routes.update({ id: other.id, isDefault: true, ...body })).status, 400)
    assert.equal((await routes.update({ id: work.id, isDefault: true })).status, 404)
    assert.deepEqual(routes.writes, [])
    await defaults(home.id)
    assert.deepEqual(await prices(), [121, 242])
  })
})

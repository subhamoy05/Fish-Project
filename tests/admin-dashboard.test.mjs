import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { PGlite } from '@electric-sql/pglite'
import ts from 'typescript'

test('dashboard dates use Kolkata midnight and validate custom ranges', async () => {
  const source = readFileSync('src/lib/admin-dashboard.ts', 'utf8')
  const js = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText
  const { dashboardRange, validDashboardRange } = await import('data:text/javascript;base64,' + Buffer.from(js).toString('base64'))
  const now = new Date('2026-12-31T20:00:00Z')
  assert.deepEqual(dashboardRange('Last 7 days', '', '', now), { start: '2026-12-26', end: '2027-01-01' })
  assert.deepEqual(dashboardRange('Yesterday', '', '', now), { start: '2026-12-31', end: '2026-12-31' })
  assert.equal(validDashboardRange('2026-02-30', '2026-03-01'), false)
  assert.equal(validDashboardRange('2026-01-02', '2026-01-01'), false)
  assert.equal(validDashboardRange('2026-01-01', '2026-12-31'), true)
})

test('dashboard aggregates retain archived revenue and exclude cancelled revenue', async t => {
  const db = new PGlite()
  t.after(() => db.close())
  await db.exec(`create role anon; create role authenticated; create role service_role;
    create table orders(id int,reference text,status text,payment_status text,total_paise int,created_at timestamptz,delivery_date date,deleted_at timestamptz);
    create table products(id int primary key,name jsonb,active boolean,archived boolean);
    create table product_variants(product_id int,active boolean,available_quantity_grams int);
    create table profiles(id int,full_name text,mobile_e164 text);
    create table audit_logs(id int,actor_id int,action text,entity text,entity_id int,metadata jsonb,created_at timestamptz);
    create table user_roles(user_id int,role text);
    create table service_areas(id int,active boolean);
    create table refund_transactions(id int,refund_status text);
    insert into orders values
      (1,'A','confirmed','paid',1000,'2026-01-01 10:00Z',current_date+1,null),
      (2,'B','packed','authorized',2000,'2026-01-01 11:00Z',current_date+1,null),
      (3,'C','cancelled','paid',3000,'2026-01-01 12:00Z',current_date+1,null),
      (4,'D','delivered','paid',4000,'2026-01-01 13:00Z',current_date+1,now());
    insert into products values(1,'{"en":"Rohu"}',true,false),(2,'{"en":"Katla"}',true,true);
    insert into product_variants values(1,true,1000);
    insert into profiles values(1); insert into service_areas values(1,true);
    insert into refund_transactions values(1,'pending');`)
  await db.exec(readFileSync('supabase/migrations/20261224120000_admin_dashboard_summary.sql', 'utf8'))
  await db.exec(`insert into audit_logs values (1,null,'product.saved','products',null,'{"sku":"ROHU"}',now())`)
  await db.exec('grant select on all tables in schema public to service_role')
  await db.exec('set role service_role')
  const result = await db.query("select admin_dashboard_summary('2026-01-01 00:00Z','2026-01-02 00:00Z') as summary")
  const s = result.rows[0].summary
  assert.equal(s.orders, 4)
  assert.equal(s.paidPaise, 5000)
  assert.equal(s.authorizedPaise, 2000)
  assert.equal(s.pending, 2)
  assert.equal(s.products, 1)
  assert.equal(s.lowStock, 1)
  assert.equal(s.pendingRefunds, 1)
  assert.equal(s.recent.length, 3)
  const audit = await db.query("select admin_audit_search('rohu',0,false) as result")
  assert.equal(audit.rows[0].result.total, 1)
  await db.exec('reset role; set role authenticated')
  await assert.rejects(db.query("select admin_dashboard_summary(now(),now())"), /permission denied/)
})

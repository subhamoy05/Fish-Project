import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { randomUUID } from 'node:crypto'
import { PGlite } from '@electric-sql/pglite'

const migration = name => readFileSync('supabase/migrations/' + name + '.sql', 'utf8')

test('customer erasure protects identities and preserves financial history', async t => {
  const db = new PGlite()
  t.after(() => db.close())
  const exec = sql => db.exec(sql)
  const query = async (sql, params = []) => (await db.query(sql, params)).rows
  await exec(`create role service_role bypassrls; create role anon; create role authenticated;
    create schema auth; create table auth.users(id uuid primary key,email text); create table auth.sessions(id uuid primary key,user_id uuid,created_at timestamptz default now());
    create function auth.uid() returns uuid language sql as $$ select nullif(current_setting('test.uid',true),'')::uuid $$;
    create schema storage; create table storage.objects(bucket_id text,name text,owner_id text);
    alter table storage.objects enable row level security;`)
  const initial = migration('202612110001_initial_schema')
  await exec(initial.slice(initial.indexOf('create type public.app_role'), initial.indexOf('alter table public.profiles enable')))
  // Older installations may have a differently named Auth foreign key.
  await exec('alter table public.profiles rename constraint profiles_id_fkey to legacy_profile_auth_fk')
  await exec(`alter table profiles add status text not null default 'active' check(status in ('active','suspended','deletion_requested')),
    add email text,add avatar_url text,add terms_accepted_at timestamptz,add privacy_accepted_at timestamptz,
    add profile_completed_at timestamptz,add deletion_requested_at timestamptz,add deletion_reason text,
    add marketing_opt_in boolean default false,add sms_opt_in boolean default true,add whatsapp_opt_in boolean default true,add email_opt_in boolean default true;
    alter table customer_addresses add house_no text default '',add building text default '',add street text default '',
    add landmark text default '',add instructions text default '',add floor text,add receiver_name text,add receiver_phone text,
    add city text,add state text,add gps_accuracy float,add confirmed_locality_key text,add location_confirmed_at timestamptz;
    alter table orders add delivery_address_snapshot jsonb,add delivery_latitude float,add delivery_longitude float,
    add delivery_pincode text,add refund_status text default 'none',add cancelled_by uuid references auth.users,add cancellation_note text;
    alter table support_tickets add description text default '',add resolution_note text;
    create table delivery_partners(id uuid primary key default gen_random_uuid(),user_id uuid references auth.users);
    create table cart_items(customer_id uuid references profiles);
    create table wishlist_items(customer_id uuid references profiles);
    create table notifications(customer_id uuid references profiles);
    create table reviews(customer_id uuid references profiles, photos text[] default '{}');
    create table review_reports(reporter uuid references profiles);
    create table refunds(order_id uuid references orders,status text);
    create table refund_transactions(order_id uuid references orders,refund_status text);
    create table stop_attempts(id uuid primary key default gen_random_uuid(),order_id uuid references orders);
    create table stop_cash(attempt uuid references stop_attempts,state text);
    create table order_cancellations(customer_id uuid references auth.users on delete set null,customer_note text);
    grant usage on schema public,auth,storage to service_role,authenticated;
    grant all on all tables in schema public,auth,storage to service_role;`)
  await exec(migration('20261224160000_customer_account_erasure'))
  await exec(migration('20261224160000_customer_account_erasure'))
  await exec(migration('20261224161000_customer_recovery_schedule'))
  await exec(migration('20261224161000_customer_recovery_schedule'))
  await exec(migration('20261224161500_customer_recovery_status'))
  await exec(migration('20261224161500_customer_recovery_status'))
  await exec('grant all on all tables in schema public,auth,storage to service_role; set role service_role;')
  const [customer, staff, partner, zone, address, order] = Array.from({ length: 6 }, randomUUID)
  await exec(`insert into auth.users(id,email) values ('${customer}','customer@example.test'),('${staff}',null),('${partner}',null);
    insert into profiles(id,full_name,email,mobile_e164) values
    ('${customer}','Customer','customer@example.test','+911111111111'),('${staff}','Staff',null,null),('${partner}','Partner',null,null);
    insert into user_roles values ('${customer}','customer'),('${staff}','customer'),('${staff}','admin'),('${partner}','customer');
    insert into delivery_partners(user_id) values ('${partner}');
    insert into service_areas(id,name,pin) values ('${zone}','Test','123456');
    insert into customer_addresses(id,customer_id,label,address_line,locality,pin) values ('${address}','${customer}','Home','Private street','Private locality','123456');
    insert into orders(id,reference,customer_id,address_id,service_area_id,delivery_date,delivery_window,status,subtotal_paise,total_paise,idempotency_key,delivery_address_snapshot)
    values ('${order}','TEST','${customer}','${address}','${zone}',current_date,'[2026-01-01,2026-01-02)','confirmed',1000,1000,'key','{"address":"Private street"}');
    insert into cart_items values ('${customer}');
    insert into wishlist_items values ('${customer}');
    insert into notifications values ('${customer}');
    insert into reviews values ('${customer}',array['review.webp']);
    insert into storage.objects values ('customer-avatars','${customer}/avatar.webp','${customer}');`)
  const allowed = async id => (await query('select customer_erasure_allowed($1) as ok', [id]))[0].ok
  const blocked = async () => (await query('select customer_erasure_blocked($1) as ok', [customer]))[0].ok
  assert.equal(await allowed(customer), true)
  assert.equal(await allowed(staff), false)
  assert.equal(await allowed(partner), false)
  assert.equal(await blocked(), true)
  const schedule = (proof = 'proof') => query("select schedule_customer_erasure($1,$2,'Other','feedback') as deadline", [customer,proof])
  await assert.rejects(schedule(), /Active orders/)
  await exec(`update orders set status='delivered' where id='${order}';
    insert into refund_transactions values ('${order}','under_review');`)
  assert.equal(await blocked(), true)
  await exec(`delete from refund_transactions; insert into stop_attempts(id,order_id) values ('${order}','${order}');
    insert into stop_cash values ('${order}','disputed');`)
  assert.equal(await blocked(), true)
  await exec('delete from stop_cash;')
  await assert.rejects(schedule(), /Verification expired/)
  await exec(`insert into customer_erasure_verifications(challenge_hash,customer_id,proof_hash) values ('challenge','${customer}','proof');`)
  const deadline = (await schedule())[0].deadline
  assert.equal((await schedule())[0].deadline.toISOString(), deadline.toISOString())
  assert.equal((await query('select count(*)::int n from cart_items'))[0].n, 1)
  assert.equal((await query('select full_name from profiles where id=$1', [customer]))[0].full_name, 'Customer')
  const session = randomUUID()
  await exec(`insert into auth.sessions(id,user_id) values ('${session}','${customer}');`)
  const recover = () => query('select recover_customer_account($1,$2) as ok',[customer,session])
  for (const hour of [1,24,71]) {
    await exec(`update profiles set deletion_requested_at=clock_timestamp()-interval '${hour} hours',
      scheduled_deletion_at=clock_timestamp()+interval '${72-hour} hours' where id='${customer}';`)
    assert.equal((await query('select customer_recovery_status($1,$2) as s',[customer,session]))[0].s.canRecover,true)
  }
  await exec(`update profiles set scheduled_deletion_at=clock_timestamp() where id='${customer}';`)
  assert.equal((await recover())[0].ok,false)
  await exec(`update profiles set scheduled_deletion_at=clock_timestamp()+interval '1 hour' where id='${customer}';`)
  assert.equal((await recover())[0].ok,true)
  assert.equal((await recover())[0].ok,false)
  await assert.rejects(query("select prepare_customer_erasure($1,'job','','')",[customer]),/Not due/)
  await exec(`insert into customer_erasure_verifications(challenge_hash,customer_id,proof_hash) values ('challenge2','${customer}','proof2');`)
  await schedule('proof2')
  await exec(`update profiles set scheduled_deletion_at=clock_timestamp()-interval '1 second' where id='${customer}';`)
  await query('select enqueue_customer_erasure_reminders()')
  const job = (await query("select prepare_customer_erasure($1,'job','','') as job",[customer]))[0].job
  assert.equal(job.objects.length,2)
  assert.equal((await recover())[0].ok,false)
  assert.equal((await query('select status from profiles where id=$1',[customer]))[0].status,'suspended')
  assert.equal((await query('select total_paise from orders where id=$1',[order]))[0].total_paise,1000)
  assert.equal((await query('select address_line from customer_addresses where id=$1',[address]))[0].address_line,'Removed')
  assert.equal((await query('select count(*)::int n from cart_items'))[0].n,0)
  await assert.rejects(exec(`insert into orders(reference,customer_id,address_id,service_area_id,delivery_date,delivery_window,status,subtotal_paise,total_paise,idempotency_key)
    values ('NEW','${customer}','${address}','${zone}',current_date,'[2026-01-01,2026-01-02)','confirmed',1,1,'new');`),/Account unavailable/)
  await exec(`delete from storage.objects; delete from auth.users where id='${customer}';`)
  assert.equal((await query("select complete_customer_erasure($1,'job') as ok",[customer]))[0].ok,true)
  assert.equal((await query('select status from profiles where id=$1',[customer]))[0].status,'deleted')
  assert.equal((await query('select count(*)::int n from orders'))[0].n,1)
  assert.equal((await query("select count(*)::int n from customer_erasure_mail where kind='deleted'"))[0].n,1)
  assert.equal((await query("select has_function_privilege('authenticated','prepare_customer_erasure(uuid,text,text,text)','execute') as ok"))[0].ok, false)
})

import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { PGlite } from '@electric-sql/pglite'
import { deliveryStatusFor, workspacesFor } from '../src/lib/workspaces.ts'
import { deliveryAccountState } from '../src/lib/delivery-account.ts'

test('workspace visibility follows assigned roles and live partner state', () => {
  assert.equal(deliveryStatusFor(null, true, true), 'none')
  assert.equal(deliveryStatusFor({ is_active: false }, true, true), 'suspended')
  assert.equal(deliveryStatusFor({ is_active: true }, false, true), 'pending')
  assert.equal(deliveryStatusFor({ is_active: true }, true, false), 'inactive')
  assert.equal(deliveryStatusFor({ is_active: true }, true, true), 'accepted')
  assert.equal(deliveryAccountState({ id: 'a', email_confirmed_at: 'yes' }, {
    id: 'p', user_id: null, invite_email: null, invited_at: null, is_active: true,
  }), 'link_required')
  assert.deepEqual(workspacesFor(['customer', 'delivery_staff', 'super_admin']).map(s => s.href),
    ['/account', '/delivery/dashboard', '/super-admin/dashboard'])
  assert.deepEqual(workspacesFor([]), [])
})

test('identity linking requires an authorized actor, verified UUID and active unlinked record', async () => {
  const db = new PGlite()
  try {
    await db.exec(`
      create role anon; create role authenticated; create role service_role;
      create schema auth; create schema delivery_private;
      create type public.app_role as enum ('admin','super_admin','customer','delivery_staff');
      create table auth.users(id uuid primary key, email text, email_confirmed_at timestamptz,
        deleted_at timestamptz, banned_until timestamptz);
      create function auth.uid() returns uuid language sql stable as
        $$ select nullif(current_setting('test.uid',true),'')::uuid $$;
      create table public.profiles(id uuid primary key, status text);
      create table public.user_roles(user_id uuid, role public.app_role, primary key(user_id,role));
      create table public.delivery_partners(id uuid primary key, user_id uuid unique,
        invite_email text, is_active boolean);
      create function delivery_private.enabled(uid uuid, verified boolean default false)
        returns boolean language sql stable as $$ select exists (
          select from auth.users u join public.profiles p on p.id=u.id
          where u.id=uid and p.status <> 'suspended' and (not verified or u.email_confirmed_at is not null)
        ) $$;
    `)
    await db.exec(readFileSync('supabase/migrations/20261224153000_delivery_identity_link.sql', 'utf8'))
    const admin = '00000000-0000-0000-0000-000000000001'
    const rider = '00000000-0000-0000-0000-000000000002'
    const partner = '00000000-0000-0000-0000-000000000003'
    await db.exec(`
      insert into auth.users(id,email,email_confirmed_at) values
        ('${admin}','admin@example.invalid',now()), ('${rider}','rider@example.invalid',now());
      insert into public.profiles values ('${admin}','active'),('${rider}','active');
      insert into public.user_roles values ('${admin}','admin'),('${rider}','customer');
      insert into public.delivery_partners values ('${partner}',null,'rider@example.invalid',true);
    `)
    const link = (actor) => db.exec(`select public.link_delivery_identity('${actor}','${partner}','${rider}')`)
    await assert.rejects(link(rider))
    await db.exec(`update public.delivery_partners set is_active=false`)
    await assert.rejects(link(admin))
    await db.exec(`update public.delivery_partners set is_active=true;
      update auth.users set email_confirmed_at=null where id='${rider}'`)
    await assert.rejects(link(admin))
    await db.exec(`update auth.users set email_confirmed_at=now() where id='${rider}'`)
    await link(admin)
    await assert.rejects(link(admin))
    const roles = await db.query('select role::text from public.user_roles where user_id=$1 order by role', [rider])
    assert.deepEqual(roles.rows.map(r => r.role).sort(), ['customer', 'delivery_staff'])
    await db.exec(`select set_config('test.uid','${rider}',false);
      update public.delivery_partners set is_active=false`)
    const result = await db.query("select public.has_role('delivery_staff') as allowed, public.has_role('customer') as customer")
    assert.deepEqual(result.rows[0], { allowed: false, customer: true })
  } finally { await db.close() }
})

-- Customer Authentication, Account Management, Cart, Wishlist, Notifications, and Security Hardening
-- Additive and idempotent. Safe to run after 202612140006_catalog_inventory_combos.sql.

-- 1. Extend profiles with customer account, consent, avatar, privacy, and status fields
alter table public.profiles
  add column if not exists email text,
  add column if not exists avatar_url text,
  add column if not exists status text not null default 'active' check (status in ('active', 'suspended', 'deletion_requested')),
  add column if not exists terms_accepted_at timestamptz,
  add column if not exists privacy_accepted_at timestamptz,
  add column if not exists profile_completed_at timestamptz,
  add column if not exists deletion_requested_at timestamptz,
  add column if not exists deletion_reason text,
  add column if not exists marketing_opt_in boolean not null default false,
  add column if not exists sms_opt_in boolean not null default true,
  add column if not exists whatsapp_opt_in boolean not null default true,
  add column if not exists email_opt_in boolean not null default true;

create index if not exists profiles_status_idx on public.profiles(status);
create index if not exists profiles_email_idx on public.profiles(lower(email)) where email is not null;

-- Prevent customers from self-unsuspending via direct PostgREST update
create or replace function public.protect_profile_status()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if current_setting('role', true) = 'authenticated' then
    if old.status = 'suspended' and new.status <> 'suspended' then
      raise exception 'Suspended accounts can only be reactivated by an administrator.';
    end if;
    if new.status = 'suspended' and old.status <> 'suspended' then
      raise exception 'Only administrators can suspend accounts.';
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_protect_profile_status on public.profiles;
create trigger trg_protect_profile_status
  before update on public.profiles
  for each row execute procedure public.protect_profile_status();

-- 2. Improve handle_new_user() to support Phone OTP, Email, and Google OAuth signups safely
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_name text;
  v_mobile text;
  v_mobile_verified timestamptz;
  v_avatar text;
begin
  v_name := nullif(trim(coalesce(
    new.raw_user_meta_data->>'full_name',
    new.raw_user_meta_data->>'name',
    ''
  )), '');

  v_mobile := nullif(trim(coalesce(
    new.phone,
    new.raw_user_meta_data->>'mobile_e164',
    ''
  )), '');

  if v_mobile is not null and v_mobile !~ '^\+' then
    v_mobile := '+' || regexp_replace(v_mobile, '[^0-9]', '', 'g');
  end if;

  if new.phone_confirmed_at is not null and v_mobile is not null then
    v_mobile_verified := new.phone_confirmed_at;
  else
    v_mobile_verified := null;
  end if;

  v_avatar := nullif(trim(coalesce(
    new.raw_user_meta_data->>'avatar_url',
    new.raw_user_meta_data->>'picture',
    ''
  )), '');

  insert into public.profiles (
    id,
    full_name,
    email,
    mobile_e164,
    mobile_verified_at,
    avatar_url
  )
  values (
    new.id,
    v_name,
    nullif(lower(trim(coalesce(new.email, ''))), ''),
    v_mobile,
    v_mobile_verified,
    v_avatar
  )
  on conflict (id) do update set
    email = coalesce(public.profiles.email, excluded.email),
    full_name = coalesce(nullif(public.profiles.full_name, ''), excluded.full_name),
    avatar_url = coalesce(public.profiles.avatar_url, excluded.avatar_url),
    mobile_e164 = coalesce(public.profiles.mobile_e164, excluded.mobile_e164),
    mobile_verified_at = coalesce(public.profiles.mobile_verified_at, excluded.mobile_verified_at),
    updated_at = now();

  -- Public signups always receive only the customer role
  insert into public.user_roles (user_id, role)
  values (new.id, 'customer')
  on conflict do nothing;

  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute procedure public.handle_new_user();

-- 3. Extend customer_addresses with structured fields & locality reference
alter table public.customer_addresses
  add column if not exists house_no text not null default '',
  add column if not exists building text not null default '',
  add column if not exists street text not null default '',
  add column if not exists landmark text not null default '',
  add column if not exists instructions text not null default '',
  add column if not exists locality_id uuid references public.service_area_localities(id) on delete set null;

create unique index if not exists customer_addresses_one_default_idx
  on public.customer_addresses(customer_id)
  where is_default = true;

-- 4. Persistent Cart Items
create table if not exists public.cart_items (
  id uuid primary key default gen_random_uuid(),
  customer_id uuid not null references public.profiles(id) on delete cascade,
  product_id uuid not null references public.products(id) on delete cascade,
  variant_id uuid references public.product_variants(id) on delete set null,
  grams integer not null check (grams > 0),
  preparation_code text not null default 'curry_cut',
  preparation_label text not null default 'Curry Cut',
  quantity integer not null default 1 check (quantity > 0 and quantity <= 99),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(customer_id, product_id, grams, preparation_code)
);

create index if not exists cart_items_customer_idx on public.cart_items(customer_id, updated_at desc);

alter table public.cart_items enable row level security;

drop policy if exists "customers manage own cart" on public.cart_items;
create policy "customers manage own cart" on public.cart_items
  for all to authenticated
  using (customer_id = (select auth.uid()))
  with check (customer_id = (select auth.uid()));

-- 5. Persistent Wishlist Items
create table if not exists public.wishlist_items (
  id uuid primary key default gen_random_uuid(),
  customer_id uuid not null references public.profiles(id) on delete cascade,
  product_id uuid not null references public.products(id) on delete cascade,
  created_at timestamptz not null default now(),
  unique(customer_id, product_id)
);

create index if not exists wishlist_items_customer_idx on public.wishlist_items(customer_id, created_at desc);

alter table public.wishlist_items enable row level security;

drop policy if exists "customers manage own wishlist" on public.wishlist_items;
create policy "customers manage own wishlist" on public.wishlist_items
  for all to authenticated
  using (customer_id = (select auth.uid()))
  with check (customer_id = (select auth.uid()));

-- 6. Notifications: allow customers to mark their own notifications as read
alter table public.notifications
  add column if not exists read_at timestamptz;

drop policy if exists "customers update own notifications" on public.notifications;
create policy "customers update own notifications" on public.notifications
  for update to authenticated
  using (customer_id = (select auth.uid()))
  with check (customer_id = (select auth.uid()));

-- 7. Support Tickets / Customer Support Requests
alter table public.support_tickets
  add column if not exists description text not null default '',
  add column if not exists resolution_note text;

create or replace view public.customer_support_requests
  with (security_invoker = true) as
  select
    id,
    customer_id,
    order_id,
    subject,
    description,
    category,
    status,
    priority,
    resolution_note,
    created_at,
    updated_at
  from public.support_tickets;

-- 8. Server-side OTP & Auth Rate Limiting (accessible only via service_role)
create table if not exists public.auth_rate_limits (
  id uuid primary key default gen_random_uuid(),
  rate_key text unique not null,
  attempts integer not null default 0 check (attempts >= 0),
  window_started_at timestamptz not null default now(),
  blocked_until timestamptz,
  last_attempt_at timestamptz not null default now()
);

alter table public.auth_rate_limits enable row level security;
-- Intentionally no anon/authenticated policies: only service_role may read/write auth_rate_limits.

-- 9. Public read policy for active coupons so authenticated customers can see available offers
drop policy if exists "authenticated read active coupons" on public.coupons;
create policy "authenticated read active coupons" on public.coupons
  for select to authenticated
  using (
    active = true
    and (starts_at is null or starts_at <= now())
    and (ends_at is null or ends_at >= now())
  );

-- 10. Customer Avatars storage bucket (public read, owner-scoped write/update/delete)
insert into storage.buckets (id, name, public)
values ('customer-avatars', 'customer-avatars', true)
on conflict (id) do update set public = true;

drop policy if exists "Public read customer avatars" on storage.objects;
create policy "Public read customer avatars" on storage.objects
  for select to anon, authenticated
  using (bucket_id = 'customer-avatars');

drop policy if exists "Customers upload own avatar" on storage.objects;
create policy "Customers upload own avatar" on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'customer-avatars'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

drop policy if exists "Customers update own avatar" on storage.objects;
create policy "Customers update own avatar" on storage.objects
  for update to authenticated
  using (
    bucket_id = 'customer-avatars'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  )
  with check (
    bucket_id = 'customer-avatars'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

drop policy if exists "Customers delete own avatar" on storage.objects;
create policy "Customers delete own avatar" on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'customer-avatars'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

-- 11. Admin policies for customer management
drop policy if exists "admins read all addresses" on public.customer_addresses;
create policy "admins read all addresses" on public.customer_addresses
  for select to authenticated
  using (public.has_role('super_admin') or public.has_role('owner') or public.has_role('admin') or public.has_role('operations_manager'));

drop policy if exists "admins update profiles" on public.profiles;
create policy "admins update profiles" on public.profiles
  for update to authenticated
  using (public.has_role('super_admin') or public.has_role('owner') or public.has_role('admin'))
  with check (public.has_role('super_admin') or public.has_role('owner') or public.has_role('admin'));

-- 12. Ensure Realtime publication includes order tracking, cart, wishlist, and notifications
do $$
declare
  tbl text;
begin
  foreach tbl in array array[
    'orders', 'order_status_history', 'notifications', 'cart_items', 'wishlist_items'
  ]
  loop
    begin
      execute format('alter publication supabase_realtime add table public.%I', tbl);
    exception when duplicate_object then
      null;
    when undefined_table then
      null;
    end;
  end loop;
end $$;

-- Complete platform synchronization, CMS/banner/delivery extensions, RLS parity for super_admin, and storage policies.
-- Additive and idempotent. Safe to run after migrations 0001-0004 (or even if 0003 was not yet applied).

-- 0. Ensure 0003 tables exist if 0003 was not applied yet
create table if not exists public.coupons (
  id uuid primary key default gen_random_uuid(), code text unique not null,
  discount_percent integer check (discount_percent between 0 and 100), discount_paise integer check (discount_paise >= 0),
  minimum_order_paise integer not null default 0 check (minimum_order_paise >= 0), max_redemptions integer check (max_redemptions > 0), redeemed_count integer not null default 0 check (redeemed_count >= 0),
  active boolean not null default false, starts_at timestamptz, ends_at timestamptz, created_at timestamptz not null default now()
);
create table if not exists public.coupon_redemptions (
  id uuid primary key default gen_random_uuid(), coupon_id uuid not null references public.coupons(id), customer_id uuid not null references public.profiles(id), order_id uuid not null references public.orders(id), created_at timestamptz not null default now(), unique(coupon_id, customer_id), unique(order_id)
);
create table if not exists public.refunds (
  id uuid primary key default gen_random_uuid(), order_id uuid not null references public.orders(id), payment_id uuid references public.payments(id), amount_paise integer not null check (amount_paise > 0), reason text not null, status text not null default 'requested' check (status in ('requested','processing','succeeded','failed')), provider_ref text, created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create table if not exists public.reviews (
  id uuid primary key default gen_random_uuid(), customer_id uuid not null references public.profiles(id), product_id uuid not null references public.products(id), order_id uuid not null references public.orders(id), rating integer not null check (rating between 1 and 5), body text not null check (length(body) between 1 and 2000), verified boolean not null default false, published boolean not null default false, created_at timestamptz not null default now(), unique(customer_id, product_id, order_id)
);
create table if not exists public.notifications (
  id uuid primary key default gen_random_uuid(), customer_id uuid not null references public.profiles(id), channel text not null check (channel in ('web','sms','whatsapp','email')), template text not null, payload jsonb not null default '{}'::jsonb, status text not null default 'queued' check (status in ('queued','sent','failed')), provider_message_id text, created_at timestamptz not null default now(), sent_at timestamptz
);

alter table public.coupons enable row level security;
alter table public.coupon_redemptions enable row level security;
alter table public.refunds enable row level security;
alter table public.reviews enable row level security;
alter table public.notifications enable row level security;

drop policy if exists "published reviews are public" on public.reviews;
create policy "published reviews are public" on public.reviews for select to anon, authenticated using (published = true);
drop policy if exists "customers manage own reviews" on public.reviews;
create policy "customers manage own reviews" on public.reviews for insert to authenticated with check (customer_id = (select auth.uid()));
drop policy if exists "customers read own notifications" on public.notifications;
create policy "customers read own notifications" on public.notifications for select to authenticated using (customer_id = (select auth.uid()));
drop policy if exists "customers read own refunds" on public.refunds;
create policy "customers read own refunds" on public.refunds for select to authenticated using (exists(select 1 from public.orders o where o.id = order_id and o.customer_id = (select auth.uid())));
drop policy if exists "admins manage coupons" on public.coupons;
create policy "admins manage coupons" on public.coupons for all to authenticated using (public.has_role('super_admin') or public.has_role('owner') or public.has_role('admin')) with check (public.has_role('super_admin') or public.has_role('owner') or public.has_role('admin'));
drop policy if exists "admins manage refunds" on public.refunds;
create policy "admins manage refunds" on public.refunds for all to authenticated using (public.has_role('super_admin') or public.has_role('owner') or public.has_role('admin')) with check (public.has_role('super_admin') or public.has_role('owner') or public.has_role('admin'));
drop policy if exists "admins moderate reviews" on public.reviews;
create policy "admins moderate reviews" on public.reviews for update to authenticated using (public.has_role('super_admin') or public.has_role('owner') or public.has_role('admin')) with check (public.has_role('super_admin') or public.has_role('owner') or public.has_role('admin'));

create index if not exists coupons_active_window on public.coupons(active, starts_at, ends_at);
create index if not exists notifications_customer_created on public.notifications(customer_id, created_at desc);
create index if not exists reviews_product_published on public.reviews(product_id, published, created_at desc);

-- 1. Extend categories with metadata, image, sort order and archive state
alter table public.categories
  add column if not exists description jsonb not null default '{}'::jsonb,
  add column if not exists image_path text,
  add column if not exists sort_order integer not null default 0,
  add column if not exists archived boolean not null default false,
  add column if not exists created_at timestamptz not null default now(),
  add column if not exists updated_at timestamptz not null default now();

-- 2. Extend products with discount fields, archive state, and sort order
alter table public.products
  add column if not exists discount_percent integer not null default 0 check (discount_percent between 0 and 95),
  add column if not exists discount_paise integer not null default 0 check (discount_paise >= 0),
  add column if not exists archived boolean not null default false,
  add column if not exists sort_order integer not null default 0;

create index if not exists products_active_featured_idx
  on public.products (active, archived, featured desc, sort_order asc, created_at asc);

-- 3. Extend service_areas with delivery configuration fields
alter table public.service_areas
  add column if not exists city text not null default 'Kolkata',
  add column if not exists state text not null default 'West Bengal',
  add column if not exists country text not null default 'India',
  add column if not exists coverage text not null default 'localities' check (coverage in ('localities', 'full')),
  add column if not exists minimum_order_paise integer not null default 19900 check (minimum_order_paise >= 0),
  add column if not exists free_delivery_above_paise integer check (free_delivery_above_paise >= 0),
  add column if not exists cutoff_time text,
  add column if not exists window_start text,
  add column if not exists window_end text,
  add column if not exists notes text,
  add column if not exists archived boolean not null default false;

-- 4. Delivery localities, closures, and date-specific capacity overrides
create table if not exists public.service_area_localities (
  id uuid primary key default gen_random_uuid(),
  service_area_id uuid not null references public.service_areas(id) on delete cascade,
  name text not null,
  aliases text[] not null default '{}',
  active boolean not null default true,
  archived boolean not null default false,
  verified boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(service_area_id, name)
);

create table if not exists public.delivery_closures (
  id uuid primary key default gen_random_uuid(),
  service_area_id uuid references public.service_areas(id) on delete cascade,
  locality_id uuid references public.service_area_localities(id) on delete cascade,
  start_date date not null,
  end_date date not null,
  reason text not null,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  check (end_date >= start_date)
);

create table if not exists public.delivery_capacity_overrides (
  id uuid primary key default gen_random_uuid(),
  service_area_id uuid not null references public.service_areas(id) on delete cascade,
  override_date date not null,
  daily_limit integer not null check (daily_limit >= 0),
  created_at timestamptz not null default now(),
  unique(service_area_id, override_date)
);

-- 5. Promotional banners & homepage campaigns
create table if not exists public.banners (
  id uuid primary key default gen_random_uuid(),
  slug text unique not null,
  placement text not null default 'offer_banner' check (placement in ('hero', 'premium_section', 'offer_banner', 'promo_strip')),
  eyebrow text,
  title text not null,
  subtitle text,
  cta_label text,
  cta_href text,
  image_path text,
  active boolean not null default true,
  sort_order integer not null default 0,
  starts_at timestamptz,
  ends_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 6. Enable RLS on every public table (including tables missed in 0001)
alter table public.preparation_options enable row level security;
alter table public.product_preparation_options enable row level security;
alter table public.payment_webhook_events enable row level security;
alter table public.service_area_localities enable row level security;
alter table public.delivery_closures enable row level security;
alter table public.delivery_capacity_overrides enable row level security;
alter table public.banners enable row level security;

-- 7. Complete public read policies (active & published content only)
drop policy if exists "active catalog" on public.products;
create policy "active catalog" on public.products
  for select to anon, authenticated
  using (active = true and archived = false);

drop policy if exists "active categories" on public.categories;
create policy "active categories" on public.categories
  for select to anon, authenticated
  using (active = true and archived = false);

drop policy if exists "active service areas" on public.service_areas;
create policy "active service areas" on public.service_areas
  for select to anon, authenticated
  using (active = true and archived = false);

drop policy if exists "active preparation options" on public.preparation_options;
create policy "active preparation options" on public.preparation_options
  for select to anon, authenticated
  using (active = true);

drop policy if exists "public product preparation options" on public.product_preparation_options;
create policy "public product preparation options" on public.product_preparation_options
  for select to anon, authenticated
  using (exists (select 1 from public.products p where p.id = product_id and p.active = true and p.archived = false));

drop policy if exists "active localities public" on public.service_area_localities;
create policy "active localities public" on public.service_area_localities
  for select to anon, authenticated
  using (active = true and archived = false);

drop policy if exists "active closures public" on public.delivery_closures;
create policy "active closures public" on public.delivery_closures
  for select to anon, authenticated
  using (active = true);

drop policy if exists "capacity overrides public" on public.delivery_capacity_overrides;
create policy "capacity overrides public" on public.delivery_capacity_overrides
  for select to anon, authenticated
  using (true);

drop policy if exists "active banners public" on public.banners;
create policy "active banners public" on public.banners
  for select to anon, authenticated
  using (active = true and (starts_at is null or starts_at <= now()) and (ends_at is null or ends_at >= now()));

drop policy if exists "public storefront settings" on public.business_settings;
create policy "public storefront settings" on public.business_settings
  for select to anon, authenticated
  using (key in ('website_content', 'homepage_banners', 'operating_settings', 'payment_settings', 'feature_flags', 'delivery_schedule'));

-- 8. Customer profile update & order read/create safeguards
drop policy if exists "own profile update" on public.profiles;
create policy "own profile update" on public.profiles
  for update to authenticated
  using (id = (select auth.uid()))
  with check (id = (select auth.uid()));

-- 9. Fix Admin & Super Admin RLS parity across all operational tables
drop policy if exists "admins read audit" on public.audit_logs;
create policy "admins read audit" on public.audit_logs
  for select to authenticated
  using (public.has_role('super_admin') or public.has_role('owner'));

drop policy if exists "admins insert audit" on public.audit_logs;
create policy "admins insert audit" on public.audit_logs
  for insert to authenticated
  with check (public.has_role('super_admin') or public.has_role('owner') or public.has_role('admin') or public.has_role('operations_manager'));

drop policy if exists "admins manage settings" on public.business_settings;
create policy "admins manage settings" on public.business_settings
  for all to authenticated
  using (public.has_role('super_admin') or public.has_role('owner') or public.has_role('admin'))
  with check (public.has_role('super_admin') or public.has_role('owner') or public.has_role('admin'));

drop policy if exists "admins manage prices" on public.daily_prices;
create policy "admins manage prices" on public.daily_prices
  for all to authenticated
  using (public.has_role('super_admin') or public.has_role('owner') or public.has_role('admin'))
  with check (public.has_role('super_admin') or public.has_role('owner') or public.has_role('admin'));

drop policy if exists "admins manage inventory" on public.daily_inventory;
create policy "admins manage inventory" on public.daily_inventory
  for all to authenticated
  using (public.has_role('super_admin') or public.has_role('owner') or public.has_role('admin') or public.has_role('operations_manager'))
  with check (public.has_role('super_admin') or public.has_role('owner') or public.has_role('admin') or public.has_role('operations_manager'));

drop policy if exists "admins manage areas" on public.service_areas;
create policy "admins manage areas" on public.service_areas
  for all to authenticated
  using (public.has_role('super_admin') or public.has_role('owner') or public.has_role('admin') or public.has_role('operations_manager'))
  with check (public.has_role('super_admin') or public.has_role('owner') or public.has_role('admin') or public.has_role('operations_manager'));

drop policy if exists "admins manage localities" on public.service_area_localities;
create policy "admins manage localities" on public.service_area_localities
  for all to authenticated
  using (public.has_role('super_admin') or public.has_role('owner') or public.has_role('admin') or public.has_role('operations_manager'))
  with check (public.has_role('super_admin') or public.has_role('owner') or public.has_role('admin') or public.has_role('operations_manager'));

drop policy if exists "admins manage closures" on public.delivery_closures;
create policy "admins manage closures" on public.delivery_closures
  for all to authenticated
  using (public.has_role('super_admin') or public.has_role('owner') or public.has_role('admin') or public.has_role('operations_manager'))
  with check (public.has_role('super_admin') or public.has_role('owner') or public.has_role('admin') or public.has_role('operations_manager'));

drop policy if exists "admins manage capacity overrides" on public.delivery_capacity_overrides;
create policy "admins manage capacity overrides" on public.delivery_capacity_overrides
  for all to authenticated
  using (public.has_role('super_admin') or public.has_role('owner') or public.has_role('admin') or public.has_role('operations_manager'))
  with check (public.has_role('super_admin') or public.has_role('owner') or public.has_role('admin') or public.has_role('operations_manager'));

drop policy if exists "admins manage orders" on public.orders;
create policy "admins manage orders" on public.orders
  for update to authenticated
  using (public.has_role('super_admin') or public.has_role('owner') or public.has_role('admin') or public.has_role('operations_manager'))
  with check (public.has_role('super_admin') or public.has_role('owner') or public.has_role('admin') or public.has_role('operations_manager'));

drop policy if exists "admins manage order history" on public.order_status_history;
create policy "admins manage order history" on public.order_status_history
  for all to authenticated
  using (public.has_role('super_admin') or public.has_role('owner') or public.has_role('admin') or public.has_role('operations_manager'))
  with check (public.has_role('super_admin') or public.has_role('owner') or public.has_role('admin') or public.has_role('operations_manager'));

drop policy if exists "admins manage banners" on public.banners;
create policy "admins manage banners" on public.banners
  for all to authenticated
  using (public.has_role('super_admin') or public.has_role('owner') or public.has_role('admin'))
  with check (public.has_role('super_admin') or public.has_role('owner') or public.has_role('admin'));

drop policy if exists "admins manage notifications" on public.notifications;
create policy "admins manage notifications" on public.notifications
  for all to authenticated
  using (public.has_role('super_admin') or public.has_role('owner') or public.has_role('admin') or public.has_role('operations_manager'))
  with check (public.has_role('super_admin') or public.has_role('owner') or public.has_role('admin') or public.has_role('operations_manager'));

drop policy if exists "admins manage tickets" on public.support_tickets;
create policy "admins manage tickets" on public.support_tickets
  for all to authenticated
  using (public.has_role('super_admin') or public.has_role('owner') or public.has_role('admin') or public.has_role('operations_manager'))
  with check (public.has_role('super_admin') or public.has_role('owner') or public.has_role('admin') or public.has_role('operations_manager'));

drop policy if exists "admins manage preparations" on public.preparation_options;
create policy "admins manage preparations" on public.preparation_options
  for all to authenticated
  using (public.has_role('super_admin') or public.has_role('owner') or public.has_role('admin'))
  with check (public.has_role('super_admin') or public.has_role('owner') or public.has_role('admin'));

drop policy if exists "admins manage product preparations" on public.product_preparation_options;
create policy "admins manage product preparations" on public.product_preparation_options
  for all to authenticated
  using (public.has_role('super_admin') or public.has_role('owner') or public.has_role('admin'))
  with check (public.has_role('super_admin') or public.has_role('owner') or public.has_role('admin'));

drop policy if exists "super admin read all roles" on public.user_roles;
create policy "super admin read all roles" on public.user_roles
  for select to authenticated
  using (public.has_role('super_admin') or public.has_role('owner'));

-- 10. Storage bucket for product, category & banner images
insert into storage.buckets (id, name, public)
values ('product-images', 'product-images', true)
on conflict (id) do update set public = true;

drop policy if exists "Public read product images" on storage.objects;
create policy "Public read product images" on storage.objects
  for select to anon, authenticated
  using (bucket_id = 'product-images');

drop policy if exists "Admins upload product images" on storage.objects;
create policy "Admins upload product images" on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'product-images'
    and (public.has_role('super_admin') or public.has_role('owner') or public.has_role('admin'))
  );

drop policy if exists "Admins update product images" on storage.objects;
create policy "Admins update product images" on storage.objects
  for update to authenticated
  using (
    bucket_id = 'product-images'
    and (public.has_role('super_admin') or public.has_role('owner') or public.has_role('admin'))
  )
  with check (
    bucket_id = 'product-images'
    and (public.has_role('super_admin') or public.has_role('owner') or public.has_role('admin'))
  );

drop policy if exists "Admins delete product images" on storage.objects;
create policy "Admins delete product images" on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'product-images'
    and (public.has_role('super_admin') or public.has_role('owner') or public.has_role('admin'))
  );

-- 11. Seed canonical preparation options if absent (reference lookup only, no fake products)
insert into public.preparation_options (code, name, head_preference, active)
values
  ('whole', '{"en": "Whole Fish", "bn": "গোটা মাছ"}'::jsonb, 'included', true),
  ('cleaned_whole', '{"en": "Cleaned Fish", "bn": "পরিষ্কার করা"}'::jsonb, 'included', true),
  ('curry_cut', '{"en": "Curry Cut", "bn": "ঝোল কাট"}'::jsonb, 'optional', true),
  ('small_pieces', '{"en": "Fry Cut", "bn": "ভাজা কাট"}'::jsonb, 'removed', true),
  ('large_pieces', '{"en": "Large Pieces", "bn": "বড় টুকরো"}'::jsonb, 'optional', true)
on conflict (code) do nothing;

-- 12. Ensure Realtime publication includes storefront & dashboard tables
do $$
declare
  tbl text;
begin
  foreach tbl in array array[
    'products', 'product_variants', 'categories', 'daily_prices', 'daily_inventory',
    'orders', 'service_areas', 'business_settings', 'banners', 'coupons', 'reviews', 'notifications'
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

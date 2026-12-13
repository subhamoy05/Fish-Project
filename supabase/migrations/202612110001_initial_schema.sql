-- TazaMachh production foundation. Additive migration; it does not touch localStorage/demo data.
create extension if not exists pgcrypto;

create type public.app_role as enum ('owner','admin','delivery_staff','customer');
create type public.order_status as enum ('pending_payment','confirmed','procurement_pending','procured','preparing','packed','assigned','out_for_delivery','delivered','delivery_failed','cancelled');
create type public.payment_status as enum ('pending','authorized','paid','failed','expired','partially_refunded','refunded');

create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text,
  mobile_e164 text unique,
  mobile_verified_at timestamptz,
  preferred_language text not null default 'en' check (preferred_language in ('en','bn','hi')),
  created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create table public.user_roles (
  user_id uuid not null references public.profiles(id) on delete cascade,
  role public.app_role not null, primary key (user_id, role)
);
create table public.service_areas (
  id uuid primary key default gen_random_uuid(), name text not null, pin text not null unique,
  active boolean not null default true, delivery_fee_paise integer not null default 200 check (delivery_fee_paise >= 0),
  daily_capacity integer not null default 30 check (daily_capacity > 0), boundary jsonb,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create table public.customer_addresses (
  id uuid primary key default gen_random_uuid(), customer_id uuid not null references public.profiles(id) on delete cascade,
  label text not null, address_line text not null, locality text not null, pin text not null,
  latitude numeric(9,6), longitude numeric(9,6), service_area_id uuid references public.service_areas(id), is_default boolean not null default false,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create table public.categories (id uuid primary key default gen_random_uuid(), name jsonb not null, slug text unique not null, active boolean not null default true);
create table public.products (
  id uuid primary key default gen_random_uuid(), sku text unique not null, slug text unique not null, name jsonb not null,
  description jsonb not null default '{}'::jsonb, category_id uuid references public.categories(id), image_path text,
  active boolean not null default false, featured boolean not null default false, boneless_allowed boolean not null default false,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create table public.product_variants (
  id uuid primary key default gen_random_uuid(), product_id uuid not null references public.products(id) on delete cascade,
  grams integer not null check (grams > 0), purchase_price_paise integer check (purchase_price_paise >= 0), selling_price_paise integer check (selling_price_paise >= 0),
  available_quantity_grams integer not null default 0 check (available_quantity_grams >= 0), available_from date, active boolean not null default false, unique(product_id, grams)
);
create table public.preparation_options (
  id uuid primary key default gen_random_uuid(), code text unique not null, name jsonb not null, head_preference text, active boolean not null default true
);
create table public.product_preparation_options (product_id uuid references public.products(id) on delete cascade, preparation_option_id uuid references public.preparation_options(id) on delete cascade, primary key(product_id, preparation_option_id));

create table public.orders (
  id uuid primary key default gen_random_uuid(), reference text unique not null, customer_id uuid not null references public.profiles(id), address_id uuid not null references public.customer_addresses(id),
  service_area_id uuid not null references public.service_areas(id), delivery_date date not null, delivery_window tstzrange not null,
  status public.order_status not null default 'pending_payment', payment_status public.payment_status not null default 'pending',
  subtotal_paise integer not null check (subtotal_paise >= 0), discount_paise integer not null default 0 check (discount_paise >= 0), delivery_fee_paise integer not null default 0 check (delivery_fee_paise >= 0), total_paise integer not null check (total_paise >= 0),
  idempotency_key text not null, created_at timestamptz not null default now(), updated_at timestamptz not null default now(), unique(customer_id, idempotency_key)
);
create table public.order_items (
  id uuid primary key default gen_random_uuid(), order_id uuid not null references public.orders(id) on delete restrict, product_id uuid not null references public.products(id),
  variant_id uuid not null references public.product_variants(id), preparation jsonb not null, gross_grams integer not null check (gross_grams > 0), net_grams integer,
  unit_price_paise integer not null check (unit_price_paise >= 0), quantity integer not null check (quantity > 0), created_at timestamptz not null default now()
);
create table public.order_status_history (
  id uuid primary key default gen_random_uuid(), order_id uuid not null references public.orders(id) on delete cascade, from_status public.order_status, to_status public.order_status not null, actor_id uuid references public.profiles(id), note text, created_at timestamptz not null default now()
);
create table public.capacity_reservations (
  id uuid primary key default gen_random_uuid(), service_area_id uuid not null references public.service_areas(id), delivery_date date not null, order_id uuid references public.orders(id) on delete cascade,
  expires_at timestamptz, released_at timestamptz, created_at timestamptz not null default now()
);
create unique index capacity_one_order on public.capacity_reservations(order_id) where order_id is not null;
create index orders_customer_date on public.orders(customer_id, delivery_date desc);
create index orders_delivery_queue on public.orders(service_area_id, delivery_date, status);
create index addresses_customer on public.customer_addresses(customer_id);

create table public.payments (id uuid primary key default gen_random_uuid(), order_id uuid not null references public.orders on delete restrict, provider text not null, provider_order_id text, provider_payment_id text, amount_paise integer not null, status public.payment_status not null default 'pending', created_at timestamptz not null default now(), updated_at timestamptz not null default now());
create table public.payment_webhook_events (id uuid primary key default gen_random_uuid(), provider text not null, event_id text unique not null, payload jsonb not null, processed_at timestamptz, created_at timestamptz not null default now());
create table public.delivery_assignments (id uuid primary key default gen_random_uuid(), order_id uuid unique not null references public.orders on delete restrict, rider_id uuid not null references public.profiles, assigned_by uuid references public.profiles, sequence_no integer, started_at timestamptz, completed_at timestamptz, created_at timestamptz not null default now());
create table public.rider_locations (id uuid primary key default gen_random_uuid(), assignment_id uuid not null references public.delivery_assignments on delete cascade, rider_id uuid not null references public.profiles, latitude numeric(9,6) not null, longitude numeric(9,6) not null, recorded_at timestamptz not null default now());
create table public.delivery_proofs (id uuid primary key default gen_random_uuid(), order_id uuid unique not null references public.orders on delete restrict, photo_path text, otp_verified_at timestamptz, captured_by uuid references public.profiles, created_at timestamptz not null default now());
create table public.wallet_ledger (id uuid primary key default gen_random_uuid(), customer_id uuid not null references public.profiles, order_id uuid references public.orders, kind text not null, amount_paise integer not null, expires_at timestamptz, created_at timestamptz not null default now());
create table public.support_tickets (id uuid primary key default gen_random_uuid(), customer_id uuid not null references public.profiles, order_id uuid references public.orders, subject text not null, category text not null, status text not null default 'open', priority text not null default 'normal', created_at timestamptz not null default now(), updated_at timestamptz not null default now());
create table public.audit_logs (id uuid primary key default gen_random_uuid(), actor_id uuid references public.profiles, action text not null, entity text not null, entity_id uuid, metadata jsonb not null default '{}'::jsonb, created_at timestamptz not null default now());
create table public.business_settings (key text primary key, value jsonb not null, updated_by uuid references public.profiles, updated_at timestamptz not null default now());

alter table public.profiles enable row level security; alter table public.user_roles enable row level security; alter table public.customer_addresses enable row level security; alter table public.orders enable row level security; alter table public.order_items enable row level security; alter table public.order_status_history enable row level security; alter table public.capacity_reservations enable row level security; alter table public.payments enable row level security; alter table public.delivery_assignments enable row level security; alter table public.rider_locations enable row level security; alter table public.delivery_proofs enable row level security; alter table public.wallet_ledger enable row level security; alter table public.support_tickets enable row level security; alter table public.audit_logs enable row level security; alter table public.business_settings enable row level security;

create or replace function public.has_role(required_role public.app_role) returns boolean language sql stable security definer set search_path = public as $$ select exists(select 1 from public.user_roles where user_id = auth.uid() and role = required_role) $$;
create policy "own profile" on public.profiles for select using (id = auth.uid());
create policy "own addresses" on public.customer_addresses for all using (customer_id = auth.uid()) with check (customer_id = auth.uid());
create policy "own orders" on public.orders for select using (customer_id = auth.uid());
create policy "own order items" on public.order_items for select using (exists(select 1 from public.orders o where o.id = order_id and o.customer_id = auth.uid()));
create policy "own order history" on public.order_status_history for select using (exists(select 1 from public.orders o where o.id = order_id and o.customer_id = auth.uid()));
create policy "own wallet" on public.wallet_ledger for select using (customer_id = auth.uid());
create policy "own tickets" on public.support_tickets for all using (customer_id = auth.uid()) with check (customer_id = auth.uid());
create policy "rider assignments" on public.delivery_assignments for select using (rider_id = auth.uid());
create policy "rider locations" on public.rider_locations for all using (rider_id = auth.uid()) with check (rider_id = auth.uid());
create policy "rider proofs" on public.delivery_proofs for insert with check (captured_by = auth.uid());
create policy "staff orders" on public.orders for select using (exists(select 1 from public.delivery_assignments d where d.order_id = id and d.rider_id = auth.uid()));
create policy "admins read audit" on public.audit_logs for select using (public.has_role('owner') or public.has_role('admin'));
create policy "admins manage settings" on public.business_settings for all using (public.has_role('owner') or public.has_role('admin')) with check (public.has_role('owner') or public.has_role('admin'));

-- Public catalog/service-area reads are intentionally limited to active records.
alter table public.products enable row level security; alter table public.product_variants enable row level security; alter table public.categories enable row level security; alter table public.service_areas enable row level security;
create policy "active catalog" on public.products for select using (active = true);
create policy "active variants" on public.product_variants for select using (active = true);
create policy "active categories" on public.categories for select using (active = true);
create policy "active service areas" on public.service_areas for select using (active = true);

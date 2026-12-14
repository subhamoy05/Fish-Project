-- Extended fish catalog, multi-category collections, preparation charges, suppliers, stock movements, price history, and combos.
-- Additive and idempotent. Safe to run after 202612140005_complete_platform_sync.sql.

-- 1. Suppliers (private to Admin & Super Admin)
create table if not exists public.suppliers (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  contact_person text,
  phone text,
  location text,
  notes text,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.suppliers enable row level security;
drop policy if exists "admins manage suppliers" on public.suppliers;
create policy "admins manage suppliers" on public.suppliers
  for all to authenticated
  using (public.has_role('super_admin') or public.has_role('owner') or public.has_role('admin'))
  with check (public.has_role('super_admin') or public.has_role('owner') or public.has_role('admin'));

-- 2. Extend products with full e-commerce, SEO, merchandising, and private supplier metadata
alter table public.products
  add column if not exists short_description text not null default '',
  add column if not exists regular_price_paise integer check (regular_price_paise >= 0),
  add column if not exists min_order_grams integer not null default 250 check (min_order_grams > 0),
  add column if not exists max_order_grams integer not null default 10000 check (max_order_grams >= min_order_grams),
  add column if not exists fish_source text not null default '',
  add column if not exists storage_instructions text not null default '',
  add column if not exists allergen_info text not null default '',
  add column if not exists best_seller boolean not null default false,
  add column if not exists new_arrival boolean not null default false,
  add column if not exists premium boolean not null default false,
  add column if not exists weight_basis text not null default 'pre_cleaning' check (weight_basis in ('pre_cleaning', 'cleaned')),
  add column if not exists seo_title text not null default '',
  add column if not exists seo_description text not null default '',
  add column if not exists supplier_id uuid references public.suppliers(id) on delete set null;

-- 3. Multi-category membership (product_categories)
create table if not exists public.product_categories (
  product_id uuid not null references public.products(id) on delete cascade,
  category_id uuid not null references public.categories(id) on delete cascade,
  primary key (product_id, category_id)
);

alter table public.product_categories enable row level security;
drop policy if exists "public read product categories" on public.product_categories;
create policy "public read product categories" on public.product_categories
  for select to anon, authenticated
  using (exists (select 1 from public.products p where p.id = product_id and p.active = true and p.archived = false));
drop policy if exists "admins manage product categories" on public.product_categories;
create policy "admins manage product categories" on public.product_categories
  for all to authenticated
  using (public.has_role('super_admin') or public.has_role('owner') or public.has_role('admin'))
  with check (public.has_role('super_admin') or public.has_role('owner') or public.has_role('admin'));

-- 4. Extend preparation_options & product_preparation_options with charges & instructions
alter table public.preparation_options
  add column if not exists charge_type text not null default 'free' check (charge_type in ('free', 'fixed', 'per_kg')),
  add column if not exists charge_paise integer not null default 0 check (charge_paise >= 0),
  add column if not exists instructions text not null default '';

alter table public.product_preparation_options
  add column if not exists is_default boolean not null default false,
  add column if not exists custom_charge_paise integer check (custom_charge_paise >= 0);

-- 5. Extend daily_inventory with damaged and wasted stock tracking
alter table public.daily_inventory
  add column if not exists damaged_grams integer not null default 0 check (damaged_grams >= 0),
  add column if not exists wasted_grams integer not null default 0 check (wasted_grams >= 0);

-- 6. Stock movements & product price history (private to staff)
create table if not exists public.stock_movements (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products(id) on delete cascade,
  variant_id uuid references public.product_variants(id) on delete set null,
  movement_type text not null check (movement_type in ('received', 'reserved', 'sold', 'damaged', 'wasted', 'adjusted', 'restored')),
  quantity_grams integer not null,
  previous_grams integer not null default 0,
  new_grams integer not null default 0,
  reason text not null default '',
  actor_id uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);

create index if not exists stock_movements_product_idx on public.stock_movements(product_id, created_at desc);

alter table public.stock_movements enable row level security;
drop policy if exists "admins read stock movements" on public.stock_movements;
create policy "admins read stock movements" on public.stock_movements
  for select to authenticated
  using (public.has_role('super_admin') or public.has_role('owner') or public.has_role('admin') or public.has_role('operations_manager'));
drop policy if exists "admins insert stock movements" on public.stock_movements;
create policy "admins insert stock movements" on public.stock_movements
  for insert to authenticated
  with check (public.has_role('super_admin') or public.has_role('owner') or public.has_role('admin') or public.has_role('operations_manager'));

create table if not exists public.product_price_history (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products(id) on delete cascade,
  purchase_price_paise integer not null default 0,
  regular_price_paise integer not null default 0,
  selling_price_paise integer not null default 0,
  discount_percent integer not null default 0,
  actor_id uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);

create index if not exists product_price_history_idx on public.product_price_history(product_id, created_at desc);

alter table public.product_price_history enable row level security;
drop policy if exists "admins manage price history" on public.product_price_history;
create policy "admins manage price history" on public.product_price_history
  for all to authenticated
  using (public.has_role('super_admin') or public.has_role('owner') or public.has_role('admin'))
  with check (public.has_role('super_admin') or public.has_role('owner') or public.has_role('admin'));

-- 7. Combo products & combo items
create table if not exists public.combo_products (
  id uuid primary key default gen_random_uuid(),
  slug text unique not null,
  name jsonb not null,
  description jsonb not null default '{}'::jsonb,
  image_path text,
  regular_price_paise integer not null default 0 check (regular_price_paise >= 0),
  selling_price_paise integer not null default 0 check (selling_price_paise >= 0),
  discount_percent integer not null default 0 check (discount_percent between 0 and 95),
  active boolean not null default false,
  featured boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.combo_items (
  id uuid primary key default gen_random_uuid(),
  combo_id uuid not null references public.combo_products(id) on delete cascade,
  product_id uuid not null references public.products(id) on delete restrict,
  grams integer not null default 500 check (grams > 0),
  quantity integer not null default 1 check (quantity > 0)
);

alter table public.combo_products enable row level security;
alter table public.combo_items enable row level security;

drop policy if exists "public read active combos" on public.combo_products;
create policy "public read active combos" on public.combo_products
  for select to anon, authenticated
  using (active = true);
drop policy if exists "admins manage combos" on public.combo_products;
create policy "admins manage combos" on public.combo_products
  for all to authenticated
  using (public.has_role('super_admin') or public.has_role('owner') or public.has_role('admin'))
  with check (public.has_role('super_admin') or public.has_role('owner') or public.has_role('admin'));

drop policy if exists "public read active combo items" on public.combo_items;
create policy "public read active combo items" on public.combo_items
  for select to anon, authenticated
  using (exists (select 1 from public.combo_products c where c.id = combo_id and c.active = true));
drop policy if exists "admins manage combo items" on public.combo_items;
create policy "admins manage combo items" on public.combo_items
  for all to authenticated
  using (public.has_role('super_admin') or public.has_role('owner') or public.has_role('admin'))
  with check (public.has_role('super_admin') or public.has_role('owner') or public.has_role('admin'));

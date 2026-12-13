-- Phase 2: catalog pricing, inventory and auth profile bootstrap.
create table public.daily_prices (
  id uuid primary key default gen_random_uuid(), product_id uuid not null references public.products(id) on delete restrict,
  effective_date date not null, purchase_price_paise integer not null check (purchase_price_paise >= 0), selling_price_paise integer not null check (selling_price_paise >= 0),
  created_by uuid references public.profiles(id), created_at timestamptz not null default now(), unique(product_id, effective_date)
);
create table public.daily_inventory (
  id uuid primary key default gen_random_uuid(), variant_id uuid not null references public.product_variants(id) on delete restrict,
  inventory_date date not null, received_grams integer not null default 0 check (received_grams >= 0), reserved_grams integer not null default 0 check (reserved_grams >= 0), sold_grams integer not null default 0 check (sold_grams >= 0),
  unique(variant_id, inventory_date), check (reserved_grams + sold_grams <= received_grams)
);
create index daily_prices_lookup on public.daily_prices(product_id, effective_date desc);
create index inventory_date_lookup on public.daily_inventory(inventory_date, variant_id);
alter table public.daily_prices enable row level security;
alter table public.daily_inventory enable row level security;
create policy "current prices are public" on public.daily_prices for select using (effective_date <= current_date);
create policy "current inventory is public" on public.daily_inventory for select using (inventory_date >= current_date);
create policy "admins manage prices" on public.daily_prices for all using (public.has_role('owner') or public.has_role('admin')) with check (public.has_role('owner') or public.has_role('admin'));
create policy "admins manage inventory" on public.daily_inventory for all using (public.has_role('owner') or public.has_role('admin')) with check (public.has_role('owner') or public.has_role('admin'));

-- Create a profile on signup; phone verification is completed by the OTP provider/auth flow.
create or replace function public.handle_new_user() returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, full_name, mobile_e164) values (new.id, new.raw_user_meta_data->>'full_name', nullif(new.raw_user_meta_data->>'mobile_e164','')) on conflict (id) do nothing;
  insert into public.user_roles (user_id, role) values (new.id, 'customer') on conflict do nothing;
  return new;
end; $$;
drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users for each row execute procedure public.handle_new_user();

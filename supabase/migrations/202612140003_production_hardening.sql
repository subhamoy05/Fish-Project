-- Production hardening. Apply only to the isolated production Supabase project.
alter type public.app_role add value if not exists 'operations_manager';
alter type public.app_role add value if not exists 'super_admin';

revoke execute on function public.has_role(public.app_role) from public, anon, authenticated;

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

create policy "published reviews are public" on public.reviews for select to anon, authenticated using (published = true);
create policy "customers manage own reviews" on public.reviews for insert to authenticated with check (customer_id = auth.uid());
create policy "customers read own notifications" on public.notifications for select to authenticated using (customer_id = auth.uid());
create policy "customers read own refunds" on public.refunds for select to authenticated using (exists(select 1 from public.orders o where o.id = order_id and o.customer_id = auth.uid()));
create policy "admins manage coupons" on public.coupons for all to authenticated using (public.has_role('super_admin') or public.has_role('owner') or public.has_role('admin')) with check (public.has_role('super_admin') or public.has_role('owner') or public.has_role('admin'));
create policy "admins manage refunds" on public.refunds for all to authenticated using (public.has_role('super_admin') or public.has_role('owner') or public.has_role('admin')) with check (public.has_role('super_admin') or public.has_role('owner') or public.has_role('admin'));
create policy "admins moderate reviews" on public.reviews for update to authenticated using (public.has_role('super_admin') or public.has_role('owner') or public.has_role('admin')) with check (public.has_role('super_admin') or public.has_role('owner') or public.has_role('admin'));

create index if not exists coupons_active_window on public.coupons(active, starts_at, ends_at);
create index if not exists notifications_customer_created on public.notifications(customer_id, created_at desc);
create index if not exists reviews_product_published on public.reviews(product_id, published, created_at desc);

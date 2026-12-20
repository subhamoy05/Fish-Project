-- Existing RLS policies (including storage) use this predicate. Keep legacy
-- assignments for history but never grant privileges through retired roles.
begin;
create or replace function public.has_role(required_role public.app_role)
returns boolean language sql stable security definer set search_path = '' as $$
  select (select auth.uid()) is not null
    and required_role::text in ('admin', 'super_admin', 'delivery_staff', 'customer')
    and exists (
      select 1 from public.user_roles r
      where r.user_id = (select auth.uid()) and r.role = required_role
    )
$$;
revoke execute on function public.has_role(public.app_role) from public, anon;
grant execute on function public.has_role(public.app_role) to authenticated, service_role;

alter table public.user_roles enable row level security;
alter table public.audit_logs enable row level security;
drop policy if exists "admins insert audit" on public.audit_logs;
drop policy if exists "admins read audit" on public.audit_logs;
create policy "admins read audit" on public.audit_logs for select to authenticated
  using ((select public.has_role('super_admin')));

-- All privileged mutations go through the audited server API. Keep SELECT
-- grants and policies for realtime updates and customer reads.
revoke insert, update, delete, truncate on
  public.user_roles, public.audit_logs, public.business_settings,
  public.products, public.categories, public.product_variants,
  public.daily_inventory, public.daily_prices, public.orders
from public, anon, authenticated;
commit;

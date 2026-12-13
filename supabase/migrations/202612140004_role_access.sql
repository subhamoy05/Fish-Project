alter type public.app_role add value if not exists 'operations_manager';
alter type public.app_role add value if not exists 'super_admin';
grant execute on function public.has_role(public.app_role) to authenticated;

-- Allow an authenticated user to read only their own role rows.
-- This is required for the post-login authorization check; RLS remains enabled.
drop policy if exists "own roles" on public.user_roles;
create policy "own roles" on public.user_roles
  for select to authenticated
  using (user_id = (select auth.uid()));

create index if not exists user_roles_user_id_role_idx
  on public.user_roles(user_id, role);

-- Admin reads and writes are still RLS-protected and require an assigned role.
create policy "admins read profiles" on public.profiles for select to authenticated
  using (public.has_role('super_admin') or public.has_role('owner') or public.has_role('admin') or public.has_role('operations_manager'));
create policy "admins read products" on public.products for select to authenticated
  using (public.has_role('super_admin') or public.has_role('owner') or public.has_role('admin'));
create policy "admins manage products" on public.products for all to authenticated
  using (public.has_role('super_admin') or public.has_role('owner') or public.has_role('admin'))
  with check (public.has_role('super_admin') or public.has_role('owner') or public.has_role('admin'));
create policy "admins read variants" on public.product_variants for select to authenticated
  using (public.has_role('super_admin') or public.has_role('owner') or public.has_role('admin'));
create policy "admins manage variants" on public.product_variants for all to authenticated
  using (public.has_role('super_admin') or public.has_role('owner') or public.has_role('admin'))
  with check (public.has_role('super_admin') or public.has_role('owner') or public.has_role('admin'));
create policy "admins manage categories" on public.categories for all to authenticated
  using (public.has_role('super_admin') or public.has_role('owner') or public.has_role('admin'))
  with check (public.has_role('super_admin') or public.has_role('owner') or public.has_role('admin'));
create policy "admins read orders" on public.orders for select to authenticated
  using (public.has_role('super_admin') or public.has_role('owner') or public.has_role('admin') or public.has_role('operations_manager'));
create policy "admins read order items" on public.order_items for select to authenticated
  using (public.has_role('super_admin') or public.has_role('owner') or public.has_role('admin') or public.has_role('operations_manager'));
create policy "admins read payments" on public.payments for select to authenticated
  using (public.has_role('super_admin') or public.has_role('owner') or public.has_role('admin'));
create policy "admins read inventory" on public.daily_inventory for select to authenticated
  using (public.has_role('super_admin') or public.has_role('owner') or public.has_role('admin') or public.has_role('operations_manager'));
create policy "admins read areas" on public.service_areas for select to authenticated
  using (public.has_role('super_admin') or public.has_role('owner') or public.has_role('admin') or public.has_role('operations_manager'));

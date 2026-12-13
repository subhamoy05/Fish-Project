alter type public.app_role add value if not exists 'operations_manager';
alter type public.app_role add value if not exists 'super_admin';

-- Allow an authenticated user to read only their own role rows.
-- This is required for the post-login authorization check; RLS remains enabled.
drop policy if exists "own roles" on public.user_roles;
create policy "own roles" on public.user_roles
  for select to authenticated
  using (user_id = (select auth.uid()));

create index if not exists user_roles_user_id_role_idx
  on public.user_roles(user_id, role);

-- Explicit, audited administrator linking for legacy records. No records are
-- deleted or automatically activated. Apply after the existing handover schema.
create or replace function public.link_delivery_identity(
  actor uuid, partner_id uuid, identity_id uuid
) returns void language plpgsql security definer
set search_path = pg_catalog, public, auth as $$
declare
  p public.delivery_partners%rowtype;
  u auth.users%rowtype;
begin
  if not exists (
    select 1 from public.user_roles r join public.profiles f on f.id = r.user_id
    where r.user_id = actor and r.role::text in ('admin','super_admin')
      and f.status = 'active'
  ) then raise exception 'Administrator required'; end if;
  select * into strict p from public.delivery_partners where id = partner_id for update;
  select * into strict u from auth.users where id = identity_id;
  if not p.is_active or p.user_id is not null or u.email_confirmed_at is null
    or u.email is null or u.deleted_at is not null
    or (u.banned_until is not null and u.banned_until > now())
    or not exists (select 1 from public.profiles where id = identity_id and status = 'active')
    or (nullif(btrim(p.invite_email),'') is not null
      and lower(btrim(p.invite_email)) <> lower(btrim(u.email)))
  then raise exception 'Identity or partner is not eligible'; end if;
  -- The existing unique constraint on user_id prevents concurrent duplicate links.
  update public.delivery_partners set user_id = identity_id,
    invite_email = lower(btrim(u.email)) where id = partner_id;
  insert into public.user_roles(user_id, role) values(identity_id, 'delivery_staff')
    on conflict (user_id, role) do nothing;
end $$;
revoke all on function public.link_delivery_identity(uuid,uuid,uuid) from public, anon, authenticated;
grant execute on function public.link_delivery_identity(uuid,uuid,uuid) to service_role;

-- Match the server's verified identity requirement in RLS role checks.
create or replace function public.has_role(required_role public.app_role)
returns boolean language sql stable security definer set search_path = '' as $$
  select delivery_private.enabled(auth.uid(), required_role::text = 'delivery_staff')
    and exists (select 1 from public.profiles where id = auth.uid() and status::text <> 'deleted')
    and required_role::text in ('admin','super_admin','customer','delivery_staff')
    and exists (select 1 from public.user_roles where user_id = auth.uid() and role = required_role)
    and (required_role::text <> 'delivery_staff' or exists (
      select 1 from public.delivery_partners where user_id = auth.uid() and is_active
    ))
$$;
revoke execute on function public.has_role(public.app_role) from public, anon;
grant execute on function public.has_role(public.app_role) to authenticated, service_role;

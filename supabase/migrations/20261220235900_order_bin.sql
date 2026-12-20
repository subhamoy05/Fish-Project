begin;
alter table public.orders
  add column if not exists deleted_at timestamptz,
  add column if not exists deleted_by uuid,
  add column if not exists purge_after timestamptz;
create index if not exists orders_bin_date on public.orders(deleted_at desc, id) where deleted_at is not null;
create index if not exists payments_bin_order_idx on public.payments(order_id);
create index if not exists refunds_bin_order_idx on public.refunds(order_id);
create index if not exists orders_history_date_idx on public.orders(created_at desc, id);
alter table public.orders enable row level security;
revoke update, delete on public.orders from public, anon, authenticated;
create policy order_bin_no_direct_delete on public.orders as restrictive
  for delete to anon, authenticated using (false);
create policy order_bin_no_direct_update on public.orders as restrictive
  for update to anon, authenticated using (false) with check (false);

-- PostgREST computed field shared with the locked mutation below.
create function public.order_can_archive(o public.orders) returns boolean
language sql stable security invoker set search_path = '' as $$
  select (o.status::text in ('delivered','cancelled','refunded')
    or (o.status::text = 'delivery_failed' and o.payment_status::text = 'refunded'))
    and o.payment_status::text in ('paid','failed','expired','refunded')
    and coalesce(o.refund_status,'none') in ('none','completed')
    and not exists (select from public.payments where order_id=o.id and status::text in ('pending','authorized','partially_refunded'))
    and not exists (select from public.refunds where order_id=o.id and status not in ('succeeded','failed'))
    and not exists (select from public.refund_transactions where order_id=o.id and refund_status not in ('none','completed'))
$$;

create function public.manage_order_bin(p_actor uuid, p_ids uuid[], p_action text, p_confirmation text)
returns integer language plpgsql security invoker set search_path = '' as $$
declare
  o public.orders;
  fk record;
  linked boolean;
  n integer := 0;
  is_super boolean;
begin
  if p_action is null or p_action not in ('delete','restore','purge')
     or coalesce(cardinality(p_ids),0) not between 1 and 50 then
    raise exception 'Invalid request';
  end if;
  select bool_or(r.role::text='super_admin') into is_super
  from public.user_roles r join public.profiles p on p.id=r.user_id
  where r.user_id=p_actor and r.role::text in ('admin','super_admin') and p.status is distinct from 'suspended';
  if is_super is null or (not is_super and (p_action='purge' or (p_action='delete' and cardinality(p_ids)>1))) then
    raise exception 'Forbidden';
  end if;
  if p_action='purge' and (p_confirmation is distinct from 'DELETE' or cardinality(p_ids)<>1) then
    raise exception 'Confirmation required';
  end if;
  for o in select * from public.orders where id=any(p_ids) order by id for update loop
    if (p_action='delete') <> (o.deleted_at is null) then raise exception 'Order changed'; end if;
    if p_action <> 'restore' then
      perform 1 from public.payments where order_id=o.id for update;
      perform 1 from public.refunds where order_id=o.id for update;
      perform 1 from public.refund_transactions where order_id=o.id for update;
      if public.order_can_archive(o) is not true then raise exception 'Order is not eligible'; end if;
    end if;
    if p_action='purge' then
      -- Only retention-cleared abandoned cancellations can be removed.
      if o.purge_after is null or o.purge_after>now() or o.status::text<>'cancelled'
        or o.payment_status::text not in ('failed','expired') or coalesce(o.refund_amount_paise,0)<>0 then
        raise exception 'Retention hold';
      end if;
      -- Refuse even SET NULL and CASCADE dependencies. Fail closed on unfamiliar keys.
      for fk in
        select c.conrelid::regclass as relation, a.attname, cardinality(c.conkey) as width, b.attname as target
        from pg_catalog.pg_constraint c
        join pg_catalog.pg_attribute a on a.attrelid=c.conrelid and a.attnum=c.conkey[1]
        join pg_catalog.pg_attribute b on b.attrelid=c.confrelid and b.attnum=c.confkey[1]
        where c.contype='f' and c.confrelid='public.orders'::regclass
      loop
        if fk.width<>1 or fk.target<>'id' then raise exception 'Dependent records'; end if;
        execute format('select exists(select from %s where %I=$1)',fk.relation,fk.attname) into linked using o.id;
        if linked then raise exception 'Dependent records'; end if;
      end loop;
      delete from public.orders where id=o.id;
    elsif p_action='restore' then
      update public.orders set deleted_at=null,deleted_by=null,purge_after=null where id=o.id;
    else
      update public.orders set deleted_at=now(),deleted_by=p_actor,purge_after=null where id=o.id;
    end if;
    if not found then raise exception 'Order changed'; end if;
    insert into public.audit_logs(actor_id,action,entity,entity_id,metadata)
      values(p_actor,'order.'||p_action,'orders',o.id,jsonb_build_object('reference',o.reference,'status',o.status,'deleted_at',o.deleted_at));
    n := n+1;
  end loop;
  if n<>cardinality(p_ids) then raise exception 'Order changed'; end if;
  return n;
end $$;
revoke execute on function public.order_can_archive(public.orders), public.manage_order_bin(uuid,uuid[],text,text) from public,anon,authenticated;
grant execute on function public.order_can_archive(public.orders), public.manage_order_bin(uuid,uuid[],text,text) to service_role;
notify pgrst,'reload schema';
commit;

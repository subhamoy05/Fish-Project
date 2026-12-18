alter table public.customer_addresses add column if not exists confirmed_locality_key text;
drop policy if exists "staff orders" on public.orders;
drop policy if exists "rider assignments" on public.delivery_assignments;
-- Assigned orders are projected through the partner API after checking active membership.
create or replace function public.keep_delivery_destination() returns trigger
language plpgsql security invoker set search_path='' as $$
begin
  if old.delivery_address_snapshot is not null and
    (old.delivery_address_snapshot,old.delivery_latitude,old.delivery_longitude,old.delivery_pincode,old.service_area_id)
    is distinct from
    (new.delivery_address_snapshot,new.delivery_latitude,new.delivery_longitude,new.delivery_pincode,new.service_area_id) then
    raise exception 'Confirmed delivery destinations are immutable';
  end if;
  return new;
end $$;
drop trigger if exists preserve_delivery_destination on public.orders;
create trigger preserve_delivery_destination before update on public.orders for each row execute function public.keep_delivery_destination();
-- Only the authenticated application server dispatches and advances orders.
drop policy if exists delivery_assignments_partner_update on public.delivery_assignments;
revoke insert, update, delete on public.delivery_assignments, public.delivery_partners from anon, authenticated;

create or replace function public.dispatch_delivery(
  target_order uuid, target_partner uuid, actor uuid, next_step text, notes text default null
) returns void language plpgsql security invoker set search_path = '' as $$
declare
  current_order public.orders%rowtype;
  partner public.delivery_partners%rowtype;
  next_status public.order_status;
begin
  select * into strict current_order from public.orders where id = target_order for update;
  select * into strict partner from public.delivery_partners where id = target_partner and is_active and user_id is not null for share;
  if next_step = 'Assigned' then
    if current_order.status not in ('packed','assigned') or
      (cardinality(partner.assigned_zone_ids) > 0 and not (current_order.service_area_id::text = any(partner.assigned_zone_ids))) then
      raise exception 'Order or delivery zone is unavailable for assignment';
    end if;
    next_status := 'assigned';
    insert into public.delivery_assignments(order_id,rider_id,delivery_partner_id,assigned_by,assigned_at,status)
      values(target_order,partner.user_id,partner.id,actor,now(),next_step)
      on conflict(order_id) do update set rider_id=excluded.rider_id,delivery_partner_id=excluded.delivery_partner_id,
        assigned_by=actor,assigned_at=now(),status=next_step,started_at=null,completed_at=null,delivered_at=null,failure_reason=null;
  else
    if partner.user_id <> actor or current_order.delivery_partner_id is distinct from target_partner then raise exception 'Assignment unavailable'; end if;
    if next_step='Out for Delivery' and current_order.status='assigned' then next_status := 'out_for_delivery';
    elsif next_step='Delivered' and current_order.status='out_for_delivery' then next_status := 'delivered';
    elsif next_step='Delivery Failed' and current_order.status in ('assigned','out_for_delivery') and length(trim(notes)) > 0 then next_status := 'delivery_failed';
    elsif next_step='Rescheduled' and current_order.status in ('assigned','out_for_delivery') then next_status := 'assigned';
    else raise exception 'Invalid delivery transition'; end if;
    update public.delivery_assignments set status=next_step,delivery_notes=notes,
      started_at=case when next_status='out_for_delivery' then now() else started_at end,
      completed_at=case when next_status='delivered' then now() else completed_at end,
      delivered_at=case when next_status='delivered' then now() else delivered_at end,
      failure_reason=case when next_status='delivery_failed' then notes end
      where order_id=target_order and delivery_partner_id=target_partner;
    if not found then raise exception 'Assignment unavailable'; end if;
  end if;
  update public.orders set delivery_partner_id=target_partner,delivery_status=next_step,status=next_status,updated_at=now() where id=target_order;
  insert into public.order_status_history(order_id,from_status,to_status,actor_id,note)
    values(target_order,current_order.status,next_status,actor,coalesce(notes,next_step));
end $$;
revoke all on function public.dispatch_delivery(uuid,uuid,uuid,text,text) from public,anon,authenticated;
grant execute on function public.dispatch_delivery(uuid,uuid,uuid,text,text) to service_role;

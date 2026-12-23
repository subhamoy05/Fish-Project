-- Apply after checkout migration. No production deployment is performed by the app.
alter function public.cancel_checkout(text,text,uuid,uuid,text,text,text,integer,text,text,text)
  rename to cancel_checkout_internal;
revoke execute on function public.cancel_checkout_internal(text,text,uuid,uuid,text,text,text,integer,text,text,text)
  from public,anon,authenticated;
grant execute on function public.cancel_checkout_internal(text,text,uuid,uuid,text,text,text,integer,text,text,text) to service_role;

create function public.cancel_checkout(
  expected_status text, expected_payment text, p_order_id uuid, p_actor_id uuid,
  p_reason text, p_note text default null, p_refund_status text default 'none',
  p_refund_amount_paise integer default 0, p_actor_role text default 'customer',
  p_internal_admin_note text default null, p_idempotency_key text default null
) returns jsonb language plpgsql security invoker set search_path=pg_catalog,public as $$
declare o public.orders%rowtype; result jsonb; r record;
begin
  select * into o from public.orders where id=p_order_id for update;
  if not found then raise exception 'Order not found'; end if;
  if p_actor_role='customer' then
    if o.customer_id is distinct from p_actor_id or o.status::text not in ('pending_payment','confirmed')
      or o.delivery_date is null or clock_timestamp() >= (o.delivery_date::timestamp at time zone 'Asia/Kolkata')
    then raise exception 'Online cancellation window closed or order ineligible'; end if;
  elsif p_actor_role in ('admin','super_admin') then
    if not exists(select 1 from public.user_roles where user_id=p_actor_id and role::text=p_actor_role)
    then raise exception 'Cancellation denied'; end if;
  else raise exception 'Cancellation denied'; end if;
  if o.status::text in ('delivered','cancelled') then raise exception 'Cancellation denied'; end if;
  if nullif(trim(p_reason),'') is null then raise exception 'Reason required'; end if;
  -- Verify collected funds under the same order lock. COD pending has no refund.
  select * into r from public.payments where order_id=o.id and status='paid'
    order by created_at desc limit 1;
  if o.payment_status='paid' and (r.id is null or r.amount_paise < o.total_paise) then
    raise exception 'Collected payment requires review';
  end if;
  if o.payment_status='paid' and exists(select 1 from public.refund_transactions where order_id=o.id
    and refund_status not in ('none','failed','rejected')) then raise exception 'Existing refund requires review'; end if;
  if o.payment_status='paid' and exists(select 1 from public.refunds where order_id=o.id
    and status in ('requested','processing','succeeded')) then raise exception 'Legacy refund requires reconciliation'; end if;
  result:=public.cancel_checkout_internal(expected_status,expected_payment,p_order_id,p_actor_id,
    p_reason,p_note,case when o.payment_status='paid' then 'pending' else 'none' end,
    case when o.payment_status='paid' then o.total_paise else 0 end,
    p_actor_role,p_internal_admin_note,p_idempotency_key);
  if result->>'ok'='true' then
    -- Release the coupon only for unprepared orders, once per redemption.
    if o.status::text in ('pending_payment','confirmed') then
      with removed as (delete from public.coupon_redemptions where order_id=o.id returning coupon_id)
      update public.coupons c set redeemed_count=greatest(0,c.redeemed_count-1)
        from removed where c.id=removed.coupon_id;
    end if;
    if p_actor_role <> 'customer' then
      update public.support_tickets set status='resolved',updated_at=now()
        where order_id=o.id and category='cancellation_request' and status='open';
    end if;
    insert into public.audit_logs(actor_id,action,entity,entity_id,metadata)
      values(p_actor_id,'order.cancelled','orders',o.id,jsonb_build_object('role',p_actor_role,'reason',p_reason));
  end if;
  return result;
end $$;
revoke execute on function public.cancel_checkout(text,text,uuid,uuid,text,text,text,integer,text,text,text)
  from public,anon,authenticated;
grant execute on function public.cancel_checkout(text,text,uuid,uuid,text,text,text,integer,text,text,text) to service_role;
-- Retire earlier privileged cancellation entry points.
do $$ declare f record; begin
  for f in select p.oid::regprocedure as signature from pg_proc p join pg_namespace n on n.oid=p.pronamespace
    where n.nspname='public' and p.proname='cancel_order_atomic'
  loop execute format('revoke execute on function %s from public,anon,authenticated',f.signature); end loop;
end $$;

create unique index if not exists one_open_cancellation_request
  on public.support_tickets(order_id) where category='cancellation_request' and status='open';
create policy protect_cancellation_requests on public.support_tickets as restrictive for all to authenticated
  using (category<>'cancellation_request') with check (category<>'cancellation_request');

alter table public.refund_transactions
  add column if not exists method text not null default 'original',
  add column if not exists destination_ciphertext text,
  add column if not exists destination_mask text,
  add column if not exists completed_at timestamptz,
  add column if not exists confirmation_type text,
  add column if not exists review_reason text;
alter table public.refund_transactions drop constraint if exists refund_transactions_refund_status_check;
alter table public.refund_transactions add constraint refund_transactions_refund_status_check
  check (refund_status in ('none','pending','under_review','approved','processing','completed','rejected','failed'));
-- Refund details are exposed only through authorized, explicitly projected API responses.
revoke all on public.refund_transactions from anon,authenticated;
revoke insert,update,delete on public.refunds from anon,authenticated;

create function public.manage_refund(
  p_order uuid,p_actor uuid,p_action text,p_amount integer,p_method text,
  p_ciphertext text,p_mask text,p_reference text,p_reason text,p_confirmation text,
  p_key text
) returns jsonb language plpgsql security invoker set search_path=pg_catalog,public as $$
declare o public.orders%rowtype; pay public.payments%rowtype; tx public.refund_transactions%rowtype;
  used bigint; next_status text; amount integer;
begin
  if not exists(select 1 from public.user_roles where user_id=p_actor and role::text in ('admin','super_admin'))
    then raise exception 'Forbidden'; end if;
  select * into strict o from public.orders where id=p_order for update;
  select * into pay from public.payments where order_id=o.id and status='paid'
    order by created_at desc limit 1;
  if pay.id is null then raise exception 'No verified collected payment'; end if;
  if exists(select 1 from public.refunds where order_id=o.id and status in ('requested','processing','succeeded'))
    then raise exception 'Legacy refund requires reconciliation'; end if;
  if p_action='request' then
    if nullif(trim(p_key),'') is null then raise exception 'Request key required'; end if;
    select * into tx from public.refund_transactions where idempotency_key=p_key;
    if found then
      if tx.order_id<>o.id then raise exception 'Invalid request key'; end if;
      return jsonb_build_object('id',tx.id);
    end if;
    amount:=p_amount;
    if amount is null or amount<=0 or nullif(trim(p_reason),'') is null then raise exception 'Invalid amount or reason'; end if;
    select coalesce(sum(refund_amount_paise),0) into used from public.refund_transactions
      where order_id=o.id and refund_status not in ('none','failed','rejected');
    if used+amount>pay.amount_paise then raise exception 'Refund exceeds collected amount'; end if;
    insert into public.refund_transactions(order_id,order_reference,payment_id,provider_payment_id,
      payment_gateway,refund_amount_paise,refund_status,idempotency_key,processed_by,review_reason)
      values(o.id,o.reference,pay.id,pay.provider_payment_id,pay.provider,amount,'pending',p_key,p_actor,p_reason)
      returning * into tx;
  else
    select * into strict tx from public.refund_transactions where id::text=p_key and order_id=o.id for update;
    next_status:=case p_action when 'review' then 'under_review' when 'approve' then 'approved'
      when 'process' then 'processing' when 'complete' then 'completed'
      when 'reject' then 'rejected' when 'fail' then 'failed' end;
    if next_status is null or not (
      (next_status='under_review' and tx.refund_status='pending') or
      (next_status='approved' and tx.refund_status='under_review') or
      (next_status='processing' and tx.refund_status='approved') or
      (next_status='completed' and tx.refund_status='processing') or
      (next_status in ('rejected','failed') and tx.refund_status in ('pending','under_review','approved','processing'))
    ) then raise exception 'Invalid refund transition'; end if;
    if next_status in ('rejected','failed') and nullif(trim(p_reason),'') is null then raise exception 'Reason required'; end if;
    if next_status='processing' and tx.method in ('upi','bank') and tx.destination_ciphertext is null
      then raise exception 'Destination required'; end if;
    if next_status='completed' and (nullif(trim(p_reference),'') is null or p_confirmation is distinct from 'manual_transfer' or pay.provider<>'manual')
      then raise exception 'Actual manual transfer confirmation and reference required'; end if;
    -- Alternative destinations require a separately approved manual payment provider.
    if p_method is not null and p_method<>'original' and
      (pay.provider<>'manual' or p_method not in ('upi','bank') or next_status<>'approved')
      then raise exception 'Destination not permitted'; end if;
    update public.refund_transactions set refund_status=next_status,review_reason=p_reason,
      method=coalesce(p_method,method),destination_ciphertext=coalesce(p_ciphertext,destination_ciphertext),
      destination_mask=coalesce(p_mask,destination_mask),
      provider_refund_id=case when next_status='completed' then p_reference else provider_refund_id end,
      confirmation_type=case when next_status='completed' then p_confirmation else confirmation_type end,
      completed_at=case when next_status='completed' then now() else completed_at end,
      processed_by=p_actor,updated_at=now() where id=tx.id returning * into tx;
  end if;
  update public.orders set refund_amount_paise=(select coalesce(sum(refund_amount_paise),0)
      from public.refund_transactions where order_id=o.id and refund_status not in ('none','failed','rejected')),
    refund_status=case when exists(select 1 from public.refund_transactions where order_id=o.id and refund_status='processing') then 'processing'
      when (select coalesce(sum(refund_amount_paise),0) from public.refund_transactions where order_id=o.id and refund_status='completed')=pay.amount_paise then 'completed'
      when exists(select 1 from public.refund_transactions where order_id=o.id and refund_status in ('pending','under_review','approved','completed')) then 'pending'
      else 'failed' end,
    refunded_at=case when (select coalesce(sum(refund_amount_paise),0) from public.refund_transactions
      where order_id=o.id and refund_status='completed')=pay.amount_paise then now() else refunded_at end,updated_at=now()
    where id=o.id;
  insert into public.audit_logs(actor_id,action,entity,entity_id,metadata)
    values(p_actor,'refund.'||p_action,'orders',o.id,jsonb_build_object('refund_id',tx.id,'status',tx.refund_status,'amount',tx.refund_amount_paise));
  insert into public.notifications(customer_id,channel,template,payload,status,sent_at)
    values(o.customer_id,'web','refund_update',jsonb_build_object('title','Refund update','message','Refund status: '||tx.refund_status,'order_id',o.id),'sent',now());
  return jsonb_build_object('id',tx.id,'status',tx.refund_status);
end $$;
revoke execute on function public.manage_refund(uuid,uuid,text,integer,text,text,text,text,text,text,text) from public,anon,authenticated;
grant execute on function public.manage_refund(uuid,uuid,text,integer,text,text,text,text,text,text,text) to service_role;

create function public.save_refund_destination(p_order uuid,p_customer uuid,p_tx uuid,p_method text,p_cipher text,p_mask text)
returns void language plpgsql security invoker set search_path=pg_catalog,public as $$
begin
  perform 1 from public.orders where id=p_order and customer_id=p_customer for update;
  if not found then raise exception 'Forbidden'; end if;
  update public.refund_transactions set destination_ciphertext=p_cipher,destination_mask=p_mask,updated_at=now()
    where id=p_tx and order_id=p_order and method=p_method and method in ('upi','bank')
      and refund_status='approved' and destination_ciphertext is null
      and exists(select 1 from public.payments where id=payment_id and provider='manual' and status='paid');
  if not found then raise exception 'Destination not requested'; end if;
end $$;
revoke execute on function public.save_refund_destination(uuid,uuid,uuid,text,text,text) from public,anon,authenticated;
grant execute on function public.save_refund_destination(uuid,uuid,uuid,text,text,text) to service_role;

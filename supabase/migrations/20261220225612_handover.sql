begin;
alter table public.delivery_partners add column capacity int check(capacity>0),add column available boolean default false not null,
 add column invite_email text, add column invited_at timestamptz;
create table public.stop_attempts(
 id uuid primary key default gen_random_uuid(),order_id uuid references public.orders not null,
 rider uuid references public.profiles not null, stage text not null default 'assigned',
 started timestamptz default now(), closed timestamptz, picked boolean default false,
 revision uuid not null default gen_random_uuid(), pending_until timestamptz,
 verifier text, issued timestamptz, tries int default 0, sends int default 0, verified uuid,
 issue text, hold boolean default false);
create unique index one_stop on public.stop_attempts(order_id) where closed is null;
create index rider_stops on public.stop_attempts(rider,started);
alter table public.delivery_proofs drop constraint if exists delivery_proofs_order_id_key,
 add column attempt uuid references public.stop_attempts, add column kind text, add column condition text,
 add column state text default 'legacy';
create index proof_attempt on public.delivery_proofs(attempt);
create unique index proof_object on public.delivery_proofs(photo_path) where attempt is not null;
create table public.stop_cash(attempt uuid primary key references public.stop_attempts,
 rider uuid references public.profiles not null,amount integer not null check(amount>0),
 state text not null default 'collected',received timestamptz default now(),reviewer uuid references public.profiles);
alter table public.stop_attempts enable row level security;
alter table public.stop_cash enable row level security;
drop policy if exists "rider proofs" on public.delivery_proofs;
revoke all on public.delivery_proofs,public.delivery_assignments,public.stop_attempts,public.stop_cash,public.delivery_partners from public,anon,authenticated;
grant select,insert,update,delete on public.stop_attempts,public.stop_cash,public.delivery_proofs to service_role;
insert into storage.buckets(id,name,public) values('delivery-proofs','delivery-proofs',false)
 on conflict(id) do update set public=false;
create policy private_handover on storage.objects as restrictive for all to authenticated,anon
 using(bucket_id <> 'delivery-proofs') with check(bucket_id <> 'delivery-proofs');
-- Preserve both historical overloads behind the existing cancellation API.
do $$
declare f regprocedure;
begin
 for f in select oid::regprocedure from pg_proc where pronamespace='public'::regnamespace and proname='cancel_order_atomic' loop
  execute format('revoke execute on function %s from public,anon,authenticated',f);
  execute format('grant execute on function %s to service_role',f);
 end loop;
end $$;
drop function public.dispatch_delivery(uuid,uuid,uuid,text,text);

-- The application role cannot read auth.users directly. Expose only eligibility.
create schema if not exists delivery_private;
revoke all on schema delivery_private from public,anon,authenticated;
grant usage on schema delivery_private to service_role;
create function delivery_private.enabled(uid uuid, verified boolean default false)
returns boolean language sql stable security definer set search_path='' as $$
 select exists(select from auth.users u join public.profiles f on f.id=u.id
 where u.id=uid and f.status<>'suspended' and (u.banned_until is null or u.banned_until<=now())
 and (not verified or u.email_confirmed_at is not null))
$$;
revoke all on function delivery_private.enabled(uuid,boolean) from public,anon,authenticated;
grant execute on function delivery_private.enabled(uuid,boolean) to service_role;

create or replace function public.has_role(required_role public.app_role)
returns boolean language sql stable security definer set search_path='' as $$
 select delivery_private.enabled(auth.uid()) and required_role::text in ('admin','super_admin','customer','delivery_staff')
 and exists(select from public.user_roles where user_id=auth.uid() and role=required_role)
 and (required_role::text<>'delivery_staff' or exists(select from public.delivery_partners where user_id=auth.uid() and is_active))
$$;
revoke execute on function public.has_role(public.app_role) from public,anon;
grant execute on function public.has_role(public.app_role) to authenticated,service_role;

create function public.change_staff(actor uuid,target uuid,memberships public.app_role[],suspend boolean,reason text)
returns void language plpgsql security invoker set search_path='' as $$
begin
 perform pg_advisory_xact_lock(81204817);
 if not delivery_private.enabled(actor) or not exists(select from public.user_roles where user_id=actor and role='super_admin')
 or nullif(trim(reason),'') is null then raise exception 'Owner and reason required'; end if;
 if memberships is not null then
   if cardinality(memberships)=0 then raise exception 'Missing roles'; end if;
   delete from public.user_roles where user_id=target and not(role=any(memberships));
   insert into public.user_roles(user_id,role) select target,unnest(memberships) on conflict do nothing;
 end if;
 if suspend is not null then
   update public.profiles set status=case when suspend then 'suspended' else 'active' end where id=target;
 end if;
 if not exists(select from public.user_roles where role='super_admin' and delivery_private.enabled(user_id))
 then raise exception 'Last active super admin'; end if;
 insert into public.audit_logs(actor_id,action,entity,entity_id,metadata) values(actor,'staff.updated','user_roles',target,
 jsonb_build_object('roles',memberships,'suspended',suspend,'reason',reason));
end $$;
revoke all on function public.change_staff(uuid,uuid,public.app_role[],boolean,text) from public,anon,authenticated;
grant execute on function public.change_staff(uuid,uuid,public.app_role[],boolean,text) to service_role;

create function public.stop_action(actor uuid, op text, args jsonb) returns jsonb
language plpgsql security invoker set search_path='' as $$
declare
 o public.orders; a public.stop_attempts; p public.delivery_partners; c public.stop_cash;
 target uuid:=(args->>'attempt')::uuid; reason text:=nullif(trim(args->>'note'),'');
 staff boolean; due int; next_status public.order_status;
begin
 perform 1 from public.profiles where id=actor and status<>'suspended' for share;
 if not found or not delivery_private.enabled(actor) then raise exception 'Inactive'; end if;
 perform 1 from public.user_roles where user_id=actor and role in ('admin','super_admin') for share;
 staff:=found;
 if op='assign' then
   if not staff then raise exception 'Forbidden'; end if;
   select * into strict o from public.orders where id=(args->>'order')::uuid for update;
 elsif op='code' then
   select * into strict o from public.orders where reference=args->>'reference' and customer_id=actor for update;
 else
   select * into strict o from public.orders where id=(select order_id from public.stop_attempts where id=target) for update;
 end if;
 select * into a from public.stop_attempts where order_id=o.id and closed is null for update;
 if op in ('submit','confirm','dispute','returned') then
   select * into strict c from public.stop_cash where attempt=target for update;
   if op='submit' and c.rider=actor and c.state='collected' and exists(
    select from public.delivery_partners d join public.user_roles r on r.user_id=d.user_id
    where d.user_id=actor and d.is_active and r.role='delivery_staff') then
     update public.stop_cash set state='submitted' where attempt=target;
   elsif staff and c.rider<>actor and (op in ('confirm','dispute') and c.state in ('submitted','disputed')
     or op='returned' and c.state in ('collected','disputed') and reason is not null and exists(select from public.stop_attempts where id=target and stage in ('failed','cancelled'))) then
     update public.stop_cash set state=case op when 'confirm' then 'confirmed' when 'returned' then 'returned' else 'disputed' end,reviewer=actor where attempt=target;
   else raise exception 'Unavailable receipt'; end if;
 elsif op='assign' then
   select d.* into strict p from public.delivery_partners d join public.user_roles r on r.user_id=d.user_id
    join public.profiles f on f.id=d.user_id where d.id=(args->>'partner')::uuid and d.is_active
    and delivery_private.enabled(d.user_id,true) and r.role='delivery_staff' and f.status<>'suspended' and (cardinality(d.assigned_zone_ids)=0 or o.service_area_id::text=any(d.assigned_zone_ids)) for update of d for share of r,f;
   if p.capacity is not null and (select count(*) from public.orders where delivery_partner_id=p.id and delivery_date=o.delivery_date
     and status in ('assigned','out_for_delivery','delivered') and id<>o.id)>=p.capacity then raise exception 'Capacity reached'; end if;
   if o.customer_id=p.user_id or o.status not in ('packed','assigned','delivery_failed','out_for_delivery') or a.id is distinct from target or
    (o.status='out_for_delivery' or a.picked or a.stage='failed') and reason is null or
    exists(select from public.stop_cash where attempt=a.id and state<>'returned') or
    not (o.payment_status='paid' or o.payment_status='pending' and coalesce(o.delivery_address_snapshot->>'paymentMethod','')='cod')
    then raise exception 'Conflict'; end if;
   update public.stop_attempts set closed=now(),verifier=null,verified=null where id=a.id;
   insert into public.stop_attempts(order_id,rider) values(o.id,p.user_id) returning id into target;
   insert into public.delivery_assignments(order_id,rider_id,delivery_partner_id,assigned_by,assigned_at,status)
   values(o.id,p.user_id,p.id,actor,now(),'Assigned') on conflict(order_id) do update set
   rider_id=p.user_id,delivery_partner_id=p.id,assigned_by=actor,assigned_at=now(),status='Assigned',
   started_at=null,completed_at=null,delivered_at=null,failure_reason=null,delivery_notes=null;
   update public.orders set delivery_partner_id=p.id where id=o.id;
   next_status:='assigned';
 else
   if op<>'code' then
     select d.* into strict p from public.delivery_partners d join public.user_roles r on d.user_id=r.user_id
      where d.user_id=actor and delivery_private.enabled(actor,true) and d.is_active and r.role='delivery_staff' and d.id=o.delivery_partner_id for share;
     if op='finish' and exists(select from public.stop_attempts where id=target and rider=actor and stage='delivered') then return '{"ok":true}'; end if;
     if a.rider is distinct from actor or a.id is distinct from target or a.revision is distinct from (args->>'revision')::uuid then raise exception 'Stale'; end if;
   end if;
   if a.id is null or o.status not in ('assigned','out_for_delivery') or a.stage in ('failed','cancelled') then raise exception 'Closed'; end if;
   due:=case when o.payment_status='paid' then 0 when o.payment_status='pending' and o.delivery_address_snapshot->>'paymentMethod'='cod' then o.total_paise else -1 end;
   if op='issue' and reason is not null then
     update public.stop_attempts set stage='failed',issue=reason,hold=true,verified=null,verifier=null where id=a.id;
     next_status:='delivery_failed';
   elsif op='accept' and a.stage='assigned' then update public.stop_attempts set stage='accepted' where id=a.id;
   elsif op='pickup' and a.stage='accepted' and due>=0 then update public.stop_attempts set stage='picked',picked=true where id=a.id;
   elsif op='start' and a.stage='picked' then
     update public.stop_attempts set stage='moving' where id=a.id;
     next_status:='out_for_delivery';
   elsif op='arrive' and a.stage='moving' then update public.stop_attempts set stage='arrived' where id=a.id;
   elsif a.stage='arrived' and o.status='out_for_delivery' and due>=0 then
     if op in ('retake','add') then
       update public.stop_attempts set revision=gen_random_uuid(),pending_until=now()+interval '3 minutes',
        verified=null,verifier=null where id=a.id returning revision into a.revision;
       if op='retake' then update public.delivery_proofs set state='superseded' where attempt=a.id and state='valid'; end if;
       return jsonb_build_object('revision',a.revision);
     elsif op='save' and a.pending_until>now() and args->>'kind' in ('Fish visible','Sealed package only')
       and args->>'condition' in ('Looks OK','Leaking / damaged','Wrong or missing pack','Other concern') then
       insert into public.delivery_proofs(order_id,attempt,captured_by,photo_path,kind,condition,state)
        values(o.id,a.id,actor,args->>'path',args->>'kind',args->>'condition','valid');
       update public.stop_attempts set pending_until=null where id=a.id;
       if args->>'condition'<>'Looks OK' then
         update public.stop_attempts set stage='failed',hold=true,issue=concat(args->>'condition',' ',reason) where id=a.id;
         next_status:='delivery_failed';
       end if;
     elsif a.pending_until is null and exists(select from public.delivery_proofs where attempt=a.id and order_id=o.id and captured_by=a.rider and state='valid' and condition='Looks OK') then
       if op='code' and a.sends<6 and (a.issued is null or a.issued<now()-interval '1 minute') and (a.verified is null or a.issued<now()-interval '10 minutes') then
         update public.stop_attempts set verified=null,verifier=args->>'digest',issued=now(),sends=sends+1,tries=0 where id=a.id;
       elsif op='verify' and a.issued>now()-interval '10 minutes' and a.tries<5 and a.verified is null then
         update public.stop_attempts set tries=tries+1 where id=a.id;
         if a.verifier is distinct from args->>'digest' or a.verifier is null then return '{"error":"Incorrect code"}'; end if;
         update public.stop_attempts set verified=revision,verifier=null where id=a.id;
       elsif a.verified=a.revision and a.issued>now()-interval '10 minutes' then
         if op='cash' and due>0 and due=(args->>'amount')::int then
           insert into public.stop_cash(attempt,rider,amount) values(a.id,actor,due) on conflict do nothing;
         elsif op='finish' and (due=0 and not exists(select from public.stop_cash where attempt=a.id)
           or exists(select from public.stop_cash where attempt=a.id and amount=due and state in ('collected','submitted','confirmed'))) then
           update public.stop_attempts set stage='delivered',closed=now(),verified=null where id=a.id;
           update public.orders set payment_status='paid' where id=o.id;
           update public.payments set status='paid' where order_id=o.id and provider='cod' and status='pending';
           next_status:='delivered';
         else raise exception 'Payment required'; end if;
       else raise exception 'Verification required'; end if;
     else raise exception 'Photo required'; end if;
   else raise exception 'Invalid transition'; end if;
 end if;
 if next_status is not null then
   update public.orders set status=next_status,delivery_status=initcap(replace(next_status::text,'_',' ')),updated_at=now() where id=o.id;
   update public.delivery_assignments set status=initcap(replace(next_status::text,'_',' ')),
     started_at=case when next_status='out_for_delivery' then now() else started_at end,
     completed_at=case when next_status='delivered' then now() end,
     delivered_at=case when next_status='delivered' then now() end where order_id=o.id;
   insert into public.order_status_history(order_id,from_status,to_status,actor_id,note) values(o.id,o.status,next_status,actor,replace(next_status::text,'_',' '));
 end if;
 insert into public.audit_logs(actor_id,action,entity,entity_id,metadata) values(actor,'delivery.'||op,'orders',o.id,jsonb_build_object('attempt',target,'reason',reason));
 return '{"ok":true}';
end $$;
revoke all on function public.stop_action(uuid,text,jsonb) from public,anon,authenticated;
grant execute on function public.stop_action(uuid,text,jsonb) to service_role;

-- Block accidental legacy service writes, including stale admin requests.
create function public.guard_handover() returns trigger language plpgsql security invoker set search_path='' as $$
begin
 if new.status='cancelled' and tg_op='UPDATE' then
   if old.status='delivered' then raise exception 'Already delivered'; end if;
   update public.stop_attempts set verified=null,verifier=null,pending_until=null,hold=true,stage='cancelled'
    where order_id=new.id and closed is null;
 end if;
 if new.status='delivered' and (tg_op='INSERT' or old.status<>'delivered') and not exists(
    select from public.stop_attempts a join public.delivery_assignments d on d.order_id=a.order_id and d.rider_id=a.rider
    where a.order_id=new.id and a.stage='delivered' and a.closed=transaction_timestamp() and new.payment_status='paid'
 ) then raise exception 'Use the handover service'; end if;
 return new;
end $$;
create trigger guard_handover before insert or update of status on public.orders for each row execute function public.guard_handover();
commit;

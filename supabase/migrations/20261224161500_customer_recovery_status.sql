begin;
create or replace function public.customer_recovery_status(p_user uuid,p_session uuid) returns jsonb
language plpgsql security definer set search_path='' as $$
declare p public.profiles;
begin
 select * into p from public.profiles where id=p_user;
 if not found or not public.customer_erasure_allowed(p_user) then return jsonb_build_object('status','unavailable'); end if;
 if p.account_status='active' then return jsonb_build_object('status','active'); end if;
 return jsonb_build_object('status',p.account_status,'scheduledAt',p.scheduled_deletion_at,'serverNow',clock_timestamp(),
  'canRecover',p.account_status='pending_deletion' and clock_timestamp()<p.scheduled_deletion_at and
  exists(select 1 from auth.sessions where id=p_session and user_id=p_user and created_at>=p.deletion_requested_at));
end $$;
revoke all on function public.customer_recovery_status(uuid,uuid) from public,anon,authenticated;
grant execute on function public.customer_recovery_status(uuid,uuid) to service_role;
commit;

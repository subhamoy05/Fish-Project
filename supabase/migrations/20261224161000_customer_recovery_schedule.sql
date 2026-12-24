begin;
create table if not exists public.customer_erasure_mail (
 id uuid primary key default gen_random_uuid(), customer_id uuid not null, request_at timestamptz not null,
 kind text not null check(kind in ('requested','reminder','restored','deleted')),
 email text, sent_at timestamptz, lease_until timestamptz, attempts integer not null default 0,
 unique(customer_id,request_at,kind)
);
-- Existing installations may have created the mail queue already.
do $$
begin
 if exists (
   select 1 from (values ('id','uuid'::regtype),('customer_id','uuid'::regtype),
     ('request_at','timestamptz'::regtype),('kind','text'::regtype),('email','text'::regtype),
     ('sent_at','timestamptz'::regtype),('lease_until','timestamptz'::regtype),
     ('attempts','integer'::regtype)) expected(name,typ)
   left join pg_attribute a on a.attrelid='public.customer_erasure_mail'::regclass
     and a.attname=expected.name and not a.attisdropped
   where a.atttypid is distinct from expected.typ
 ) then raise exception 'Existing customer_erasure_mail schema needs review'; end if;
end $$;
create unique index if not exists customer_erasure_mail_request_kind_unique
 on public.customer_erasure_mail(customer_id,request_at,kind);
alter table public.customer_erasure_mail enable row level security;
revoke all on public.customer_erasure_mail from public,anon,authenticated;
grant all on public.customer_erasure_mail to service_role;

create or replace function public.protect_erasure_fields() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if current_setting('role',true) in ('authenticated','anon') and
   (new.account_status,new.deletion_requested_at,new.scheduled_deletion_at,new.deletion_reason,new.deletion_feedback,new.erasure_retry_at,new.last_recovered_at)
   is distinct from (old.account_status,old.deletion_requested_at,old.scheduled_deletion_at,old.deletion_reason,old.deletion_feedback,old.erasure_retry_at,old.last_recovered_at)
 then raise exception 'Account lifecycle fields are server managed'; end if;
 return new;
end $$;
drop trigger if exists protect_erasure_fields on public.profiles;
create trigger protect_erasure_fields before update on public.profiles for each row execute function public.protect_erasure_fields();

create or replace function public.schedule_customer_erasure(p_user uuid,p_proof text,p_reason text,p_feedback text)
returns timestamptz language plpgsql security definer set search_path='' as $$
declare p public.profiles; requested timestamptz; deadline timestamptz;
begin
 select * into p from public.profiles where id=p_user for update;
 if not found or not public.customer_erasure_allowed(p_user) then raise exception 'Protected identity'; end if;
 if p.account_status='pending_deletion' then return p.scheduled_deletion_at; end if;
 if p.account_status<>'active' or p.status not in ('active','deletion_requested') then raise exception 'Unavailable'; end if;
 if public.customer_erasure_blocked(p_user) then raise exception 'Active orders'; end if;
 if not exists(select 1 from public.customer_erasure_verifications where customer_id=p_user and proof_hash=p_proof and expires_at>clock_timestamp())
 then raise exception 'Verification expired'; end if;
 requested:=clock_timestamp(); deadline:=requested+interval '72 hours';
 update public.profiles set account_status='pending_deletion',deletion_requested_at=requested,
 scheduled_deletion_at=deadline,deletion_reason=left(p_reason,100),deletion_feedback=left(p_feedback,1000),erasure_retry_at=null,updated_at=requested where id=p_user;
 delete from public.customer_erasure_verifications where customer_id=p_user;
 insert into public.customer_erasure_mail(customer_id,request_at,kind,email)
 select p_user,requested,'requested',nullif(email,'') from auth.users where id=p_user and nullif(email,'') is not null
 on conflict do nothing;
 return deadline;
end $$;

create or replace function public.recover_customer_account(p_user uuid,p_session uuid)
returns boolean language plpgsql security definer set search_path='' as $$
declare p public.profiles;
begin
 select * into p from public.profiles where id=p_user for update;
 if not found or p.account_status<>'pending_deletion' or p.scheduled_deletion_at is null
   or clock_timestamp()>=p.scheduled_deletion_at or not public.customer_erasure_allowed(p_user)
 then return false; end if;
 -- A session created before the request cannot restore the account.
 if not exists(select 1 from auth.sessions where id=p_session and user_id=p_user and created_at>=p.deletion_requested_at)
 then return false; end if;
 update public.customer_erasure_mail set email=null where customer_id=p_user and request_at=p.deletion_requested_at and kind='reminder' and sent_at is null;
 update public.profiles set account_status='active',deletion_requested_at=null,scheduled_deletion_at=null,
 deletion_reason=null,deletion_feedback=null,erasure_retry_at=null,last_recovered_at=clock_timestamp(),updated_at=clock_timestamp() where id=p_user;
 insert into public.customer_erasure_mail(customer_id,request_at,kind,email)
 select p_user,p.deletion_requested_at,'restored',nullif(email,'') from auth.users where id=p_user and nullif(email,'') is not null
 on conflict do nothing;
 return true;
end $$;

create or replace function public.enqueue_customer_erasure_reminders() returns void
language sql security definer set search_path='' as $$
 insert into public.customer_erasure_mail(customer_id,request_at,kind,email)
 select p.id,p.deletion_requested_at,'reminder',u.email from public.profiles p join auth.users u on u.id=p.id
 where p.account_status='pending_deletion' and p.scheduled_deletion_at<=clock_timestamp()+interval '24 hours'
 and p.scheduled_deletion_at>clock_timestamp() and nullif(u.email,'') is not null
 on conflict do nothing
$$;

create or replace function public.claim_customer_erasure_mail() returns setof public.customer_erasure_mail
language sql security definer set search_path='' as $$
 update public.customer_erasure_mail m set lease_until=clock_timestamp()+interval '5 minutes',attempts=m.attempts+1
 where m.id in (select id from public.customer_erasure_mail where sent_at is null and email is not null
   and (lease_until is null or lease_until<clock_timestamp()) order by request_at for update skip locked limit 50)
 returning m.*
$$;

revoke all on function public.schedule_customer_erasure(uuid,text,text,text),public.recover_customer_account(uuid,uuid),
 public.enqueue_customer_erasure_reminders(),public.claim_customer_erasure_mail() from public,anon,authenticated;
grant execute on function public.schedule_customer_erasure(uuid,text,text,text),public.recover_customer_account(uuid,uuid),
 public.enqueue_customer_erasure_reminders(),public.claim_customer_erasure_mail() to service_role;
commit;

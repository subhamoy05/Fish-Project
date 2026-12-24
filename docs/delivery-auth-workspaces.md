# Delivery authentication and workspaces

## Deployment

Apply `supabase/migrations/20261224153000_delivery_identity_link.sql` after the
existing handover migrations. It adds a service-only linking function and aligns
the RLS role check with verified delivery identities. It does not modify
existing customer or partner records.

Set the server environment variable `APP_ORIGIN` to the exact HTTPS origin of
the deployment. Set Supabase Auth Site URL to that origin and allow
`<origin>/auth/callback`, `<origin>/auth/accept-invite`, and the configured
password recovery URLs. Google Cloud's OAuth redirect URI remains the
Supabase project's `/auth/v1/callback` URL. Keep the service-role key
server-only.

## Repair an existing partner

Sign in as an authorized administrator and open Admin → Delivery → Partners.
Select the existing partner. If the record has no Auth UUID, enter the
verified account email and explicitly confirm the link. The server resolves
the UUID from Auth, checks the record and verification state, and adds only
the delivery role. Existing customer roles remain intact. Resolve conflicting
links manually after reviewing the records. Suspended partners must be
explicitly reactivated by an administrator.

To inspect the deployed schema and links in the Supabase SQL editor as a
database administrator, use these read-only queries.

```sql
select p.id as partner_id, p.user_id, p.is_active, p.invited_at,
       u.email_confirmed_at is not null as email_verified,
       exists (select 1 from public.user_roles r
               where r.user_id = p.user_id and r.role::text = 'delivery_staff') as delivery_role
from public.delivery_partners p
left join auth.users u on u.id = p.user_id
order by p.id;

select schemaname, tablename, policyname, cmd
from pg_policies
where schemaname = 'public'
  and tablename in ('profiles','user_roles','delivery_partners','orders')
order by tablename, policyname;
```

## Verification

Run `npm test`, `npm run typecheck`, and `npm run build`. On Windows hosts
that deny Turbopack junction creation, use `npx next build --webpack`.
Against a staging Supabase project, test Google and password sign-in using
the same verified identity, each assigned workspace, refresh, logout,
pending invitation acceptance, suspension and explicit reactivation. Confirm
that a suspended rider receives 403 from delivery APIs and that another
rider's order cannot be accessed.

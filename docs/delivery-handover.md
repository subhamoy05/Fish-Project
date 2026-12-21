# Shared login and morning deliveries

## Local checks

Use Node 24, npm and the committed package-lock.json in the repository root. In PowerShell run

```powershell
rtk npm ci
rtk npm run typecheck
rtk npm test
rtk npm run lint
rtk npm run build
rtk npm run dev
```

The tests in tests/handover.test.mjs use an ephemeral PGlite database, a minimal prior schema, simulated Auth and Storage and a mocked camera stream. tests/admin-auth.test.mjs uses fake session adapters. Neither requires credentials. They do not test a real PostgREST deployment or a phone.

## Owner configuration

1. Back up the existing project and verify the migration history. Test on a local Supabase stack with Docker Desktop before release. Use a separate working copy with local configuration only. If supabase/config.toml is missing run `rtk npx supabase@3.7.0 init` there. Run `rtk npx supabase@3.7.0 start` and `rtk npx supabase@3.7.0 migration list --local`. On a running local stack with the prior migrations applied use `rtk npx supabase@3.7.0 migration up --local`. Do not reset, push or link to production during testing.
2. The new file supabase/migrations/20261220225612_handover.sql follows 20261220221114_admin_boundary.sql and depends on 20261218142834_delivery_dispatch.sql, the existing profile trigger and cancellation migrations. It replaces dispatch_delivery with stop_action and adds change_staff. Apply as database owner in a maintenance window with the matching server release. Check existing open assignments before rollout. Reassign legacy packed/assigned work in Dispatch. Document actual custody for legacy out-for-delivery work. Completed orders retain their history. No new enum values are needed.
3. Configure .env.local on the local server and the equivalent secret store on the deployed server. NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY point at the same project. Keep SUPABASE_SERVICE_ROLE_KEY server-only. Prefer a separate server-only DELIVERY_CODE_SECRET (at least 32 random bytes). When absent, the server derives a dedicated delivery key using HKDF from SUPABASE_SERVICE_ROLE_KEY. All instances must use the same configuration. Changing the effective key invalidates outstanding codes. APP_ORIGIN is the exact externally reachable origin without trailing slash. Set PROOF_MAX_BYTES below the host request limit (default 5000000), INVITE_TTL_SECONDS to Auth email expiry (default 3600) and PROOF_RETENTION_DAYS to the owner's approved period. Never send server keys to the phone. Restart after changing environment variables.
4. Configure the owner settings below. Use a local mail catcher for development. Open recovery links in the requesting browser. Invites establish an isolated session on /auth/accept-invite, validate the user and membership through /api/auth/invite, then transfer the session to the shared browser client after password creation. See [redirects](https://supabase.com/docs/guides/auth/redirect-urls) and [email templates](https://supabase.com/docs/guides/auth/auth-email-templates).
5. The migration creates the private delivery-proofs bucket and a restrictive Storage policy. Confirm it is private and that anonymous and authenticated clients cannot list, upload or download objects. Check service_role has the necessary existing table privileges and execute on stop_action and change_staff. Keep delivery_private outside the exposed schemas. Do not add private tables to realtime publications. Exclude /api, authentication routes, personal pages and media from proxies, service workers, capture tools and analytics. The manifest in src/app/manifest.ts launches / and uses the existing icons. No offline data cache is installed. See [private buckets](https://supabase.com/docs/guides/storage/buckets/fundamentals).
6. For a first owner only, verify the account independently in Auth. As database owner substitute the existing verified UUID below. Confirm one returned row and sign in again. If any owner is already configured, use the existing super admin. Never change Auth credentials to bootstrap a role.

```sql
begin;
lock table public.user_roles in share row exclusive mode;
with added as (
 insert into public.user_roles(user_id,role)
 select u.id,'super_admin' from auth.users u join public.profiles p on p.id=u.id
 where u.id='<verified-uuid>'::uuid and u.email_confirmed_at is not null
 and (u.banned_until is null or u.banned_until<=now()) and p.status='active'
 and not exists(select from public.user_roles where role='super_admin')
 returning user_id
)
insert into public.audit_logs(actor_id,action,entity,entity_id,metadata)
 select user_id,'owner.bootstrap','user_roles',user_id,'{"reason":"Verified first owner"}'::jsonb from added
 returning entity_id;
commit;
```

## Owner settings for email invitations

The hosted project uses https://fish-project-sigma.vercel.app/ as its Site URL. Its only listed redirect during inspection was the separate wine deployment. In [Authentication → URL Configuration](https://supabase.com/dashboard/project/czeavmbwlysvzwbixhuu/auth/url-configuration) retain the sigma Site URL and add these individual Redirect URLs.

- https://fish-project-sigma.vercel.app/auth/accept-invite
- https://fish-project-sigma.vercel.app/auth/callback
- https://fish-project-sigma.vercel.app/reset-password

Confirm ownership and ongoing use of the old wine address before removing that wildcard. Set the Vercel production APP_ORIGIN to https://fish-project-sigma.vercel.app without a trailing slash and deploy the matching code. For a local project use http://localhost:3000 with the same three paths. A phone needs a reachable HTTPS origin. Keep the Google provider callback https://czeavmbwlysvzwbixhuu.supabase.co/auth/v1/callback in Google Cloud.

[Emails → Invite user](https://supabase.com/dashboard/project/czeavmbwlysvzwbixhuu/auth/templates/invite-user) already uses the default link below. Keep it. The hosted dashboard requires custom SMTP to edit templates. Configure SMTP for non-team recipients. Keep password recovery on its existing template.

    <a href="{{ .ConfirmationURL }}">Accept invitation</a>

Never replace ConfirmationURL with a bare SiteURL or RedirectTo. The app also accepts a type=invite and token_hash fragment using verifyOtp if switching to a custom template later. Avoid app query strings containing credentials. Do not log invitation links.

Pending or expired invitations can be resent in Delivery Management → Partners after the cooldown. Accepted indicates Auth confirmed the address, which can happen before the user sets a password. If the invitation was consumed, go to https://fish-project-sigma.vercel.app/reset-password?request=1 and request a fresh link using the invited email. Set the password, then sign in at /login. Never delete or recreate the account.

## First morning

- Sign in at /login. Customers land on / or an allowed return path such as /checkout. delivery_staff plus an active delivery_partners row maps to /delivery/dashboard. Admin uses /admin/dashboard. /super-admin/dashboard opens the existing privileged /admin/overview. /admin/login redirects to shared login. The admin staff panel manages roles with a reason. Retired role labels and historical TM- references, freshcatch storage keys and the legacy legal-name default remain unchanged.
- In /admin/delivery open Partners. Enter name, mobile, zones and optional daily capacity. Invite by email or attach an existing verified email and matching Auth UUID. Resend only pending/expired invites. Confirm activation, availability and workload. Use Dispatch for Today or Tomorrow in Kolkata time. Select packed COD or paid online orders and assign. The prior order details selector also supports initial assignment. Resolve conflicts by refreshing and checking custody before reassigning.
- Rider opens Orders, checks reference and slot, accepts, checks packs, confirms pickup, starts and taps Arrived at the stop. The pack count uses sum of item quantities because the order schema has no separate package count. Route lists scheduled stops and opens Maps. No continuous location is needed.
- Capture only fish or sealed packs, never faces or labels. Choose visibility and condition. Retaking invalidates prior proof. The three-minute reservation is an attempt revision. Camera originals stay in memory. Only a re-encoded JPEG is uploaded. The server reads it back before saving metadata. Appearance does not establish freshness or receipt. For a problem use Report issue. Dispatch reviews evidence and records return or transfer before a fresh assignment. No automatic refunds.
- The signed-in customer opens /orders or Live Order Tracking at /order/<reference>. Once the rider marks Arrived and saves a valid Looks OK photo, the six-digit code appears automatically on the visible page within about 15 seconds. Refreshing reuses the current code. Check the package before sharing the code. After expiry request a new code manually. Checkout requires authentication. No SMS, banking OTP or guest bypass. Codes expire in ten minutes with five guesses and up to six issues per attempt, spaced one minute apart. Use support and leave pending if verification fails.
- Record actual COD in rupees. For two synthetic test orders of ₹320 COD and ₹480 paid online only ₹320 is outstanding. Hand over when prompted and tap Confirm handed over. Submit the receipt under Cash. A different admin confirms physical receipt or disputes it in Cash settlements. Confirmed cash leaves zero outstanding. Record returned cash with a note on failed attempts before replacement.
- In /admin/orders open order details, Before handover, then the image for zoom. Compare earlier attempts. Check Issues and Photo review in Delivery Management. Review requests go through /api/delivery/partner/orders with server authorization, private no-store responses and audit logging.

## Maintenance and rollback

Run `rtk node --env-file=.env.local scripts/proof-retention.mjs` to count eligible files. The owner can schedule the same command with --apply only after inspecting holds and approving retention. Never run deletion during setup. Open disputes require stop_attempts.hold=true before cleanup. Failed and cancelled work is held automatically. Keep holds until an owner records resolution and releases them. Pause new dispute changes during cleanup. Unlinked uploads older than a day are eligible. Closed evidence follows the configured days. Preserve metadata and audit history.

For rollback pause dispatch, uploads and cleanup. Preserve orders, attempts, cash and Storage. Roll back the app with legacy delivery actions disabled. The former dispatch procedure is deliberately removed. Do not restore bypass privileges or drop evidence tables. Use a reviewed forward repair and reconcile receipts against the backup before reopening.

## Release checks still required

Use a trusted HTTPS development origin with `rtk npm run dev -- --experimental-https --hostname 0.0.0.0` and a trusted certificate or a local TLS proxy. Point the phone at the LAN hostname, update APP_ORIGIN and Auth redirects, and use a reachable local Supabase URL. Test at 360, 390 and 430 px and desktop admin. Check rear camera, permission denial, backgrounding, offline/reconnect, upload timeout, two tabs, refreshed proof, keyboard and safe area, install and reopen. Test cookie refresh, Google, invitation, recovery and role removal. Use two rider sessions and simultaneous dispatchers, inspect private Storage, verify no cross-account data after logout and confirm one completion and one receipt. Run only against synthetic local data.

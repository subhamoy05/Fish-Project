# Super Admin feature mapping

Super Admin is a system-level role stored in `public.user_roles`. The current dashboard exposes additional staff and activity navigation only to this role; database policies remain the final authorization boundary.

| System responsibility | Data/control surface | Status |
| --- | --- | --- |
| Admin account management | Supabase Auth users plus `user_roles` | Requires server-only account-management endpoint; no public registration |
| Role assignment | `user_roles`, protected audit entry | RLS foundation present; guarded mutation pending |
| Business configuration | `business_settings`, `service_areas` | Tables and policies present; management UI pending |
| System analytics | Orders, payments, profiles, inventory | Live overview reads present; historical reports pending |
| Audit monitoring | `audit_logs` | Table and admin read policy present; mutation hooks pending |
| Security controls | Auth settings, role changes, session handling | Manual Supabase configuration and server controls required |
| Content controls | Products, categories, offers, notifications | Tables/policies partly present; CRUD UI pending |

The last active Super Admin must be protected by a server-side transaction that rejects suspension or removal when it would leave zero active Super Admins. That safeguard is not yet implemented and is a launch blocker.


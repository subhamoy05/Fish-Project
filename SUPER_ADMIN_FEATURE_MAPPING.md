# Super Admin Feature Mapping

Route: `/admin` (Super Admin sections)  
Authorized Roles: `super_admin`, `owner` ONLY (ordinary `admin` and `operations_manager` receive HTTP `403 Forbidden` from `/api/super-admin/*`).

| Super Admin Module | Component | Server API | Capabilities & Safeguards |
| --- | --- | --- | --- |
| Admin & Staff Accounts | `src/components/admin/SuperAdminPanels.tsx` (`StaffPanel`) | `GET/POST/PATCH /api/super-admin/staff` | Provision new staff Auth accounts, assign/update roles (`super_admin`, `owner`, `admin`, `operations_manager`, `delivery_staff`, `customer`), suspend/reactivate accounts, **last-active-Super-Admin protection** (`409 Conflict` if removing/suspending last active `super_admin`) |
| Feature Controls | `src/components/admin/SuperAdminPanels.tsx` (`FeatureControlsPanel`) | `PATCH /api/super-admin/settings` | Toggle Reviews, Coupons, Customer Accounts, Wishlist, and Storefront Maintenance Mode + Message |
| Activity & Audit Logs | `src/components/admin/SuperAdminPanels.tsx` (`AuditLogsPanel`) | `GET /api/super-admin/audit` | Searchable immutable `audit_logs` feed recording product, category, inventory, order, delivery, offer, settings, and staff mutations |
| System Health & Diagnostics | `src/components/admin/SuperAdminPanels.tsx` (`SystemHealthPanel`) | `GET /api/super-admin/health` | Live table presence & row-count check across all 19 public tables, pending migration detection, Storage bucket verification, and env check (no secrets exposed) |
| Full Admin Oversight | All Admin Modules | `/api/admin/*` | Super Admin has full access to inspect and manage all Admin-controlled business records |

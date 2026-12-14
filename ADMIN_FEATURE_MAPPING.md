# Admin Feature Mapping

Route: `/admin`  
Authorized Roles: `admin`, `operations_manager`, `owner`, `super_admin` (verified via Supabase Auth + `public.user_roles` in both UI and server API routes).

| Admin Module | Component | Server API(s) | Capabilities Implemented |
| --- | --- | --- | --- |
| Overview | `src/admin-dashboard.tsx` | `GET /api/admin/bootstrap` | Live KPIs (orders, collected/authorized revenue, tomorrow deliveries, pending fulfillment, registered customers, published products, low-stock count), recent orders, storefront readiness |
| Products | `src/components/admin/ProductManagementPanel.tsx` | `POST /api/admin/products`, `PATCH /api/admin/products/[id]`, `DELETE /api/admin/products/[id]`, `POST /api/admin/upload` | Search/filter, Create/Edit, Publish/Unpublish, Feature toggle, Archive/Delete safely, Image upload to Supabase Storage + studio picker, Base & variant pricing, % and flat discounts, Stock per variant, Preparation options, Storefront visibility preview |
| Categories | `src/components/admin/CatalogInventoryPanels.tsx` | `POST /api/admin/categories`, `PATCH /api/admin/categories/[id]`, `DELETE /api/admin/categories/[id]` | Create/Edit categories, English/Bengali names, slug, sort order, image upload/picker, Show/Hide, safe Archive/Delete |
| Inventory & Pricing | `src/components/admin/CatalogInventoryPanels.tsx` | `POST /api/admin/inventory` | Inline daily selling/purchase price updates (`daily_prices`) and variant stock updates (`product_variants` + `daily_inventory`) |
| Orders & Fulfillment | `src/components/admin/OrdersDeliveryPanels.tsx` | `PATCH /api/admin/orders/[id]` | Search/filter orders, inspect items & address, update order & payment status, cancel with reason (releasing capacity & restoring stock), print & CSV export |
| Delivery Management | `src/components/admin/OrdersDeliveryPanels.tsx` | `POST /api/admin/delivery` | Service areas (`service_areas`), delivery fees, minimum order, free delivery threshold, localities, schedule & cutoffs, closures, date capacity overrides |
| Offers, Banners & Coupons | `src/components/admin/OffersCustomersContentPanels.tsx` | `POST /api/admin/offers`, `DELETE /api/admin/offers` | Homepage promotional banners CRUD (`homepage_banners`), discount coupons CRUD (`coupons` once migration `0003` is applied) |
| Customers, Reviews & Support | `src/components/admin/OffersCustomersContentPanels.tsx` | `PATCH /api/admin/operations` | Customer directory with order counts & lifetime spend, review moderation, support ticket status updates, payments view, customer notifications |
| Website Content & Settings | `src/components/admin/OffersCustomersContentPanels.tsx` | `PATCH /api/admin/operations` | Hero, announcement, about, contact details, business/GST/FSSAI settings, COD & UPI/online payment toggles |
| Reports & Analytics | `src/components/admin/OffersCustomersContentPanels.tsx` | `GET /api/admin/bootstrap` | Live database revenue metrics and delivery-date revenue chart |

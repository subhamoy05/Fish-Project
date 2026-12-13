# TazaMachh Target Architecture

Status: native Next.js frontend routing established; production data integrations pending

## Boundary

The target is a modular monolith using Next.js App Router, Supabase, and server-authoritative commerce operations. The current Vite SPA remains untouched until each route has a verified Next.js replacement.

```text
Browser
  ├─ public storefront and client interactions
  ├─ authenticated customer portal
  ├─ authenticated admin portal
  └─ authenticated delivery portal
        │
        ▼
Next.js App Router
  ├─ Server Components: public reads and SEO surfaces
  ├─ Client Components: existing interactive UI, animations, dialogs, pond/WebGL
  ├─ Route Handlers: webhooks, integration boundaries, explicit APIs
  ├─ Server Actions: validated authenticated mutations where appropriate
  └─ middleware/session boundary: secure Supabase cookie refresh and route guards
        │
        ├─ Supabase Auth / Storage / Realtime
        ├─ PostgreSQL RLS and transactional functions
        ├─ Razorpay (server-only)
        ├─ OTP / WhatsApp / email providers (server-only)
        └─ Maps provider (restricted browser key plus server validation)
```

## Migration rules

- Existing visual components, `src/styles.css`, assets, Framer Motion definitions, Radix Dialog, Lucide icons, and pure business functions are reusable candidates.
- Browser-only APIs must remain inside client components or effects: localStorage, sessionStorage, window, navigator, geolocation, WebGL, and Web Locks.
- Prices, totals, inventory, delivery capacity, payment status, roles, and order status must be calculated or authorized server-side.
- Public environment variables are limited to browser-safe identifiers; service-role, payment, OTP, WhatsApp, email, and monitoring secrets are server-only.
- No production data migration from sample orders, fake reviews, revenue, or demo analytics.
- React Router has been removed; all current public routes are handled by explicit App Router files.

## Initial route map

| Existing route | Target App Router surface | Migration state |
|---|---|---|
| `/` | `app/(storefront)/page.tsx` | Native route |
| `/shop` | `app/(storefront)/shop/page.tsx` | Native route |
| `/product/:id` | `app/(storefront)/product/[id]/page.tsx` | Native route |
| `/cart` | `app/(storefront)/cart/page.tsx` | Native route |
| `/checkout` | `app/(storefront)/checkout/page.tsx` | Native route |
| `/orders` | `app/(storefront)/orders/page.tsx` | Native route |
| `/order/:ref` | `app/(storefront)/order/[ref]/page.tsx` | Native route |
| `/admin` | `app/admin/page.tsx` | Native route; auth pending |
| `/delivery` | Reserved for `app/delivery/page.tsx` | Not implemented |

## Dependency foundation

- Added `next` `16.5.1`.
- Added `@tailwindcss/postcss` `4.3.5`, ESLint 9, `eslint-config-next` `16.5.1`, and `@types/node`.
- Aligned TypeScript to `5.9.3` because `eslint-config-next` 16.5.1 supports TypeScript `<6.1`.
- Kept React `19.3.1`, React DOM `19.3.1`, Tailwind `4.3.5`, Framer Motion, Radix, Lucide, Supabase packages, and Vite during the parallel migration stage.
- React Router and Vite application tooling have been removed after route/build verification.

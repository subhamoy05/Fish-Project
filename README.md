# FreshCatch

FreshCatch is a browser-based demo for ordering market-fresh fish and scheduling morning delivery.

## Run locally

Requires Node.js 22.12+ or a supported newer release.

```sh
npm ci
npm run dev
```

Open the URL printed by Vite. Visit `/shop` to place an order, `/orders` to see orders placed in this browser, and `/admin` to manage demo operations. On Windows, stop the dev server before running `npm ci` again so npm can replace the Lightning CSS binary.

```sh
npm test
npm run build
npm run preview
```

A static host needs an SPA fallback to `index.html` for direct links such as `/admin`.

## Demo behavior

- Cart, orders and settings persist in this browser using localStorage.
- The default cutoff is 10 PM IST. The delivery window defaults to 6–10 AM IST. Admin can configure the window, holidays and daily capacity. Confirmed orders retain their original window.
- Delivery fees, minimums, and free-delivery thresholds are configured per zone. Initial coverage is restricted to active, preliminary locality records.
- Cash on Delivery and UPI are demo selections. Use fictional customer and address details.
- Contact information is illustrative. Product images are AI-generated depictions. Portions are priced by the fish’s weight before cleaning. Legacy cart, order, and settings records are supported.

## Design system

The storefront uses warm ivory, deep forest, sage and gold, with Playfair Display for editorial headings, Inter for interface text, and Hind Siliguri for Bengali. The twelve-column hero, 1440px content width, and semantic tokens are defined in `src/styles.css`.

## Image assets

The built-in image generator created the images under `public/fish`. The hero prompt called for an overhead-style premium fishmonger scene with a whole silver fish, raw tiger prawns, lemon and dill on crushed ice in a dark stone tray. The catalog prompt called for an overhead contact sheet of the eight individual fish varieties on crushed ice, with realistic distinct anatomy and no text. The sheet was cropped into eight independent WebP files.

The updated heroes and market image were made with the built-in image generator. Hero prompt: luxury Bengali seafood editorial with a diagonal silver hilsa, dark crushed ice, prawns, dill, lemon and slate. Market prompt: documentary-style fish market preparation with gloved hands arranging fresh fish on crushed ice. The hero has a 760px mobile WebP variant. The product gallery uses independently cropped close-ups of the same product images.

## Delivery zone demo

1. Start with `npm ci` and `npm run dev`, then open the localhost URL.
2. Select a delivery PIN and approved locality, or choose Continue Browsing. GPS permission is optional.
3. Open `/admin` → **Delivery Management** to edit zones, localities, charges, schedules, capacities, and closures, or print/export the delivery order list.
4. Run `npm test` and `npm run build` to verify the application.

| Zone | PIN | Delivery fee | Minimum | Free from | Daily capacity |
|---|---|---:|---:|---:|---:|
| Sodepur | 700110 | ₹20 | ₹199 | ₹499 | 50 |
| Agarpara | 700109 | ₹25 | ₹199 | ₹499 | 30 |
| Kamarhati | 700058 | ₹30 | ₹199 | ₹599 | 30 |
| Belgharia | 700056 | ₹30 | ₹199 | ₹599 | 40 |

No environment variables or migrations are required for the current demo. For optional reverse lookup, set `NEXT_PUBLIC_REVERSE_GEOCODE_URL` to your HTTPS-compatible endpoint, preferably on the storefront origin. The client sends `lat` and `lon` as query parameters after the customer requests location detection. The endpoint returns JSON such as `{"pin":"700110","locality":"Sodepur"}`. Keep provider credentials on the endpoint and add attribution as required by your chosen provider. FreshCatch does not persist latitude or longitude.

The demo uses the browser clock for IST scheduling and browser storage for delivery and order data. Web Locks serialize order placement within the same origin and browser profile. All non-sample orders except Cancelled or Expired consume capacity for their scheduled date, including Delivered orders. The demo has no administrator authentication, production database, or notification delivery. Use fictional customer information and treat exports as local demo data.

Before launch, confirm locality coverage and aliases, fees and minimums, cutoff and delivery windows, open days, capacities, and cancellation procedures with the business. Connect an authenticated service that validates destinations, uses trusted server time, and reserves capacity transactionally across all customers. Review the reverse-geocoding provider's terms and privacy practices if enabling it.

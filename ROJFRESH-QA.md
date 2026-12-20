# RojFresh route checklist

The Back column records intended destinations. Browser coverage is limited to the cases explicitly marked. Unit coverage does not establish that a signed-in workflow works.

|Route or surface|Goal and action|Back|Source|Coverage / changes|
|---|---|---|---|---|
|/ |Browse fish and select area|Entry|Storefront bootstrap and delivery schedule|Edge widths 320, 360, 370, 390, 430, 768, 1024, 1440 at 800 high. Location prompt dismissed. Compact header, hero, categories, window, grid and footer|
|Menu, search, filter and sort dialogs|Find products and apply filters|Close to caller|Catalogue and URL parameters|Alias unit tests. Dialog interactions unverified|
|/shop?category=, ?q=, ?saved=1, offers and filters|Select a portion or open details|Home or previous results|Live products and saved IDs|Edge compared Catla and কাতলা query URLs. History restoration unverified|
|/product/[id] and Choose options|Choose weight, cut and quantity|Results|Product rates and preparation codes|Sheet and sticky action changed. Interaction unverified|
|Location picker, PIN, map, saved address|Confirm delivery|Caller|Delivery zones and localities|Unit tests only|
|Cart drawer, /cart|Edit lines and continue|Shop|Stored lines and delivery service|Floating cart suppressed on cart route. Unverified|
|/checkout address, payment and review|Confirm and submit once|Previous step or cart|Account, coupons and orders API|Step scrolling changed. No transaction tests|
|/login, /register, ?complete=1, /auth/callback, /auth/reset-password|Sign in, verify or recover|Validated next URL|Supabase Auth|Redirect unit tests only. Recovery noindex|
|/account and tab links, profile, addresses, wishlist, sign out|Manage account and reorder|Account or home|Customer APIs|Reorder checks updated. Unverified|
|/orders, cancellation dialog|View order, cancel or buy again|Account|Customer orders and cancellation API|Buy again added. Eligibility unit tests only|
|/order/[ref]|Reopen and track purchase|Orders|Order API and snapshots|Legacy mapper tests only. Added noindex|
|/#how, /#about, /#faq, support and legal links|Read help or contact store|Home|Website settings and footer|Footer animation removed. Links unverified|
|/admin overview, products, combos, categories, inventory|Inspect and manage catalogue|Overview|Admin bootstrap and catalogue APIs|Active navigation semantics, table styling and noindex. Staff access unverified|
|/admin orders, fulfilment, cancellations, delivery, offers, customers, reviews, support, content|Review and update records|Section list|Admin APIs|Shared styles only. No writes|
|/admin reports, analytics, staff, features, audit and health|Inspect restricted operations|Overview|Role-gated admin and super-admin APIs|Unverified|
|/delivery assigned stops and status|Navigate and update stop|Assigned list|Delivery partner API|Added noindex. Unverified|
|Missing routes, unavailable products and request errors|Recover or retry|Shop or caller|Next and individual services|Unverified|

No migrations applied. Existing legacy contact and legal name retained in platform defaults. The older MyOrdersView storage key remains untouched. The mounted orders route uses OrderHistory. Configure metadataBase with a verified public origin before release. Use isolated accounts, test delivery settings and a sandbox payment provider for remaining checks. No real payment, notification or order was initiated.

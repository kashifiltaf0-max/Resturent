# Screen inventory

Every screen the Restaurant OS needs, grouped by the role that uses it. This is the _map_, not an
instruction to build everything: generation with Stitch happens in batches, and nothing is
implemented until its milestone is current.

**Device targets**

| Surface                | Target                                     | Why                                       |
| ---------------------- | ------------------------------------------ | ----------------------------------------- |
| Guest (`customer-web`) | Mobile-first, 390 × 844 (scales to tablet) | Phones at the table; no app install       |
| Waiter / floor         | Tablet, 1024 × 768 landscape               | Carried while moving                      |
| Cashier / POS          | Tablet or desktop, 1280 × 800              | Touch-friendly, dense                     |
| Kitchen (KDS)          | Landscape 1920 × 1080, dark theme          | Viewed from 2–3 m, hot/steamy environment |
| Management / owner     | Desktop, 1440 × 900                        | Analysis, comparison, configuration       |
| Platform admin         | Desktop, 1440 × 900                        | Occasional, high-consequence operations   |

**Column meanings** — `Stitch batch` = when a screen enters design generation; `M` = milestone that
implements it. Screens marked `—` are later or depend on the schema document.

`M2` in the tables below means the **customer ordering loop**, which the plan tracks as **M2b** after
the 2026-12-01 re-scope (restaurant setup and catalogue management shipped first, as M2). The screens
that M2 shipped are listed in §"Prompt-2 restaurant and catalogue screens — built (M2)"; the ordering
loop's screens are in §"Prompt-3 customer ordering screens — built (M2b)".

---

## Guest (no account required)

| ID         | Screen                              | Route                                    | Purpose                                                                                                   | M      | Stitch |
| ---------- | ----------------------------------- | ---------------------------------------- | --------------------------------------------------------------------------------------------------------- | ------ | ------ |
| SCR-GST-01 | QR entry / session start            | `/t/[tableToken]`                        | Resolve restaurant, branch and table; recover or start a dining session; handle expired or disabled codes | ✅ M2b | 1      |
| SCR-GST-02 | Digital menu                        | `/t/[tableToken]/menu`                   | Browse categories, featured items, availability; the primary guest surface                                | ✅ M2b | 1      |
| SCR-GST-03 | Menu search & filters               | `/t/[tableToken]/menu?q=`                | Find by name, filter by dietary/allergen/price                                                            | M2     | 2      |
| SCR-GST-04 | Product detail sheet                | `/t/[tableToken]/item/[productId]`       | Photos, description, modifiers, portion sizes, add-ons — one full screen on a phone                       | ✅ M2b | 1      |
| SCR-GST-05 | Cart & review                       | `/t/[tableToken]/cart`                   | Quantities, notes, taxes, service charge, final payable amount — every figure server-priced               | ✅ M2b | 1      |
| SCR-GST-06 | Checkout                            | `/t/[tableToken]/checkout`               | Order type, kitchen note, confirmation before submission (payment is M3)                                  | ✅ M2b | 1      |
| SCR-GST-07 | Payment status                      | `/t/[tableToken]/payment`                | Pending / succeeded / failed with retry — distinct from "order placed"                                    | M3     | 2      |
| SCR-GST-08 | Order tracking                      | `/t/[tableToken]/order/[orderId]`        | Received → confirmed → preparing → ready → served, pushed over SSE; polling fallback is labelled          | ✅ M2b | 1      |
| SCR-GST-09 | Feedback & rating                   | `/t/[tableToken]/order/[orderId]/review` | Order-specific rating, food/service split, complaint category, written review                             | ✅ M2b | 2      |
| SCR-GST-10 | Restaurant info                     | `/t/[tableToken]/info`                   | Address, hours, contact, allergen policy                                                                  | M2     | 3      |
| SCR-GST-11 | Account & order history (optional)  | `/account`                               | Saved preferences and past orders, only if the guest opts in                                              | M3     | —      |
| SCR-GST-12 | Session expired / table unavailable | state                                    | Recovery path for stale QR codes; never a dead end — the header explains, the screens refuse to load      | ✅ M2b | 2      |

## Waiter / floor staff

| ID         | Screen              | Route                   | Purpose                                                   | M   | Stitch |
| ---------- | ------------------- | ----------------------- | --------------------------------------------------------- | --- | ------ |
| SCR-WTR-01 | Floor plan          | `/floor`                | Table status, occupancy, session age, assistance requests | M3  | 2      |
| SCR-WTR-02 | Table detail        | `/floor/[tableId]`      | Active session, orders, running total, transfer, close    | M3  | 2      |
| SCR-WTR-03 | Order entry         | `/orders/new`           | Place an order for a table, with modifiers and notes      | M2  | 2      |
| SCR-WTR-04 | Live order board    | `/orders`               | Status of every active order in the branch                | M2  | 2      |
| SCR-WTR-05 | Bill & split        | `/floor/[tableId]/bill` | Split by item or by seat, payment handoff                 | M3  | —      |
| SCR-WTR-06 | Assistance requests | `/assistance`           | Guest "call waiter" queue, acknowledge and resolve        | M3  | —      |

## Cashier / POS

| ID         | Screen            | Route                                  | Purpose                                                                          | M     | Stitch |
| ---------- | ----------------- | -------------------------------------- | -------------------------------------------------------------------------------- | ----- | ------ |
| SCR-CSH-01 | POS dashboard     | `/app/pos`                             | Shift open/close float, today's takings, open bills, bill-a-table                | M3 ✅ | 0      |
| SCR-CSH-02 | Billing interface | `/app/pos/bills/[billId]`              | Frozen lines, add line, discount, split, void, payments so far                   | M3 ✅ | 2      |
| SCR-CSH-03 | Payment method    | `/app/pos/bills/[billId]/payment`      | Cash with change, or card on the simulated terminal; amount and tip              | M3 ✅ | 3      |
| SCR-CSH-07 | Payment status    | `/app/pos/payments/[paymentId]`        | Pending/authorised/captured, capture, cancel, link to refund                     | M3 ✅ | 1      |
| SCR-CSH-04 | Refunds & voids   | `/app/pos/payments/[paymentId]/refund` | Permission-gated, reason required, remaining amount shown, appends to the ledger | M3 ✅ | 3      |
| SCR-CSH-06 | Receipt           | `/app/pos/receipts/[receiptId]`        | Reprint from the frozen snapshot; tax breakdown and method                       | M3 ✅ | —      |
| SCR-CSH-08 | Sales ledger      | `/app/pos/transactions`                | Every capture, refund and authorisation, filterable by method and date           | M3 ✅ | 2      |
| SCR-CSH-05 | Daily closing     | `/app/pos/closing`                     | Takings, refunds, payment mix, drawer count with variance, reconciliation        | M3 ✅ | —      |

**POS screens as built.** Eight screens, hand-built on the `@restaurant-os/ui` tokens rather than
imported from Stitch (the Stitch MCP could not be driven here — see `STITCH_MCP.md`). The "Stitch" column
records the idea the layout came from, not an import. Two target rows moved: "POS order entry" — a
keypad-first walk-in till — is not built, because a counter sale is entered from the guest menu screen and
billed from the dashboard, and there is no offline queue; and voids live on the bill screen rather than a
separate refunds page, because a void and a refund are decisions about one bill.

## Kitchen

| ID         | Screen                  | Route                  | Purpose                                                                                               | M   | Stitch |
| ---------- | ----------------------- | ---------------------- | ----------------------------------------------------------------------------------------------------- | --- | ------ |
| SCR-KDS-01 | Kitchen display         | `/app/kitchen`         | Open tickets by station, age against estimate, delays; one obvious action per card; live over SSE     | M2c | 1      |
| SCR-OPS-01 | Operations board        | `/app/operations`      | Acceptance, progress, lateness, today's takings; attention queue worst-first; live orders             | M2c | 0      |
| SCR-OPS-02 | Incoming orders         | `/app/orders/incoming` | Placed-but-unaccepted orders: accept with a promise, refuse with a reason (and a refund)              | M2c | 2      |
| SCR-OPS-03 | Order history           | `/app/orders/history`  | Date range + status, totals and cancellations for the range                                           | M2c | 3      |
| SCR-OPS-04 | Tables                  | `/app/tables`          | Seated time, running total, food-ready flag, close & release                                          | M2c | 2      |
| SCR-OPS-05 | Refunds & cancellations | `/app/exceptions`      | Refund requests awaiting an authorised decision, and today's cancellations                            | M2c | 1      |
| SCR-KDS-02 | Ticket detail           | `/kds/ticket/[id]`     | Item-level status, notes, station split, cancel visibility                                            | M2  | 2      |
| SCR-KDS-03 | Completed history       | `/kds/history`         | Recently completed tickets, searchable for disputes                                                   | M2  | 3      |
| SCR-KDS-04 | Station settings        | `/settings/kitchen`    | Stations, routing rules, printer/display assignment                                                   | M2  | —      |
| SCR-KDS-05 | Preparation times       | `/app/preparation`     | Per-ticket estimate against actual, worst variance first; estimates are promises, so variance matters | M2c | —      |

## Inventory manager

| ID         | Screen            | Route                        | Purpose                                                  | M   | Stitch |
| ---------- | ----------------- | ---------------------------- | -------------------------------------------------------- | --- | ------ |
| SCR-INV-01 | Stock overview    | `/inventory`                 | Levels vs. thresholds, low-stock and out-of-stock first  | M4  | 3      |
| SCR-INV-02 | Ingredient detail | `/inventory/[ingredientId]`  | Movements ledger, cost history, linked recipes           | M4  | 3      |
| SCR-INV-03 | Stock count       | `/inventory/counts/[id]`     | Blind count entry, variance review, approval             | M4  | —      |
| SCR-INV-04 | Wastage entry     | `/inventory/wastage`         | Record loss with reason codes and cost impact            | M4  | —      |
| SCR-INV-05 | Stock transfer    | `/inventory/transfers/[id]`  | Move stock between branches with dispatch/receive states | M4  | —      |
| SCR-INV-06 | Purchase orders   | `/procurement/orders`        | Draft → approved → sent → received, with totals          | M4  | 3      |
| SCR-INV-07 | Goods receipt     | `/procurement/receipts/[id]` | Receive against a PO, handle short/over delivery         | M4  | —      |
| SCR-INV-08 | Suppliers         | `/procurement/suppliers`     | Supplier list, catalogues, price history                 | M4  | —      |
| SCR-INV-09 | Reorder alerts    | `/inventory/reorder`         | Suggested quantities from usage and lead time            | M4  | —      |

## Branch manager

| ID         | Screen                   | Route                | Purpose                                                      | M   | Stitch |
| ---------- | ------------------------ | -------------------- | ------------------------------------------------------------ | --- | ------ |
| SCR-BRM-01 | Branch dashboard         | `/dashboard`         | Today at a glance: sales, orders, kitchen load, alerts       | M3  | 1      |
| SCR-BRM-02 | Daily sales              | `/reports/sales`     | Hourly/daily totals, payment mix, discounts                  | M3  | 2      |
| SCR-BRM-03 | Menu availability ("86") | `/menu/availability` | Mark items unavailable for the shift, with reason            | M2  | 2      |
| SCR-BRM-04 | Tables & QR codes        | `/settings/tables`   | Create tables, generate/regenerate/disable QR codes          | M2  | 2      |
| SCR-BRM-05 | Employees & roster       | `/staff`             | Staff list, assignments, shift coverage                      | M3  | 3      |
| SCR-BRM-06 | Feedback inbox           | `/feedback`          | Ratings and complaints, categorise, respond, spot recurrence | M4  | 3      |
| SCR-BRM-07 | Branch settings          | `/settings/branch`   | Hours, taxes, service charge, payment methods, printers      | M2  | —      |

## Organization manager

| ID         | Screen                | Route               | Purpose                                                      | M   | Stitch |
| ---------- | --------------------- | ------------------- | ------------------------------------------------------------ | --- | ------ |
| SCR-ORG-01 | Organization overview | `/org`              | All branches, consolidated performance, exceptions           | M5  | 2      |
| SCR-ORG-02 | Branch comparison     | `/org/compare`      | Side-by-side metrics with a shared time range                | M5  | 2      |
| SCR-ORG-03 | Staff & roles         | `/org/access`       | Memberships, role assignment, invitations, permission matrix | M1  | 2      |
| SCR-ORG-04 | Menu & catalogue      | `/org/menu`         | Org-level products, categories, images, recipes              | M2  | 2      |
| SCR-ORG-05 | Pricing & promotions  | `/org/pricing`      | Price lists, branch overrides, scheduled prices, bundles     | M3  | 3      |
| SCR-ORG-06 | Organization settings | `/org/settings`     | Legal entity, currency, locale, tax profile                  | M1  | —      |
| SCR-ORG-07 | Integrations          | `/org/integrations` | Payment providers, POS, accounting connections + health      | M3  | 3      |

## Owner (executive)

| ID         | Screen                 | Route                     | Purpose                                                                                   | M   | Stitch |
| ---------- | ---------------------- | ------------------------- | ----------------------------------------------------------------------------------------- | --- | ------ |
| SCR-OWN-01 | Executive dashboard    | `/owner`                  | Business health: revenue, margin, order volume, branch ranking, AI highlights             | M5  | 1      |
| SCR-OWN-02 | Financial analytics    | `/owner/finance`          | Sales, discounts, refunds, taxes, cost of goods, contribution, expenses                   | M5  | 2      |
| SCR-OWN-03 | Product profitability  | `/owner/menu-performance` | Contribution per item, winners and losers, price sensitivity                              | M5  | 2      |
| SCR-OWN-04 | Customer analytics     | `/owner/customers`        | Repeat rate, spend, cohort trends, consent coverage                                       | M5  | 3      |
| SCR-OWN-05 | AI assistant           | `/owner/assistant`        | Conversational analytics: grounded answers with figures, scope, timeframe and limitations | M6  | 1      |
| SCR-OWN-06 | Forecasts              | `/owner/forecasts`        | Demand and purchasing forecasts, clearly labelled as estimates                            | M6  | 3      |
| SCR-OWN-07 | Approvals              | `/owner/approvals`        | Review and approve/reject AI-proposed actions                                             | M6  | 3      |
| SCR-OWN-08 | Subscription & billing | `/owner/subscription`     | Plan, usage, invoices, payment method                                                     | M7  | —      |
| SCR-OWN-09 | Audit log              | `/owner/audit`            | Who did what, when, from where; filterable, exportable                                    | M1  | —      |

## Platform administrator

| ID         | Screen                | Route                       | Purpose                                                                                 | M   | Stitch |
| ---------- | --------------------- | --------------------------- | --------------------------------------------------------------------------------------- | --- | ------ |
| SCR-PLT-01 | Organizations         | `/admin/organizations`      | Every tenant, plan, status, usage                                                       | M7  | —      |
| SCR-PLT-02 | Organization detail   | `/admin/organizations/[id]` | Subscription, branches, support actions (no access to financial detail without consent) | M7  | —      |
| SCR-PLT-03 | Plans & subscriptions | `/admin/plans`              | Plan catalogue, limits, feature flags                                                   | M7  | —      |
| SCR-PLT-04 | Platform health       | `/admin/health`             | Service status, error rates, queue depth, provider incidents                            | M7  | —      |
| SCR-PLT-05 | Support & audit tools | `/admin/support`            | Impersonation requests (logged, time-boxed), audit search                               | M7  | —      |

---

## Shared system screens (all roles)

| ID         | Screen                 | Route              | Purpose                                          |
| ---------- | ---------------------- | ------------------ | ------------------------------------------------ |
| SCR-SYS-01 | Sign in                | `/sign-in`         | Email/password, plus SSO when configured         |
| SCR-SYS-02 | Password reset         | `/reset-password`  | Request and complete a reset                     |
| SCR-SYS-03 | Accept invitation      | `/invite/[token]`  | Join an organization with a role                 |
| SCR-SYS-04 | Branch / role switcher | global             | Change scope without signing out                 |
| SCR-SYS-05 | Profile & preferences  | `/account/profile` | Name, language, theme, notification settings     |
| SCR-SYS-06 | Notifications          | global panel       | Operational alerts and approval requests         |
| SCR-SYS-07 | Error / offline        | boundaries         | Recoverable failures, offline notice for POS/KDS |
| SCR-SYS-08 | Design system          | `/design`          | **Exists today** — tokens and primitives         |

---

## Prompt-1 foundation screens — built (M1)

The eleven screens requested for the platform foundation exist in `apps/management-web` and call the
real API. Stitch could not be driven in this environment (no MCP client, no API key — see
[`STITCH_MCP.md`](STITCH_MCP.md) §"If Stitch output is consistently unusable"), so they were built
directly in code on `@restaurant-os/ui`. Every one of them uses the same tokens, `Card`, `Field`,
`Input`, `Select`, `Button`, `Badge` and `SurfaceNotice` primitives.

| #   | Screen                   | Route                        | Screen id  | Notes                                                                           |
| --- | ------------------------ | ---------------------------- | ---------- | ------------------------------------------------------------------------------- |
| 1   | Sign in                  | `/sign-in`                   | SCR-SYS-01 | Email/password; errors and loading states; already-signed-in redirect           |
| 2   | Account registration     | `/register`                  | SCR-SYS-02 | Creates the account, then sends the user to onboarding                          |
| 3   | Forgot password          | `/forgot-password`           | SCR-SYS-02 | Identical response whether or not the address exists                            |
| 3b  | Reset password           | `/reset-password?token=`     | SCR-SYS-02 | Token from the email link                                                       |
| 4   | Organization onboarding  | `/onboarding`                | SCR-OWN-00 | Creates the first organization, mints the settings row, binds the token         |
| 5   | Create restaurant        | `/app/restaurants/new`       | SCR-OWN-02 | Brand under the organization (ADR-0008)                                         |
| 6   | Create branch            | `/app/branches/new`          | SCR-OWN-03 | Requires a restaurant; duplicate `code` → 409 shown inline                      |
| 7   | Organization settings    | `/app/settings/organization` | SCR-OWN-06 | Profile + contact/regional; read-only when the role lacks `organization.update` |
| 8   | User management          | `/app/team`                  | SCR-OWN-07 | Roster, invite, change roles, remove — each gated on a permission               |
| 9   | Role and permission view | `/app/roles`                 | SCR-OWN-08 | System roles with their permission sets                                         |
| 10  | Branch selector          | app shell header             | SCR-SYS-04 | Switches the active organization; branch scope shown per token                  |
| 11  | User profile and account | `/app/account`               | SCR-SYS-05 | Profile fields and password change                                              |

Route deviations from the tables above are deliberate and permanent: the accepted-invitation page is
`/accept-invitation?token=` (a query parameter survives an email client that rewrites paths less
reliably than it rewrites query strings), and authenticated screens live under the `/app/*` segment so
a single layout can enforce the session guard.

---

## Prompt-2 restaurant and catalogue screens — built (M2)

Thirteen screens, all in `apps/management-web` under `/app/*`, all calling the real API. Each one has a
loading, empty and error state, and every mutating control is hidden when the role lacks the permission
_and_ rejected server-side when it is called anyway.

| #   | Screen                    | Route                                          | Screen id            | Notes                                                                                            |
| --- | ------------------------- | ---------------------------------------------- | -------------------- | ------------------------------------------------------------------------------------------------ |
| 1   | Restaurant overview       | `/app/restaurant`                              | SCR-ORG-04           | Counts of categories, products, menus, tables; the entry point to every setup surface            |
| 2   | Restaurant profile editor | `/app/restaurant/profile`                      | SCR-ORG-04           | Cuisine, description, contact, address, timezone; logo and cover upload                          |
| 3   | Branch settings           | `/app/branches/[branchId]/settings`            | SCR-BRM-07           | Channels, service charge + taxability, default menu, QR ordering, receipt footer                 |
| 4   | Operating hours           | `/app/branches/[branchId]/hours`               | SCR-BRM-07           | Seven days in the branch timezone; "open now" badge                                              |
| 5   | Floor and tables          | `/app/branches/[branchId]/floor`               | SCR-BRM-04           | Seating areas, tables with seats and live status, move a table between areas                     |
| 6   | Menu dashboard            | `/app/restaurant/menus`                        | SCR-BRM-03           | Drafts vs published, item counts, publish from the list                                          |
| 7   | Menu builder              | `/app/restaurant/menus/[menuId]`               | SCR-BRM-03           | Ordered sections, add products, per-item price override and visibility, publish                  |
| 8   | Menu preview              | `/app/restaurant/menus/[menuId]/preview`       | SCR-BRM-03           | Renders the **published snapshot** for a chosen version — not the draft                          |
| 9   | Category management       | `/app/restaurant/categories`                   | SCR-ORG-04           | Inline rename, archive, ordering                                                                 |
| 10  | Product listing           | `/app/restaurant/products`                     | SCR-ORG-04           | Search, category filter, availability, price, price history per product                          |
| 11  | Create / edit product     | `/app/restaurant/products/new`, `/[productId]` | SCR-ORG-04           | Base price, variants, modifier groups, image upload                                              |
| 12  | Modifier management       | `/app/restaurant/modifiers`                    | SCR-ORG-04           | Groups with min/max/required plus their options and signed price deltas                          |
| 13  | Pricing and tax           | `/app/restaurant/pricing`                      | SCR-ORG-05 (partial) | Tax rates with one default per organization, inclusive/exclusive; the server owns the arithmetic |
| 13b | QR code management        | `/app/branches/[branchId]/qr-codes`            | SCR-BRM-04           | Generate per table (token shown once), download SVG, revoke; lists tables still without a code   |

Two screens in the inventory are intentionally **not** built yet: SCR-BRM-03's "86" availability board
(the toggle exists on the product, the shift-level board belongs with M2b) and SCR-ORG-05's scheduled
prices and bundles.

---

## Prompt-3 customer ordering screens — built (M2b)

Ten guest screens and two staff screens, all calling the real API — no mocked data path anywhere.
Guest screens live in `apps/customer-web` under `/t/[token]`, so the table context survives navigation
and a reload; the basket is browser state bound to that token and every price shown is the server's.

**Design note, stated plainly:** these screens were hand-built on `@restaurant-os/ui`. Google Stitch
could not be driven from this environment (see `docs/design/STITCH_MCP.md` and `AUDIT.md` §B3), so no
generated design assets exist and none are claimed.

| #   | Screen                 | Route                               | Notes                                                                                                    |
| --- | ---------------------- | ----------------------------------- | -------------------------------------------------------------------------------------------------------- |
| 1   | Restaurant landing     | `/t/[token]`                        | Restaurant, branch, table, open/closed badge, in-progress orders, one tap to the menu                    |
| 2   | Menu with categories   | `/t/[token]/menu`                   | Sticky category strip, prices beside names, sold-out badges, one-tap add for items without choices       |
| 3   | Product detail         | `/t/[token]/item/[productId]`       | Photo, description, "from" price for variant items                                                       |
| 4   | Modifier selection     | same route, options section         | Portion radios, required/optional groups with min/max enforced client-side and again server-side         |
| 5   | Cart                   | `/t/[token]/cart`                   | Quantity steppers, per-line remove, live server quote with service charge and tax lines                  |
| 6   | Checkout               | `/t/[token]/checkout`               | Full review, kitchen note, one submit button; idempotency key pinned per attempt                         |
| 7   | Order confirmation     | `/t/[token]/order/[orderId]`        | "Sent to the kitchen", order number, itemised bill, live indicator                                       |
| 8   | Live order tracking    | same route                          | SSE `snapshot`/`status` frames, vertical timeline, `aria-live` announcements, polling fallback           |
| 9   | Order history          | `/t/[token]/orders`                 | Every order in this sitting, newest first, each row opens its tracker                                    |
| 10  | Review submission      | `/t/[token]/order/[orderId]/review` | Overall rating in one tap, optional food/service/category/comment; offered only once the order is served |
| 11  | Staff live order board | `/app/orders`                       | The single next action per ticket, 15 s self-refresh, cancel behind its own permission and a reason      |
| 12  | Staff order detail     | `/app/orders/[orderId]`             | Items, money breakdown, history, next action, cancel with reason                                         |
| 13  | Staff review list      | `/app/reviews`                      | Average, count, ratings and comments beside the order they belong to (read-only in M2b)                  |

The inventory's SCR-GST-03 (menu search/filters), SCR-GST-07 (payment status), SCR-GST-10 (restaurant
info) and SCR-GST-11 (guest account) are **not** built. Search is unnecessary for a single-menu
restaurant at this size, payment is M3, and a guest account contradicts the no-sign-in premise of QR
ordering.

---

## Stitch batch 1 (the first eight screens to generate)

Chosen because they cover all four device classes, the two most important journeys (guest ordering,
kitchen execution) and the two most-used management surfaces — enough to validate the design language
before generating fifty screens against it.

| #   | Screen                          | Why it is first                                                            |
| --- | ------------------------------- | -------------------------------------------------------------------------- |
| 1   | SCR-GST-02 Digital menu         | The product's shop window; establishes imagery, type scale and card rhythm |
| 2   | SCR-GST-04 Product detail sheet | Modifiers and allergens are the densest guest interaction                  |
| 3   | SCR-GST-05 Cart & review        | Money presentation, tax/service charge breakdown                           |
| 4   | SCR-GST-08 Order tracking       | Status language that must match KDS vocabulary exactly                     |
| 5   | SCR-KDS-01 Kitchen display      | Dark, glanceable, timer-driven; a completely different visual mode         |
| 6   | SCR-BRM-01 Branch dashboard     | Dense desktop layout and the core management components                    |
| 7   | SCR-OWN-01 Executive dashboard  | Multi-branch comparison, charts, AI highlights                             |
| 8   | SCR-OWN-05 AI assistant         | The product's differentiator; must feel grounded, never chat-gimmicky      |

Deliberately **not** in batch 1: anything requiring entities from the pending
`DATABASE_SCHEMA.md` (inventory counts, purchase orders, permissions matrix), and anything with an
unresolved interaction model (split bills, shift reports).

## Naming and IDs in code

Screen ids are stable and used in commit messages, the tracker and Stitch project notes:
`SCR-<ROLE>-<NN>`. When a screen is implemented, its route is added to the table and its status moves
to _implemented_ in the tracker.

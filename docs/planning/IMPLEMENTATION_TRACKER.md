# Implementation tracker

Single place to see what is built, what is next and what is blocked. It is the working subset of
[`../DEVELOPMENT_MASTER_PLAN.md`](../DEVELOPMENT_MASTER_PLAN.md), which is now authored and
authoritative: milestone scope, deliverable IDs (`M1-01`…`M1-11`, `M2-01`…`M2-12`) and acceptance
criteria live there,
and this file tracks their state. Where the two disagree, the plan wins until it is amended.

**Update rule:** the tracker is updated in the same pull request that changes a status. A task is
`Done` only when its acceptance criteria are met and its tests pass in CI.

## Status legend

| Status         | Meaning                                |
| -------------- | -------------------------------------- |
| ✅ Done        | Merged, tested, no known gaps          |
| 🚧 In progress | Actively being implemented             |
| ⏭ Next         | Ready to start; dependencies satisfied |
| ⛔ Blocked     | Cannot start; blocker named            |
| ⏸ Deferred     | Deliberately postponed, reason named   |

## Milestones

| ID  | Milestone                 | State            | Exit criteria                                                                                                   |
| --- | ------------------------- | ---------------- | --------------------------------------------------------------------------------------------------------------- |
| M0  | Engineering foundation    | ✅ **Complete**  | Repo, tooling, DB + migrations, env management, lint/types/tests, API docs, design system, screen inventory, CI |
| M1  | Platform core             | ✅ **Complete**  | Auth, organizations, branches, memberships, RBAC, audit log — with tenant-isolation tests                       |
| M2  | Restaurant & catalogue    | ✅ **Complete**  | Restaurant profile, hours, tables, QR, categories, products, modifiers, menus, publishing, price history        |
| M2b | Customer ordering loop    | ✅ **Complete**  | QR → menu → cart → order → kitchen → tracked status, end to end                                                 |
| M3  | Payments, billing and POS | ✅ **Complete**¹ | Provider seam (no live provider), bills, refunds, receipts, shifts, ledger, daily closing                       |
| M4  | Inventory and procurement | ⏸ Deferred       | Ingredients, recipe versioning, stock movements, purchasing, wastage, reconciliation                            |
| M5  | Business intelligence     | ⏸ Deferred       | Financial calculations, profitability, branch analytics, customer insights                                      |
| M6  | AI intelligence           | ⏸ Deferred       | Tool registry, grounded analytics, recommendations, forecasting, approvals                                      |
| M7  | Production readiness      | ⏸ Deferred       | Multi-branch hardening, load/security testing, offline resilience, backup restore, pilot                        |

¹ Complete against a **simulated** provider: the adapter seam, webhooks, idempotency and the ledger are
built and tested, but no live processor is configured or reachable from this environment, so no live
payment is claimed to work. Employee records (M3-07) remain with WS-18.

Milestone contents, deliverables and exit criteria are defined in
[`../DEVELOPMENT_MASTER_PLAN.md`](../DEVELOPMENT_MASTER_PLAN.md) §5. The dependency order above
(schema before product code) is not negotiable: it follows from the PRD's requirement that the domain
model exist before implementation. The three specifications that once gated M1 are now authored —
`SYSTEM_ARCHITECTURE.md`, `DATABASE_SCHEMA.md` and `DEVELOPMENT_MASTER_PLAN.md`, all v1.0.

**M1 deliverables (from the plan):** `M1-01` domain migration + RLS · `M1-02` auth endpoints ·
`M1-03` tenant context · `M1-04` RBAC · `M1-05` branches/settings · `M1-06` invitations ·
`M1-07` audit log · `M1-08` catalogue · `M1-09` management UI · `M1-10` isolation suite · `M1-11` seeds.

---

## M0 — Engineering foundation (complete)

| ID     | Task                                                                              | Owner role         | Status | Evidence                                                                                                             |
| ------ | --------------------------------------------------------------------------------- | ------------------ | ------ | -------------------------------------------------------------------------------------------------------------------- |
| FND-01 | Repository audit and stack decision                                               | Lead architect     | ✅     | [`../engineering/AUDIT.md`](../engineering/AUDIT.md), [`../engineering/TECH_STACK.md`](../engineering/TECH_STACK.md) |
| FND-02 | pnpm workspace structure (`apps/*`, `packages/*`)                                 | DevOps             | ✅     | `pnpm-workspace.yaml`, [`../engineering/REPOSITORY_STRUCTURE.md`](../engineering/REPOSITORY_STRUCTURE.md)            |
| FND-03 | Shared TypeScript configuration (strict)                                          | Backend architect  | ✅     | `tsconfig.base.json`                                                                                                 |
| FND-04 | ESLint + Prettier across all workspaces                                           | QA                 | ✅     | `eslint.config.js`, `.prettierrc.json`, `pnpm lint` clean                                                            |
| FND-05 | Environment management and validation                                             | Backend architect  | ✅     | `.env.example` ×3, `apps/api/src/platform/config/env.ts`, fail-fast tests                                            |
| FND-06 | Database connectivity (dual driver)                                               | Database engineer  | ✅     | `packages/database/src/client.ts`, readiness probe test                                                              |
| FND-07 | Migration tooling and foundation migration                                        | Database engineer  | ✅     | `migrations/0000_foundation.sql`, `pnpm db:migrate`, replay test                                                     |
| FND-08 | Database CLI (migrate/reset/seed/status/ping)                                     | Database engineer  | ✅     | `packages/database/src/cli.ts`                                                                                       |
| FND-09 | API skeleton: composition root, plugins, lifecycle                                | Backend architect  | ✅     | `apps/api/src/app.ts`, `src/server.ts`                                                                               |
| FND-10 | Error contract and handler                                                        | Backend architect  | ✅     | `src/platform/errors/*`, 4 tests                                                                                     |
| FND-11 | Structured logging with redaction and correlation                                 | Backend architect  | ✅     | `src/platform/logging/logger.ts`, request-id test                                                                    |
| FND-12 | Health and readiness endpoints                                                    | Backend architect  | ✅     | `src/modules/health/health.routes.ts`, 5 tests                                                                       |
| FND-13 | Shared HTTP contracts (TypeBox)                                                   | Backend architect  | ✅     | `packages/contracts`, 4 tests                                                                                        |
| FND-14 | OpenAPI generation + Swagger UI + committed artefact                              | Backend architect  | ✅     | `docs/api/openapi.json`, `/docs`, generation test                                                                    |
| FND-15 | Design tokens (two-layer, dark mode)                                              | Frontend architect | ✅     | `packages/design-tokens`, `/design`                                                                                  |
| FND-16 | UI primitives + living gallery                                                    | Frontend architect | ✅     | `packages/ui` (8 exports), 4 tests                                                                                   |
| FND-17 | Guest and management app shells                                                   | Frontend architect | ✅     | `apps/customer-web`, `apps/management-web`, both build                                                               |
| FND-18 | API proxy wiring from web apps                                                    | Frontend architect | ✅     | `next.config.ts` rewrites, `/health` proxied                                                                         |
| FND-19 | Screen inventory by role                                                          | Product/design     | ✅     | [`../design/SCREEN_INVENTORY.md`](../design/SCREEN_INVENTORY.md)                                                     |
| FND-20 | Stitch preparation (prompt template, DESIGN.md, MCP notes)                        | Product/design     | ✅     | [`../design/`](../design/)                                                                                           |
| FND-21 | CI pipeline (lint, format, types, tests, builds, migration replay, real Postgres) | DevOps             | ✅     | `.github/workflows/ci.yml`                                                                                           |
| FND-22 | Docker Compose for PostgreSQL + Redis (developer opt-in)                          | DevOps             | ✅     | `infrastructure/docker/docker-compose.yml`                                                                           |
| FND-23 | Definition of done, coding standards, testing strategy                            | Lead architect     | ✅     | `docs/engineering/`                                                                                                  |

---

## M1 — Platform core (complete)

Scope per [`../DEVELOPMENT_MASTER_PLAN.md`](../DEVELOPMENT_MASTER_PLAN.md) §M1. The two deliverables M1
deferred — the catalogue (M1-08) and the catalogue screens (part of M1-09) — were delivered in M2; the
rows below record where.

| ID     | Deliverable               | Status | Evidence                                                                                                                                                                                                                        |
| ------ | ------------------------- | ------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| M1-01  | Domain migration + RLS    | ✅     | `packages/database/migrations/0001_platform_foundation.sql` (17 tables, 10 RLS-enabled/forced), `0002_auth_lookup_functions.sql`; replay test in `packages/database/test/migrations.test.ts`                                    |
| M1-02  | Auth endpoints            | ✅     | `apps/api/src/modules/auth/` — register, login, refresh (rotating, revoking), logout, forgot/reset, accept invitation; `test/auth.test.ts` + `test/invitations.test.ts`                                                         |
| M1-03  | Tenant context            | ✅     | `src/platform/http/{context,tenant-guard}.ts`; foreign tenant → `404`; `test/tenancy.test.ts`                                                                                                                                   |
| M1-04  | RBAC                      | ✅     | Route-level `authorize('<permission>')`, 32 seeded permissions (21 M1 + 11 M2), 4 system roles; `test/rbac.test.ts` allows and denies per role                                                                                  |
| M1-05  | Branches & settings       | ✅     | Branch CRUD under a restaurant, unique `code` per organization (409 on duplicate), organization settings read/update; branch-scoped tokens limited to their branch                                                              |
| M1-06  | Invitations & memberships | ✅     | Invite → preview → accept, single-use hashed token, expiry, duplicate-member 409, cannot remove own membership, last owner protected, member keeps ≥1 role                                                                      |
| M1-06a | Restaurants               | ✅     | Restaurant layer between organization and branch (ADR-0008); `POST /organizations/:id/restaurants`, per-org unique slug, branches require a restaurant                                                                          |
| M1-07  | Audit log                 | ✅     | `src/platform/audit/record.ts`; actions `organization.created/updated`, `restaurant.created`, `member.invited`, `profile.updated`, `password.changed`; UPDATE/DELETE denied at the DB level (42501)                             |
| M1-08  | Catalogue                 | ✅     | Delivered in M2: `apps/api/src/modules/catalog/`, 7 tables in `0003_catalog_menus_and_floor.sql`; see §M2                                                                                                                       |
| M1-09  | Management UI             | ✅     | Eleven Prompt-1 screens built on `@restaurant-os/ui` against the real API: sign-in, register, forgot/reset password, onboarding, create restaurant, create branch, organization settings, team, roles, branch selector, account |
| M1-10  | Tenant isolation suite    | ✅     | `apps/api/test/{tenancy,rbac,rls}.test.ts` — repository-level scoping and database-level RLS, both asserted                                                                                                                     |
| M1-11  | Seeds                     | ✅     | `seeds/0001_access_control.sql` + `seeds/0002_catalog_permissions.sql` — 32 permissions, 4 system roles; asserted in `packages/database/test/seeds.test.ts`                                                                     |

**Test counts at M1 close:** `apps/api` 48 tests in 10 files · `packages/database` 5 ·
`packages/contracts` 4 · `packages/ui` 4 → **61 passing**. Gates: `pnpm format && pnpm check` plus
`pnpm build`.

**Screens and Stitch.** Google Stitch could not be driven from this environment (no MCP client, no API
key — see `docs/design/STITCH_MCP.md`). The eleven screens were therefore built by hand on the shared
design system, which is the fallback the standing instruction allows. No Stitch output was invented.

---

## M2 — Restaurant setup, menu and catalogue (complete)

Scope per [`../DEVELOPMENT_MASTER_PLAN.md`](../DEVELOPMENT_MASTER_PLAN.md) §M2. **The ordering loop
that the plan originally called M2 is tracked as M2b**; the accepted amendment is recorded in the
plan's §12 change control. M2b is now complete — see the next section.

| ID    | Deliverable                    | Status | Evidence                                                                                                                                                                   |
| ----- | ------------------------------ | ------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| M2-01 | Restaurant profile             | ✅     | `0005_restaurant_profile.sql`; `GET/PATCH /restaurants/:id/profile`; `restaurant/profile/page.tsx` with logo/cover upload                                                  |
| M2-02 | Branch settings & hours        | ✅     | `branch_settings`, `branch_operating_hours`; `GET/PATCH /branches/:id/settings`, `GET/PUT /branches/:id/operating-hours`; `branches/[branchId]/{settings,hours}`           |
| M2-03 | Floor, tables & QR             | ✅     | `seating_areas`, `dining_tables`, `table_qr_codes`; `POST /tables/:id/qr-code` revokes the previous token; `branches/[branchId]/{floor,qr-codes}`                          |
| M2-04 | Catalogue                      | ✅     | `apps/api/src/modules/catalog/` — categories, products, variants, modifier groups/options, tax rates; `restaurant/{categories,products,modifiers,pricing}` screens         |
| M2-05 | Pricing                        | ✅     | `apps/api/src/platform/money.ts` (scale 4/6, half-up) + `POST /menus/:id/price-preview`; arithmetic pinned by `test/menu.test.ts`                                          |
| M2-06 | Menu composition               | ✅     | `menus`, `menu_categories`, `menu_items`, `branch_product_overrides`; `menus/[menuId]` builder with section ordering, overrides and visibility                             |
| M2-07 | Publishing                     | ✅     | `POST /menus/:id/publish` with `validateMenuForPublish`; immutable snapshot in `menu_versions`; `menus/[menuId]/preview` reads the snapshot                                |
| M2-08 | Price history                  | ✅     | `product_price_history` written on every price change; both history tables are `select`/`insert` only for `app_api`                                                        |
| M2-09 | Guest menu                     | ✅     | `GET /public/tables/:token` and `/menu` via `app.table_qr_by_token` / `app.published_menu_for_branch`; `test/menu.test.ts` public cases                                    |
| M2-10 | Management UI                  | ✅     | Thirteen screens on `@restaurant-os/ui` with loading/empty/error states; navigation covers restaurant, menus, products, modifiers, pricing, branch settings/hours/floor/QR |
| M2-11 | Isolation & append-only suites | ✅     | `test/rls.test.ts` covers all 19 M2 tables plus an `information_schema.role_table_grants` assertion on the four append-only tables                                         |
| M2-12 | Tests                          | ✅     | `test/menu.test.ts` 15 cases; `packages/database/test/seeds.test.ts` pins the role matrix                                                                                  |

**Test counts at M2 close:** `apps/api` **65 tests in 11 files** · `packages/database` **8 in 2 files**
· `packages/contracts` 4 · `packages/ui` 4 → **81 passing**. `docs/api/openapi.json` documents **71
paths**. Gates: `pnpm format:check`, `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm build` — all
green; the management app builds **34 routes**.

**Screens (the thirteen Prompt-2 items).** Restaurant overview, profile editor, branch settings,
operating hours, floor and tables, menu dashboard, menu builder, menu preview, category management,
product listing, create/edit product, modifier management, pricing and tax — plus QR code management,
which is both screen 13 and a working surface: the token appears exactly once and is stored only as a
hash.

**Known gaps (deliberate).** No dining sessions (M2b-02), no service-hours gating of the guest menu
(M2b-03), no scheduled menu publishing, no floor-plan geometry, no promotions (schema §C.8 is still
target-only). The customer web app is untouched: guests reach the menu through the public API only.

## M2b — Customer ordering loop, QR to confirmation (complete)

The milestone the product exists for: a guest scans a code on the table, browses the menu, chooses
options, sees exactly what they will pay, places the order once, and watches it move. Scope per
[`../DEVELOPMENT_MASTER_PLAN.md`](../DEVELOPMENT_MASTER_PLAN.md) §M2b; acceptance evidence in
[`../engineering/AUDIT.md`](../engineering/AUDIT.md) §9.

| ID     | Deliverable             | Status | Evidence                                                                                                                                                                                    |
| ------ | ----------------------- | ------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| M2b-01 | Ordering schema         | ✅     | `0006_ordering_and_sessions.sql`: `dining_sessions`, `orders`, `order_items`, `order_item_modifiers`, `order_status_history`, `reviews` + constraints, RLS and 3 `security definer` lookups |
| M2b-02 | Dining sessions         | ✅     | `app.ensure_guest_session` opens a session on the first scan, joins it on later scans, expires `billed` sessions idle for 180 minutes                                                       |
| M2b-03 | Service-hours awareness | ✅     | `branch.isOpenNow` from `modules/menus/opening-hours.ts` (one implementation for the menu, the session and the branch screen)                                                               |
| M2b-04 | Server-side pricing     | ✅     | `modules/menus/pricing.ts`; `POST /public/tables/:token/quote`; variant replaces base, deltas per unit, `allocateProportionally` for order-level tax; no price field in any guest request   |
| M2b-05 | Place an order          | ✅     | `POST /public/tables/:token/orders` → 201; totals snapshotted per line; per-branch `order_number` under `for update`; `trackingToken` returned once, stored as SHA-256                      |
| M2b-06 | Duplicate protection    | ✅     | Unique `(organization_id, idempotency_key)`; replay returns the original order with `x-idempotent-replay: true` and never re-issues the token                                               |
| M2b-07 | Live status             | ✅     | `POST /orders/:orderId/status` (permissioned, audited, outbox event) → SSE `snapshot`/`status` frames per ADR-0007                                                                          |
| M2b-08 | Customer web app        | ✅     | `apps/customer-web` — 10 guest screens under `/t/[token]`, mobile-first, hand-built on `@restaurant-os/ui` (Stitch is not drivable; see the audit)                                          |
| M2b-09 | Reviews                 | ✅     | `POST /public/orders/:trackingToken/review` (served/completed only, once per order) and `GET /reviews?branchId` for staff                                                                   |
| M2b-10 | Staff order board       | ✅     | `/app/orders` live board with the single next action per ticket, `/app/orders/[orderId]` detail, `/app/reviews`                                                                             |
| M2b-11 | Isolation & permissions | ✅     | `test/ordering.test.ts` (17 cases) incl. cross-tenant 404s and the `order.cancel` split; `test/rls.test.ts` covers every tenant table                                                       |

**Test counts at M2b close:** `apps/api` **83 tests in 12 files** · `packages/database` **8 in 2 files** ·
`packages/contracts` 4 · `packages/ui` 4 → **99 passing**. `docs/api/openapi.json` documents **85
paths**. Live acceptance run: `node scripts/acceptance/live-m3.mjs` → **53/53 checks** against a real
API process, including a real SSE push between a staff transition and the guest's stream.

**Screens delivered (the ten Prompt-3 items).** Restaurant landing, menu with category navigation,
product detail with portions and add-ons on the same screen, cart, checkout, order confirmation, live
tracking, order history and review submission — nine routes, because confirmation and tracking are the
same screen in two states, and product detail and the options panel are one screen on a phone. Plus two
management screens: the live order board and the review list.

**Known gaps (deliberate).** No kitchen display system with station routing (that is WS-09 and needs
prep stations, which M2 only modelled); no payment capture — guests pay at the table; reviews can be
read but not replied to; no push/email notifications when an order is ready.

---

## M2c — Kitchen and order operations (complete)

Prompt 4. Full rationale, scope decisions and the defect this milestone found are in
[`../DEVELOPMENT_MASTER_PLAN.md`](../DEVELOPMENT_MASTER_PLAN.md) §M2c and
[`../engineering/AUDIT.md`](../engineering/AUDIT.md) §10.

| ID     | Deliverable               | Status | Evidence                                                                                                                                                                                 |
| ------ | ------------------------- | ------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| M2c-01 | Operations schema         | ✅     | `0007_operations.sql`: `kitchen_stations`, `kitchen_tickets`, `kitchen_ticket_items`, `order_edits`, `order_refunds` + 12 check constraints, RLS forced on all five, append-only revokes |
| M2c-02 | Station routing           | ✅     | `products.station_kind` drives routing; `POST /operations/stations`, `PATCH /operations/stations/:id`; a default station is created once for a branch that has none                      |
| M2c-03 | Accept / refuse           | ✅     | `POST /orders/:id/accept` (tickets, estimate, `accepted_by`, optimistic `version`/`If-Match`), `POST /orders/:id/reject` (`order.cancel`, reason, optional refund request)               |
| M2c-04 | Derived order status      | ✅     | `syncOrderWithTickets` walks legal transitions only; `GET`/`POST /operations/tickets/:id/{start,ready,recall}`; recall increments `recall_count`; machine gained `ready → preparing`     |
| M2c-05 | Kitchen display API       | ✅     | `GET /operations/kitchen/board` (priority then age, items, table, lateness), `GET /operations/branch/:id/preparation` (estimate vs actual variance)                                      |
| M2c-06 | Order edits               | ✅     | `PATCH /orders/:id` — server-priced additions via the same `resolveBasket`, removals re-price, `order_edits` row with reason, refused once ready                                         |
| M2c-07 | Refunds                   | ✅     | `POST /orders/:id/refunds` (capped at the bill), `POST /operations/refunds/:id/decision` (`refund.approve`, no self-approval, single decision)                                           |
| M2c-08 | Board, attention, history | ✅     | `GET /operations/branch/:id/{board,attention,summary,history}`; attention is derived from state, never stored                                                                            |
| M2c-09 | Table service             | ✅     | `GET /operations/branch/:id/tables` (seated time, running total, food ready), `POST /operations/sessions/:id/close` (`session.close`, refuses while cooking)                             |
| M2c-10 | Staff realtime            | ✅     | `GET /operations/branch/:id/stream` — branch-scoped SSE carrying signals only, after the commit                                                                                          |
| M2c-11 | Operations UI             | ✅     | `/app/operations`, `/app/kitchen`, `/app/orders/incoming`, `/app/preparation`, `/app/tables`, `/app/exceptions`, `/app/orders/history` + ticket/refund/priority actions on order detail  |
| M2c-12 | Isolation & permissions   | ✅     | `test/operations.test.ts` (16 cases) incl. cross-tenant 404s, staff vs manager refund split; `scripts/acceptance/live-m2c.mjs` **56/56**; RLS now enforced at runtime (ADR-0009)         |

**Test counts at M2c close:** `apps/api` **99 tests in 13 files** · `packages/database` **8 in 2 files** ·
`packages/contracts` 4 · `packages/ui` 4. `docs/api/openapi.json` documents **105 paths**. Live runs:
`live-m3.mjs` **53/53**, `live-m2c.mjs` **56/56**.

**Gates:** `pnpm lint`, `pnpm format:check`, `pnpm typecheck`, `pnpm test`, `pnpm build` — all green;
`pnpm build` renders **40 management routes** and **11 guest routes**.

**Known gaps (deliberate).** No printer/POS integration for tickets; refunds are authorised but no money
moves until M3; the KDS is a responsive web board, not a dedicated always-on display mode; preparation
estimates are per station, not per product (recipe-level prep times arrive with M4).

---

## M3 — Payments, billing and POS (complete)

Prompt 5. Rationale, the provider caveat and the money model are in
[`../DEVELOPMENT_MASTER_PLAN.md`](../DEVELOPMENT_MASTER_PLAN.md) §M3 and
[`../engineering/AUDIT.md`](../engineering/AUDIT.md) §11.

| ID    | Deliverable          | Status | Evidence                                                                                                                                                                                  |
| ----- | -------------------- | ------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| M3-01 | Provider abstraction | ✅     | `apps/api/src/modules/payments/provider.ts`: one `PaymentProvider` interface, `cash`/`manual`/`simulated` adapters; `stripe` is refused at startup rather than silently downgraded        |
| M3-02 | Webhooks             | ✅     | `POST /payments/webhooks/:provider` — HMAC-SHA256 over the raw body, `payment_webhook_events` unique on `(provider, provider_event_id)`, duplicates keyed on **verified** deliveries only |
| M3-03 | Capture and refunds  | ✅     | Authorise → capture → refund over an append-only `payment_transactions`; refund cannot exceed the captured remainder (DB check + service guard); `payment.refund` is a manager permission |
| M3-04 | Shift reconciliation | ✅     | `pos_shifts` with float, cash, refunds and counted cash; the server computes variance; a shift cannot close twice; `shift.close` needed                                                   |
| M3-05 | Bills and splits     | ✅     | Totals derived from frozen `bill_items`; split sums to the bill total and voids the source; partial payments across methods; a settled bill cannot be voided (409)                        |
| M3-06 | Receipts             | ✅     | One receipt per payment, numbered `R-0001` per branch, with a frozen JSON snapshot; reprint reads the snapshot, never recomputes                                                          |
| M3-07 | Employees            | ⏸      | WS-18, not in this milestone: shifts reference the opening user, not a staff record                                                                                                       |
| M3-08 | Reconciliation       | ✅     | `reconcile()` compares the payment cache with the ledger and reports divergence with a per-payment detail; it never repairs                                                               |
| M3-09 | Money precision      | ✅     | `numeric(14,4)` in the database, decimal strings over the wire, formatting only in the UI                                                                                                 |
| M3-10 | POS UI               | ✅     | `/app/pos` + bill, payment method, payment status, receipt, refund, ledger, closing — eight screens, 40 → 48 routes                                                                       |
| M3-11 | No card data         | ✅     | No PAN/CVV/expiry column anywhere; payments keep `card_brand`/`card_last4`; a test posts a full PAN + CVV and proves neither is stored nor echoed                                         |
| M3-12 | Demo data            | ✅     | `scripts/acceptance/seed-demo.mjs` opens a shift, bills a table, takes cash with change and a simulated card payment, so the screens are not empty on first run                           |

**Test counts at M3 close:** `apps/api` **111 tests in 14 files** · `packages/database` **8 in 2 files** ·
`packages/contracts` 4 · `packages/ui` 4. `docs/api/openapi.json` documents **128 paths**. Live runs:
`live-pos.mjs` **106/106**, `live-m3.mjs` 53/53, `live-m2c.mjs` 56/56.

**Gates:** `pnpm lint`, `pnpm format:check`, `pnpm typecheck`, `pnpm test`, `pnpm build` — all green;
`pnpm build` renders **48 management routes** and **11 guest routes**.

**Known gaps (deliberate).** No live provider (see the caveat above); receipts are print-ready HTML with a
snapshot, not PDFs; no outbox-driven payment notifications; no printer or cash-drawer hardware integration;
staff attribution on a shift is a user, not an employee record; and there is no browser end-to-end test for
the till because no browser is available here — the eight screens were compiled and exercised through the
API contract only.

---

## Workstreams

Twenty-one workstreams from the Master Plan brief. "Owner" is the responsibility area, not a person.

| WS    | Workstream                   | Scope                                                            | M       | State | Depends on    |
| ----- | ---------------------------- | ---------------------------------------------------------------- | ------- | ----- | ------------- |
| WS-01 | Platform foundation          | App skeleton, config, logging, errors, CI, migrations            | M0      | ✅    | —             |
| WS-02 | Identity & access            | Accounts, sessions, MFA readiness, invitations                   | M1      | ✅    | M1-01         |
| WS-03 | Organization & multi-branch  | Tenants, restaurants, branches, settings, scope switching        | M1      | ✅    | M1-01, WS-02  |
| WS-04 | RBAC & audit                 | Roles, permissions, assignments, audit log                       | M1      | ✅    | WS-02, WS-03  |
| WS-05 | Customer experience          | Guest shell, menu, cart, tracking, feedback                      | M2b     | ✅    | WS-07, WS-08  |
| WS-06 | QR & tables                  | Table registry, QR issue/rotate, session lifecycle               | M2, M2b | ✅    | WS-03         |
| WS-07 | Products & menus             | Catalogue, categories, modifiers, pricing, availability          | M1, M2  | ✅    | M1-01         |
| WS-08 | Orders & checkout            | Order lifecycle, snapshots, status history                       | M2b     | ✅    | WS-07         |
| WS-09 | Kitchen display              | Ticket routing, stations, timers, realtime                       | M2c     | ✅    | WS-08         |
| WS-10 | POS                          | Order entry, bills, payments, receipts                           | M3      | ✅    | WS-08, WS-11  |
| WS-11 | Payments                     | Provider abstraction, webhooks, idempotency, refunds             | M3      | ✅    | WS-08         |
| WS-12 | Inventory                    | Ingredients, units, balances, movement ledger                    | M4      | ⏸     | Schema, WS-07 |
| WS-13 | Recipes & BOM                | Versioned recipes, costing, consumption                          | M4      | ⏸     | WS-12         |
| WS-14 | Procurement                  | Suppliers, purchase orders, goods receipt                        | M4      | ⏸     | WS-12         |
| WS-15 | Financial analytics          | Sales, cost, contribution, P&L, derived tables                   | M5      | ⏸     | WS-08, WS-12  |
| WS-16 | Customer management          | Profiles, consent, loyalty, segmentation                         | M5      | ⏸     | WS-02, WS-05  |
| WS-17 | Reviews & marketing          | Feedback, responses, campaigns                                   | M5      | 🚧    | WS-05         |
| WS-18 | Employee management          | Staff records, assignments, shift coverage                       | M3      | ⏸     | WS-03, WS-04  |
| WS-19 | AI intelligence              | Tool registry, grounded retrieval, approvals, evals              | M6      | ⏸     | WS-15         |
| WS-20 | Notifications & integrations | Email/SMS/push, POS/accounting/webhook adapters                  | M3      | ⏸     | WS-01         |
| WS-21 | Infrastructure & QA/security | Deployments, backups, load, tenant isolation, pen-test readiness | M7      | ⏸     | all           |

---

## Next 30 engineering tasks

Ordered by dependency, not by wish. Each item is sized to be one reviewable pull request. `Depends on`
names the deliverable or document that must exist first; nothing here is blocked on a missing
specification any more — T-01…T-03 delivered them.

| ID   | Task                                                                                                 | Priority | Depends on           | Owner             | Acceptance                                                                                  |
| ---- | ---------------------------------------------------------------------------------------------------- | -------- | -------------------- | ----------------- | ------------------------------------------------------------------------------------------- |
| T-01 | Author `SYSTEM_ARCHITECTURE.md` from its brief, ratifying or amending the choices in `TECH_STACK.md` | P0       | —                    | Lead architect    | ✅ [`../SYSTEM_ARCHITECTURE.md`](../SYSTEM_ARCHITECTURE.md) v1.0; ADRs reconciled via 0007  |
| T-02 | Author `DATABASE_SCHEMA.md` (entity inventory, columns, keys, indexes, RLS)                          | P0       | T-01                 | Database engineer | ✅ [`../DATABASE_SCHEMA.md`](../DATABASE_SCHEMA.md) v1.3, 114-table target + 42 implemented |
| T-03 | Author `DEVELOPMENT_MASTER_PLAN.md`; reconcile milestones M1–M7 with this tracker                    | P0       | T-01, T-02           | Eng manager       | ✅ [`../DEVELOPMENT_MASTER_PLAN.md`](../DEVELOPMENT_MASTER_PLAN.md) v1.0; tracker aligned   |
| T-04 | Project conventions: module template, repository pattern, service boundaries                         | P1       | T-01                 | Backend architect | One reference module in `apps/api/src/modules/` documented                                  |
| T-05 | Request context: tenant, branch, user, permissions resolved per request                              | P1       | T-02                 | Backend architect | Middleware + tests for missing/invalid context                                              |
| T-06 | Migrations for `organizations`, `branches`, `users`, `memberships`                                   | P1       | T-02                 | Database engineer | Replayable, FKs and tenant columns present                                                  |
| T-07 | Session authentication (password hashing, tokens, refresh, revocation)                               | P1       | T-06                 | Auth workstream   | Sign-in/out/refresh tests; no plaintext secrets                                             |
| T-08 | RBAC model: roles, permissions, assignment, enforcement helper                                       | P1       | T-06                 | Auth workstream   | Permission matrix tests, including deny-by-default                                          |
| T-09 | Tenant isolation enforcement (RLS policies + `SET LOCAL` per request)                                | P1       | T-06                 | Database engineer | Cross-tenant read/write attempts fail; test suite proves it                                 |
| T-10 | Audit log write path for privileged actions                                                          | P1       | T-08                 | Platform          | Actor, action, target, before/after, request id recorded                                    |
| T-11 | Sign-in, invitation and password-reset screens on the design system                                  | P2       | T-07                 | Frontend          | SCR-SYS-01/02/03 implemented against `@restaurant-os/ui`                                    |
| T-12 | Management shell: navigation, branch/role switcher, empty states                                     | P2       | T-11                 | Frontend          | Shell renders for each role without business data                                           |
| T-13 | Catalogue schema: categories, products, variants, modifiers, price lists                             | P1       | T-02                 | Database engineer | ✅ `0003_catalog_menus_and_floor.sql`; M2-04                                                |
| T-14 | Catalogue CRUD API with validation and OpenAPI                                                       | P1       | T-13                 | Backend           | ✅ `modules/catalog/`; OpenAPI regenerated at 71 paths; M2-04                               |
| T-15 | Menu composition (menus, menu sections, branch availability, timing)                                 | P1       | T-14                 | Backend           | ✅ composition + branch overrides in M2; service-hours timing carried to M2b-03             |
| T-16 | Table registry + QR issue/rotate with signed table tokens                                            | P1       | T-06                 | Backend           | ✅ `modules/floor/`; hashed single-use-per-table tokens; M2-03                              |
| T-17 | Guest menu API (public, rate-limited, cached)                                                        | P1       | T-15                 | Backend           | ✅ `/public/tables/:token[/menu]` from the published snapshot; rate limiting still open     |
| T-18 | Guest menu screen (SCR-GST-02) and product sheet (SCR-GST-04)                                        | P1       | T-17, Stitch batch 1 | Frontend          | ✅ `/t/[token]/menu` and `/t/[token]/item/[productId]`; M2b-08                              |
| T-19 | Cart (client state + server validation of prices and availability)                                   | P1       | T-17                 | Frontend/backend  | ✅ quote + checkout resolve every price; sold-out item → 409; M2b-04/06                     |
| T-20 | Order schema and order lifecycle with status history                                                 | P1       | T-13                 | Database engineer | ✅ `0006`; `assertTransition` returns 409 with the allowed targets; M2b-01/07               |
| T-21 | Order creation API with idempotency keys                                                             | P1       | T-20                 | Backend           | ✅ `POST /public/tables/:token/orders`; replay returns the original; M2b-05/06              |
| T-22 | Kitchen ticket generation and station routing                                                        | P1       | T-21                 | Backend           | ⏭ Kitchen display system; the staff board (M2b-10) covers the loop until stations exist     |
| T-23 | Realtime transport (WebSocket/SSE) with authorisation                                                | P1       | T-22                 | Backend           | ✅ SSE per ADR-0007, addressed by tracking token; reconnect-safe full-order frames; M2b-07  |
| T-24 | KDS screen (SCR-KDS-01) with timers and bump                                                         | P1       | T-22, T-23           | Frontend          | ⏭ Needs T-22; `/app/orders` is the interim board                                            |
| T-25 | Customer order tracking screen (SCR-GST-08)                                                          | P1       | T-21, T-23           | Frontend          | ✅ `/t/[token]/order/[orderId]`; same `OrderStatus` contract as staff; M2b-08               |
| T-26 | Payment provider abstraction + one adapter (sandbox)                                                 | P2       | T-21                 | Payments          | Idempotent capture, webhook verification, failure recovery                                  |
| T-27 | Branch dashboard (SCR-BRM-01) on derived reporting queries                                           | P2       | T-21                 | Frontend/backend  | Queries do not scan transactional tables unbounded                                          |
| T-28 | OpenAPI client generation for web apps                                                               | P2       | T-14                 | Frontend          | Types generated from the committed spec in CI                                               |
| T-29 | Playwright e2e: QR → order → kitchen → completed                                                     | P2       | T-21…T-25            | QA                | Runs in CI against seeded data                                                              |
| T-30 | Production deployment baseline (containers, migrations gate, backups, monitoring)                    | P2       | T-01                 | DevOps            | Staging deploy from CI with migration check and rollback drill                              |

**Rules for this backlog**

- No task is started while its dependency is unmet — that is how parallel agent work produces
  conflicting implementations.
- Tasks that add a table also add its migration, its tenant columns and its isolation test.
- Tasks that add an endpoint also regenerate `docs/api/openapi.json`.
- Tasks that add a screen also define empty, loading and error states.

---

## Decisions log

Architecture decisions are recorded as ADRs in [`../adr/`](../adr/):

| ADR                                                  | Decision                                                                    |
| ---------------------------------------------------- | --------------------------------------------------------------------------- |
| [0001](../adr/0001-pnpm-workspace-monorepo.md)       | pnpm workspace monorepo with `apps/*` and `packages/*`                      |
| [0002](../adr/0002-fastify-modular-monolith.md)      | Fastify 5 modular monolith, no microservices                                |
| [0003](../adr/0003-drizzle-postgres-pglite.md)       | Drizzle ORM; PostgreSQL in production, PGlite locally and in CI             |
| [0004](../adr/0004-nextjs-tailwind-design-tokens.md) | Next.js 16 + Tailwind v4 + two-layer design tokens                          |
| [0005](../adr/0005-contracts-typebox-zod.md)         | TypeBox for HTTP contracts, Zod for configuration                           |
| [0006](../adr/0006-deferred-infrastructure.md)       | Redis, realtime, AI and analytics deferred to the milestone that needs them |

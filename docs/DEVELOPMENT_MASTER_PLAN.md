# DEVELOPMENT_MASTER_PLAN.md

**Document type:** delivery plan
**Product:** ServeMind — Restaurant OS
**Version:** 1.0 — first authored version
**Status:** Approved for implementation
**Inputs:** [`PRD.md`](PRD.md), [`SYSTEM_ARCHITECTURE.md`](SYSTEM_ARCHITECTURE.md), [`DATABASE_SCHEMA.md`](DATABASE_SCHEMA.md)

This document converts the product requirements into an execution plan: milestones, workstreams,
deliverables, dependencies, acceptance criteria and the rules that keep delivery honest. The daily
working subset lives in [`docs/planning/IMPLEMENTATION_TRACKER.md`](planning/IMPLEMENTATION_TRACKER.md);
where the two disagree, this plan wins until it is amended.

---

## 1. How this plan is used

| Audience       | Use                                                                                          |
| -------------- | -------------------------------------------------------------------------------------------- |
| Engineering    | Take the next `⏭` deliverable, read its acceptance criteria, build it, prove it              |
| Product/design | Confirm each milestone demo covers the promised screens in `docs/design/SCREEN_INVENTORY.md` |
| QA             | Derive test cases from acceptance criteria; no criterion is "done" without a passing test    |
| Stakeholders   | Judge progress by milestone exits, never by percentage-complete claims                       |

**Rules of engagement**

1. A milestone is complete only when **every** exit criterion is demonstrated on a running system.
2. Deliverables are pulled in dependency order; nothing starts while a hard dependency is open.
3. Every deliverable lands as a vertical slice: database → service → API → UI → tests, not a layer alone.
4. Scope enters a milestone only through §12 (change control), never by quiet addition.
5. Blockers are escalated the same day they are found, with options — not absorbed silently.

---

## 2. Delivery principles

| Principle                                   | Consequence for the plan                                                                                                             |
| ------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| **Schema before behaviour**                 | M1 starts with the migration for tenancy/identity/access; no product code before its tables exist                                    |
| **Vertical slices**                         | Each deliverable ends user-visible or API-visible; horizontal "infrastructure-only" sprints are rejected unless they unblock a slice |
| **No mock functionality**                   | Features are either real end-to-end or absent from the build. Fixtures are allowed in tests only                                     |
| **Everything is multi-tenant from day one** | Tenant isolation tests accompany the first endpoint, not a later hardening pass                                                      |
| **Money and stock are append-only**         | No milestone may introduce an update-in-place shortcut on financial or inventory history                                             |
| **AI is last and thin**                     | M6 exposes tools over data that already exists and is already trusted; AI never computes financial truth                             |
| **Offline is designed, not retrofitted**    | M3 introduces the outbox/reconnect discipline that M7 then hardens                                                                   |
| **Reversibility**                           | Every release ships behind an environment flag when it can break the ordering path                                                   |

---

## 3. Workstreams

Twenty-one workstreams, each with a single accountable role. A workstream may span milestones; it never
ships a partial slice into production without its tests.

| WS    | Workstream                   | Accountable      | Scope                                                     | Milestones |
| ----- | ---------------------------- | ---------------- | --------------------------------------------------------- | ---------- |
| WS-01 | Platform foundation          | DevOps           | Skeleton, config, logging, errors, CI, migrations         | M0 ✅      |
| WS-02 | Identity & access            | Backend          | Accounts, sessions, invitations, MFA readiness            | M1         |
| WS-03 | Organization & multi-branch  | Backend          | Tenants, branches, settings, scope switching              | M1         |
| WS-04 | RBAC & audit                 | Backend          | Roles, permissions, assignments, audit log                | M1         |
| WS-05 | Customer experience          | Frontend         | Guest shell, menu, cart, tracking, feedback               | M2, M5     |
| WS-06 | QR & tables                  | Backend          | Table registry, QR issue/rotate, session lifecycle        | M2         |
| WS-07 | Products & menus             | Backend          | Catalogue, categories, modifiers, pricing, availability   | M1, M2     |
| WS-08 | Orders & checkout            | Backend          | Order lifecycle, snapshots, status history                | M2         |
| WS-09 | Kitchen display              | Frontend         | Ticket routing, stations, timers, realtime                | M2         |
| WS-10 | POS                          | Frontend+Backend | Order entry, bills, payments, receipts                    | M3         |
| WS-11 | Payments                     | Backend          | Provider abstraction, webhooks, idempotency, refunds      | M3         |
| WS-12 | Inventory                    | Backend          | Ingredients, units, balances, movement ledger             | M4         |
| WS-13 | Recipes & BOM                | Backend          | Versioned recipes, costing, consumption                   | M4         |
| WS-14 | Procurement                  | Backend          | Suppliers, purchase orders, goods receipt                 | M4         |
| WS-15 | Financial analytics          | Backend+Data     | Sales, cost, contribution, P&L, derived tables            | M5         |
| WS-16 | Customer management          | Backend          | Profiles, consent, loyalty, segmentation                  | M5         |
| WS-17 | Reviews & marketing          | Backend          | Feedback, responses, campaigns                            | M5         |
| WS-18 | Employee management          | Backend          | Staff records, assignments, shift coverage                | M3         |
| WS-19 | AI intelligence              | Backend+ML       | Tool registry, grounded retrieval, approvals, evals       | M6         |
| WS-20 | Notifications & integrations | Backend          | Email/SMS/push, POS/accounting/webhook adapters           | M3, M7     |
| WS-21 | Infrastructure & QA/security | DevOps+QA        | Deployments, backups, load, isolation, pen-test readiness | M0, M7     |

---

## 4. Milestone overview

| ID  | Milestone                  | State                              | Theme                                                                | Exit gate (short)                                                                                 |
| --- | -------------------------- | ---------------------------------- | -------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------- |
| M0  | Engineering foundation     | ✅ **Complete** (commit `7100e78`) | Tooling, DB connectivity, API/health, design tokens, CI              | All quality gates green; readiness probe live                                                     |
| M1  | Platform core              | ✅ **Complete** (commit `96b3497`) | Tenancy, identity, RBAC, branches, catalogue read model              | A user of one tenant cannot read another tenant's data, proven by tests                           |
| M2  | Restaurant & catalogue     | ✅ **Complete** (this milestone)   | Profiles, hours, tables, QR, categories, products, menus, publishing | A manager configures a restaurant, builds a menu and publishes it; a scan opens that table's menu |
| M2b | Customer ordering loop     | ✅ Complete (M2b-07/11 deferred)   | QR → menu → cart → order → status                                    | A guest places an order from a QR and sees it progress to _served_                                |
| M2c | Kitchen & order operations | ✅ Complete                        | Stations, tickets, KDS, edits, refunds, table service                | The kitchen runs the queue on tickets; the guest's status is derived from them, never typed       |
| M3  | Payments, billing and POS  | ✅ **Complete** (no live provider) | Provider seam, bills, refunds, receipts, shifts, ledger              | Money in, money out, shift closes to an explained variance                                        |
| M4  | Inventory and procurement  | ⏸ Deferred                         | Ingredients, recipes, ledger, purchasing, wastage                    | Selling a dish deducts the correct stock at the correct cost                                      |
| M5  | Business intelligence      | ⏸ Deferred                         | Financial analytics, customers, reviews, campaigns                   | Owner dashboard matches independently computed numbers                                            |
| M6  | AI intelligence            | ⏸ Deferred                         | Tool registry, grounded Q&A, recommendations, approvals              | Every AI figure traces to a tool call; no write without approval                                  |
| M7  | Production readiness       | ⏸ Deferred                         | Hardening, load, DR, offline, pilot                                  | Restore drill, load test and security review pass; pilot branch live                              |

**Dependency graph**

```mermaid
graph LR
  M0[M0 Foundation ✅] --> M1[M1 Platform core ✅]
  M1 --> M2[M2 Restaurant & catalogue ✅]
  M2 --> M2b[M2b Ordering loop]
  M2b --> M3[M3 Payments & operations]
  M2b --> M4[M4 Inventory & procurement]
  M3 --> M5[M5 Business intelligence]
  M4 --> M5
  M5 --> M6[M6 AI intelligence]
  M3 --> M7[M7 Production readiness]
  M4 --> M7
  M6 --> M7
```

M3 and M4 can run in parallel once M2b exits; M5 needs both because profitability requires payments and
costs. M6 requires M5 because the AI's authoritative answers read the financial summaries.

---

## 5. Milestone detail

### M0 — Engineering foundation ✅

**Objective:** a repository where feature work is cheap, safe and verifiable.

| Deliverable                                                                  | Evidence                                    |
| ---------------------------------------------------------------------------- | ------------------------------------------- |
| Workspace, strict TypeScript, ESLint/Prettier, Vitest                        | `pnpm check` green                          |
| Environment validation, dual-driver database connectivity                    | fail-fast config tests, `/health/ready` 200 |
| Migrations + CLI (migrate/status/ping/reset/seed)                            | `pnpm db:migrate` idempotent, replay test   |
| API composition root, error envelope, request IDs, pino redaction            | 17 API tests                                |
| Shared TypeBox contracts, OpenAPI artefact, Swagger UI                       | 4 documented paths, no drift                |
| Design tokens + 8 UI primitives + gallery                                    | `/design`                                   |
| Guest and management shells with API proxy                                   | both `next build` green                     |
| Screen inventory and Stitch preparation                                      | `docs/design/`                              |
| CI (verify + real Postgres migration job)                                    | workflow green                              |
| Engineering standards: DoD, coding, testing, API, logging, DB, design system | `docs/engineering/`                         |

**Exit criteria (met):** `format:check`, `lint`, `typecheck`, `test` (30), `build`, `api:openapi`,
`db:migrate` all pass locally and in CI; readiness probe reports the database reachable in < 10 ms.

**Carried forward (deliberate):** no domain tables, no auth, no product screens — by design.

---

### M1 — Platform core ✅

**Objective:** the tenant, identity and access model that every later feature depends on, plus a
read-only catalogue so the first real UI has real data.

**Scope in**

- Migration for `organizations`, `organization_settings`, `restaurants`, `branches`, `users`,
  `user_profiles`, `sessions`, `password_reset_tokens`, `memberships`, `roles`, `permissions`,
  `role_permissions`, `user_role_assignments`, `invitations`, `audit_logs`, `outbox_events` with RLS
  policies and the seed data for permissions and system roles. `branch_settings` and billing tables
  follow with the modules that read them (ADR-0008 adds the restaurant/brand layer).
- Authentication: register, login, refresh with rotation, logout, password reset, invited-user activation.
- Tenant context: short-lived access JWT (`sub`, `org`, `sid`) with roles and permissions re-read per
  request, plus per-transaction `app.organization_id` for RLS.
- Restaurant and branch CRUD, organization switching, organization settings, membership and
  invitation management, role assignment.
- Permission checks enforced server-side on every route; `403` before any data access.
- Catalogue read model: categories, products, variants, modifier groups (read + admin write, no menus yet).
- Audit logging on every mutation (actor, target, before/after, request id).
- Management app: the eleven Prompt-1 screens (sign-in, registration, forgot/reset password,
  onboarding, create restaurant, create branch, organization settings, user management, roles and
  permissions, branch selector, account settings). Catalogue screens land with M1-08.

**Scope out:** menus, pricing lists, QR codes, orders, payments, inventory, AI.

| Deliverable                     | Acceptance criteria                                                                                                                                                                                      |
| ------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| M1-01 Domain migration + RLS    | Applies to empty DB and replays as no-op; every tenant table has RLS enabled and forced; cross-tenant read attempt returns zero rows under test                                                          |
| M1-02 Auth endpoints            | `/api/v1/auth/*` documented in OpenAPI; wrong password and unknown email return the same `401 UNAUTHENTICATED`; refresh rotates and revokes the old session; expired refresh yields `401`                |
| M1-03 Tenant context plugin     | Missing/invalid token → `401`; token for another org cannot access this org's resources (`404`, not `403`, to avoid existence leaks); request id and actor flow into logs and audit                      |
| M1-04 RBAC                      | Every protected route declares a permission; a cashier cannot call owner-only endpoints; role assignment changes take effect on the next request; tests cover allow + deny per role                      |
| M1-05 Branches & settings       | Branch create/update enforces unique `code` per org; branch-scoped queries never return another branch's rows for branch-limited roles                                                                   |
| M1-06 Invitations & memberships | Invite → accept → membership active; expired/used token rejected; removing a member revokes sessions and role assignments                                                                                |
| M1-06a Restaurants              | `POST /organizations/:id/restaurants` creates a brand distinct from the tenant; slug is unique per organization; a branch cannot be created without a restaurant; deleting a brand with sites is refused |
| M1-07 Audit log                 | Every mutation in M1 writes one audit row with actor, action, target, `request_id`; audit rows are immutable (update/delete denied at the DB level)                                                      |
| M1-08 Catalogue                 | Categories/products/variants/modifier groups CRUD with validation; soft delete hides from reads but preserves references; SKU uniqueness per org                                                         |
| M1-09 Management UI             | Login, switcher, roster, catalogue screens call the real API; no placeholder data; unauthorized actions are hidden _and_ rejected server-side                                                            |
| M1-10 Tenant isolation suite    | Automated test proving isolation for every M1 table: attempt to read/write with a foreign `organization_id` fails at repository and RLS level                                                            |
| M1-11 Seeds                     | Permissions, system roles, plans, units of measure seeded idempotently; `pnpm db:seed` twice = same state                                                                                                |

**Dependencies:** M0 complete; `DATABASE_SCHEMA.md` §C.1–C.4, §C.6 (approved, authored); `SYSTEM_ARCHITECTURE.md`
§6–§7 for boundaries.

**Risks:** token/session design churn (mitigate by fixing the contract in M1-02 before UI work); RLS
performance overhead (measure early with `explain analyze` on the isolation suite).

**Demo script:** owner signs up → creates branch → invites manager → manager logs in, sees only their
branch, adds a product → owner views audit log showing both actions.

**Exit criteria:** every M1 deliverable demonstrated; isolation suite green in CI; OpenAPI covers all M1
routes with no drift; management app has no mock data; `pnpm check` green; migration replay green.

---

### M2 — Restaurant setup, menu and catalogue ✅

**Amendment (accepted).** The plan originally called M2 the customer ordering loop. The ordering loop
needs menus that can be published, tables that exist and prices that are validated server-side, so
restaurant setup and catalogue management were separated out and delivered as M2. **This is why the
ordering loop appears below as M2b rather than M3:** renumbering M3–M7 would have invalidated every
forward reference in this plan, the schema document and the tracker, and the milestone order is what
matters, not the labels. Recorded under §12 change control.

**Objective:** an authorized restaurant manager can configure a restaurant, build a menu, assign
tables and publish a working digital menu that a QR code resolves to.

**Scope in (delivered)**

- Restaurant profile: cuisine, description, contact details, address, timezone, currency, logo and
  cover image (`0005_restaurant_profile`).
- Branch-specific settings — order channels, service-charge rate and taxability, default menu, QR
  ordering, receipt footer — and seven-day operating hours evaluated in the branch timezone.
- Seating areas, dining tables and QR codes: opaque token per table, one active code per table, issuing
  a new code revokes the old one, resolution to the correct restaurant/branch/table.
- Categories, products with variants, modifier groups and modifier options, prices, tax rates.
- Menus with ordered sections and per-menu item visibility and price overrides; branch differences only
  through `branch_product_overrides` and `branch_settings.menu_id`.
- Publishing and versioning: an immutable snapshot per published version, plus a full price history for
  every product whose price changes.
- Server-side pricing preview (`POST /menus/:id/price-preview`) proving subtotal, service charge and
  tax arithmetic before anything is written.
- Secure asset handling: magic-byte-sniffed image upload, content-addressed storage, 5 MB cap,
  `nosniff` + sandboxed CSP on retrieval.
- Guest surface: `GET /public/tables/:token` and `GET /public/tables/:token/menu` — the only endpoints
  reachable without a session, both answering from the published snapshot.
- Management app: the thirteen Prompt-2 screens.

**Scope out:** cart, orders, kitchen, payments, POS, inventory, promotions, scheduled/paused menus,
floor-plan geometry.

| Deliverable                          | Acceptance criteria                                                                                                                                                 |
| ------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| M2-01 Restaurant profile             | Profile edits persist; logo/cover uploads reject non-images by content, not by filename; every field is returned on reload                                          |
| M2-02 Branch settings & hours        | Service charge rate is stored at 6-decimal precision; disabling `serviceChargeTaxable` removes the charge from the taxable base; hours round-trip all 7 days        |
| M2-03 Floor, tables & QR             | Table `code` is unique per branch; a QR resolves to the right restaurant, branch and table; re-issuing revokes the previous token (old token → 404)                 |
| M2-04 Catalogue                      | Category/product/variant/modifier CRUD validated server-side; a product in another tenant's scope answers `404`, not `403`                                          |
| M2-05 Pricing                        | Variant price replaces the base price, modifier deltas add per unit, the branch→restaurant→organization tax default resolves in that order; proven by test          |
| M2-06 Menu composition               | Sections orderable; per-menu visibility and price override win over the catalogue; branch overrides affect exactly one branch                                       |
| M2-07 Publishing                     | Empty menus, sections with no visible items and items without a price are refused with the reason named; a published snapshot never changes when the catalogue does |
| M2-08 Price history                  | Every price change appends to `product_price_history`; both history tables are `select`/`insert` only for the app role                                              |
| M2-09 Guest menu                     | `GET /public/tables/:token/menu` returns only published data, no session required, no tenant leakage; unknown/revoked token → `404`                                 |
| M2-10 Management UI                  | Thirteen screens against the real API with loading, empty and error states; unauthorized controls hidden _and_ rejected server-side                                 |
| M2-11 Isolation & append-only suites | Every M2 table is in the tenant-isolation suite; `information_schema.role_table_grants` proves the four append-only tables cannot be updated or deleted             |
| M2-12 Tests                          | Publishing and pricing are covered by automated tests (15 cases); `pnpm check` and `pnpm build` green                                                               |

**Dependencies:** M1 complete; `DATABASE_SCHEMA.md` §C.0.2, §C.6, §C.7, §C.9; ADR-0008.

**Risks:** the published-snapshot model means guests can be served stale prices until the next publish
(accepted: correctness over recency, and publishing is one click); per-menu overrides plus branch
overrides are two mechanisms for the same intent (bounded: an override is branch-local, an item price
is menu-local, and both are visible in the UI).

**Exit criteria (met):** `packages/database` 8/8, `packages/contracts` 4/4, `apps/api` 65/65 across 11
files, `docs/api/openapi.json` at 71 paths, `pnpm check` and `pnpm build` green.

---

### M2b — Customer ordering loop ✅

**Objective:** the first complete revenue path — a guest scans a table QR, orders, and the kitchen
executes it. Everything it needs to read is already published by M2.

**Scope in**

- Dining sessions over the tables and QR codes M2 already issues (open/billed/closed, one open session
  per table), plus table-status transitions.
- Availability: service-hours gating on top of the published menu, and "86-ing" an item for the rest
  of service. Menu composition, per-branch overrides and publishing are **already done in M2**.
- Cart with server-resolved prices; order creation with snapshots, idempotency, status machine
  (`placed → confirmed → preparing → ready → served`, plus `cancelled`).
- Kitchen stations, ticket routing by station, KDS board with timers and bump actions.
- Realtime status for guest and kitchen (SSE), reconnect catch-up.
- Guest app: QR entry, menu, product detail with modifiers, cart, checkout, live status, session bill view.
- Management app: live orders list, order detail, manual confirm/cancel with reason.
- Notification of order events through the outbox (in-app only in M2).

**Scope out:** online payment (pay-at-counter only), POS order entry, refunds, inventory deduction, reviews.

| Deliverable                | Acceptance criteria                                                                                                                                                   |
| -------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| M2b-01 Tables & QR         | QR token is opaque and signed; rotating it invalidates the old code only; scanning an inactive code returns a clear guest-facing error                                |
| M2b-02 Dining sessions     | Second scan of the same table joins the open session; a table cannot have two open sessions (DB constraint proven by test); closing a session is idempotent           |
| M2b-03 Menu & availability | Guest menu reflects only published menus in service hours; marking an item unavailable hides it immediately on next fetch; branch A's changes never affect branch B   |
| M2b-04 Cart                | Client-supplied prices are ignored; editing quantity recomputes totals server-side; abandoned carts expire and do not block ordering                                  |
| M2b-05 Order creation      | Same idempotency key twice produces one order and one set of events; totals equal the sum of persisted line values; `order_status_history` has one row per transition |
| M2b-06 Status machine      | Illegal transitions rejected with `409 CONFLICT`; only permitted actors can transition (guest cannot mark _served_); every transition emits an outbox event           |
| M2b-07 Kitchen tickets     | Items route to the correct station by product config; a ticket for a cancelled item is withdrawn; KDS shows elapsed time and honours station scope                    |
| M2b-08 Realtime            | Guest status updates arrive without polling; a dropped connection reconnects and converges to the current status without duplicate UI entries                         |
| M2b-09 Guest UI            | Complete order placed on a phone-width viewport against the real API; loading/empty/error states implemented; no mocked data paths                                    |
| M2-10 Management UI        | New order appears within 2 s; cancel requires a reason and writes audit; the list survives page reload                                                                |
| M2b-11 E2E test            | Playwright test: scan → order → kitchen bump → guest sees _served_, run in CI against a seeded database                                                               |

**Dependencies:** M2 complete (published menus, tables, QR codes); M1 (tenant context, RBAC); schema §C.9–C.12.

**Delivered (evidence in [`planning/IMPLEMENTATION_TRACKER.md`](planning/IMPLEMENTATION_TRACKER.md) and
[`engineering/AUDIT.md`](engineering/AUDIT.md) §9).** Migration `0006_ordering_and_sessions.sql` adds six
tables, RLS on all of them and three `security definer` lookups (`guest_table_context`,
`ensure_guest_session`, `guest_order_lookup`). The ordering API is live at 85 documented paths: guest
session, quote, order placement with idempotency, tracking by opaque token, SSE stream, review, plus the
staff board, transitions and review list. The customer app ships nine routes covering the ten screens
(confirmation and tracking are one screen in two states; product detail and the options panel share a
screen on a phone). `apps/api` **83 tests across 12 files**, including a real event-stream assertion;
`scripts/acceptance/live-m3.mjs` runs **53 checks** against a running API, including a status change
pushed over SSE to a guest connection.

**Amended in this milestone.** Two items moved out, and the reasons are recorded rather than hidden:

- **M2b-07 kitchen tickets / station routing** is deferred to WS-09. Station config exists on products
  from M2 but tickets require a per-station lifecycle (`tickets`, `ticket_items`, bump, recall) that is
  a milestone of its own. The staff order board (`/app/orders`) executes the loop in the meantime, and
  the guest status vocabulary is the same `OrderStatus` contract, so a KDS can be added without a schema
  change to orders.
- **M2b-11 Playwright E2E** cannot run in this environment: no browser is installed and there is no
  CI browser image yet. The equivalent coverage exists as an API-level acceptance run
  (`scripts/acceptance/live-m3.mjs`, 53 checks over real HTTP including SSE) plus `test/ordering.test.ts`.
  Adding Playwright remains T-29 in the tracker and is not claimed as done.

**Also removed from this milestone by decision:** guest-facing bill/session view (payments are M3) and
"abandoned carts expire" — there are no server-side carts at all; see `DATABASE_SCHEMA.md` §C.0.3.

**Risks:** status-machine disagreement between guest/kitchen (fix the transition table in M2b-06 before UI);
SSE through proxies (verify on the deployment target in M2b-08, not locally only).

**Exit criteria (met, except the deferred browser test):** the loop completes end to end against a real
database — `test/ordering.test.ts` (17 cases) and the 53-check live run; no endpoint returns mock data;
OpenAPI regenerated at 85 paths; gates green. The p95 target has not been measured under a 200-product
dataset: the PGlite development database is the only one available here, and a measurement on it would
not describe production. That measurement belongs with the load tests in M7.

---

### M2c — Kitchen and order operations ✅

**Objective:** everything that happens to an order _after_ the guest has placed it. M2b ended with a
status a manager could push by hand; this milestone gives the kitchen its own unit of work and makes the
order's status a consequence of it.

**Scope in**

- Kitchen stations per branch (`hot`, `cold`, `bar`, `dessert`, `pass`, `other`) with a default prep time,
  and station routing by `products.station_kind`.
- Accepting an order: route every line, open one ticket per station, promise an estimate, record who
  accepted it. Refusing an order with a reason the guest can read, optionally with a refund request.
- Ticket lifecycle: start, ready, recall (with a count), and automatic derivation of the order status.
- Kitchen display: tickets by station, oldest first, rush/VIP ahead, lateness as colour, live over SSE.
- Edits after placement: add or remove lines, re-priced by the server, refused once the food is ready,
  each change recorded in `order_edits` with a reason.
- Refunds: request (capped at the bill), approve or reject with a note and separation of duties.
- Table service: seated time, running total, "food ready" flag, and closing a session (which completes
  served orders and frees the table) with `session.close`.
- Order history and a branch summary: acceptance, progress, lateness, today's takings, attention queue.

**Scope out:** taking payment, moving money for an approved refund (both M3), printer integration, POS
order entry, and any inventory deduction.

| Deliverable              | Acceptance criteria                                                                                                                                                  |
| ------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| M2c-01 Stations          | A station is per branch; duplicate names in one branch are refused; a branch with no stations can still accept an order (a sensible default is created once)         |
| M2c-02 Accept / refuse   | Accepting routes each line by `station_kind` and opens one ticket per station; a second accept is a replay, not a second set of tickets; a stale `If-Match` is a 409 |
| M2c-03 Ticket lifecycle  | Start → order `preparing`; ready on the last ticket → order `ready`; recall puts the ticket and the order back and increments `recall_count`                         |
| M2c-04 KDS board         | Tickets carry their items, table and age; ordering is priority then age; a ticket past its estimate is visually distinct; board updates without a refresh            |
| M2c-05 Order edits       | Added lines are priced by the server from the published menu; removals re-price the bill; every edit appends `order_edits`; edits stop once the food is ready        |
| M2c-06 Refunds           | A request cannot exceed the bill; approval needs `refund.approve`; the requester cannot approve; a decided refund cannot be decided again                            |
| M2c-07 Table service     | A table with food in the kitchen cannot be released; closing a session completes served orders and frees the table; the action is audited                            |
| M2c-08 Overview, history | The board reports acceptance, progress, lateness and today's sales; attention items are derived from state; history answers "what was sold and what it came to"      |
| M2c-09 Tenant isolation  | No operations endpoint answers across tenants, including branch-scoped reads (404, not an empty 200)                                                                 |

**Delivered.** Migration `0007_operations.sql` (5 tables, RLS forced on all five, 12 check constraints,
3 `set_updated_at` triggers, grants and revokes) and `seeds/0004_operations_permissions.sql` (6
permissions → 42). The API grew 20 documented paths (85 → 105) in a new `operations` module; the status
machine gained `ready → preparing` for recall and kept every other edge. `test/operations.test.ts` adds
**16 cases** (99 in `apps/api` across 13 files) and `scripts/acceptance/live-m2c.mjs` runs **56 checks**
against a running API, including a full service: two stations, a split order, a recall, an edit, a refund
decided by someone other than the requester, a refused table release and a completed session. The
management app gained seven screens (operations board, kitchen display, incoming orders, prep times,
tables, refunds & cancellations, order history) plus operational actions on the order detail screen:
34 → 40 routes.

**A defect this milestone found and fixed.** The live acceptance run caught a **cross-tenant read**: a
second organization could fetch another tenant's order detail and kitchen board. The cause was not the
new code's filtering — it was that the application connected as the database owner (a superuser), and
superusers bypass Row-Level Security, so every policy in the schema was decoration; tenant scoping
depended on each query remembering `organization_id`. `withTenant` now drops to the unprivileged
`app_api` role inside the transaction (ADR-0009), which the migrations had already granted and shaped for
exactly this. The whole suite passed unchanged afterwards, the live run now returns 404 across tenants,
and append-only tables are enforced by privilege rather than by convention.

**Exit criteria (met):** `pnpm check` green (99 API tests; database 8/8), `pnpm build` green (40
management routes, 11 guest routes), OpenAPI at 105 paths, live runs 53/53 (M2b) and **56/56** (M2c).

---

### M3 — Payments, billing and POS ✅

**Objective:** money is collected and reconciled, the counter runs on the same data as the guest app.

**Scope in**

- Payment provider abstraction (one live adapter + cash), webhook ingestion with signature verification
  and replay-safe processing, idempotent capture, partial and full refunds with approval.
- POS: shift open/close with float and blind count, bill generation from sessions, split payments,
  receipts (PDF), cash drawer events.
- Receipts and tax lines per branch settings; daily cash reconciliation report.
- Employees, assignments and shift schedules (WS-18), used by POS attribution.
- Outbox-driven notifications for payment success/failure.

**Scope out:** inventory deduction, profitability analytics, delivery integration, offline POS queue.

| Deliverable                | Acceptance criteria                                                                                                                                                   |
| -------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| M3-01 Provider abstraction | Second provider can be added without touching order code; adapter contract covered by tests using a stub provider                                                     |
| M3-02 Webhooks             | Invalid signature rejected and logged; duplicate event processed once (`provider_event_id` unique); out-of-order events converge to correct final state               |
| M3-03 Capture & refunds    | Refund cannot exceed captured amount (DB check + service guard); refund over threshold requires an approver; every refund appears in `payment_transactions` and audit |
| M3-04 Shift reconciliation | Closing a shift computes expected cash from payments; variance is recorded, never adjusted away; a shift cannot close twice                                           |
| M3-05 Bills & splits       | Bill totals equal the sum of its items; splitting across methods sums to the bill total; a bill cannot be voided after capture                                        |
| M3-06 Receipts             | Receipt prints branch details, tax breakdown and payment method; reprint is idempotent and audited                                                                    |
| M3-07 Employees            | Staff records link to optional logins; shift assignment drives POS attribution; terminated staff cannot open a shift                                                  |
| M3-08 Reconciliation job   | Nightly job compares `payments` against `payment_transactions` and reports divergence instead of correcting silently                                                  |

**Delivered.** Migration `0008_payments.sql` adds eight tables — `bills`, `bill_items`, `payments`,
`payment_transactions`, `payment_methods`, `payment_webhook_events`, `receipts`, `pos_shifts` — with RLS
forced on every one, 118 columns across the eight tables, 23 check constraints and three additions to the append-only set
(`payment_transactions`, `receipts`, `bill_items`: eleven tables now reject `UPDATE` and `DELETE` by
privilege). `seeds/0005_payments_permissions.sql` adds nine permissions (42 → 51) and grants them to
owner, administrator, manager and staff — 51/48/40/21 grants respectively. The API grew 23 documented
paths (105 → 128) in a new `payments` module. `test/payments.test.ts` adds **12 cases** (111 across 14
files) and `scripts/acceptance/live-pos.mjs` runs **106 checks** against a running API: a shift, a bill
built from live orders, a cash payment with change, a card payment on the simulated adapter through
authorise → capture, a partial refund, a receipt reprint, a split, a refused void and a close with a
recorded variance. The management app gained eight screens (till, bill, payment method, payment status,
receipt, refund, ledger, closing) — 40 → 48 routes.

**The provider question, stated plainly.** No payment provider is operational. `PAYMENT_PROVIDER` accepts
`none` (cash only), `manual` and `simulated`; setting it to `stripe` is recognised and **refused at
startup** rather than silently falling back, because there are no keys and no network here to test
against. Every API response that describes the provider says so (`mode: 'simulated'`,
`verifiedAgainstProvider: false`), the screens put a banner on screen, and each simulated payment is
stamped `is_simulated` in the database so a demo can never be mistaken for a transaction. The seam is
real — an adapter is a TypeScript interface with five methods, and the contract test runs it against a
stub — but "operational" would be a claim this environment cannot support.

**How the money model works.** `payment_transactions` is the truth: an append-only row for each
authorise, capture, refund, void, chargeback and fee, written only by the service that also moves the
payment. `payments.status` is a read cache derived from those rows; `reconcile()` compares the cache with
the ledger for a branch and **reports** divergence without repairing it, because a reconciler that
silently fixes what it finds is a reconciler that hides a bug. Order status and payment status are
separate state machines: an order can be `served` while its bill is unpaid, and a bill can be `paid`
while a refund sits in `pending` approval. Money is `numeric(14,4)` end to end — no floats, no rounding
in the client — and every mutation carries an idempotency key so a retried tap cannot take two payments.

**Deliberately not delivered.** M3-07 (employee records, assignments, shift schedules) is WS-18 and was
not in this prompt's scope; `pos_shifts` therefore reference the user who opened them, not a staff
record. Receipts are HTML reprint views with a frozen JSON snapshot, not PDFs — a PDF needs a renderer
this environment cannot install and a printer nobody can test. Outbox-driven payment notifications are
not built: the SSE signal tells an open till that something changed, and that is all a screen in this
demo consumes.

**Dependencies:** M2 (orders), M1 (RBAC for approvals); schema §C.13–C.14, §C.4.

**Exit criteria (met, with the provider caveat above):** a demo day runs end to end — guest order → bill →
cash and simulated card payment → receipt → refund → shift close with a variance the manager typed in;
refunds appear in the ledger, the day's summary and the payment mix; webhook replay is deduplicated on
verified deliveries only (`test/payments.test.ts`); and no card field exists in the schema — the payment
row keeps `card_brand` and `card_last4` and nothing else, and a test posts a full PAN and CVV to the cash
endpoint to prove neither is stored nor echoed back.

---

### M4 — Inventory and procurement ⏸

**Objective:** stock and cost become trustworthy — the ledger is the source of truth.

**Scope in**

- Ingredients, units and conversions, inventory locations, initial stock and counts with variance approval.
- Recipe versioning with cost snapshots; automatic consumption on order completion (policy-driven),
  including modifiers; wastage capture with reason codes; transfers between branches.
- Suppliers, supplier products, purchase orders with approval, goods receipts (partial), supplier invoices.
- Reorder suggestions from reorder points and consumption velocity (rule-based, no AI yet).
- Low-stock and expiry alerts; inventory valuation report.

**Scope out:** forecasting, AI purchasing, multi-warehouse beyond branch locations.

| Deliverable             | Acceptance criteria                                                                                                                                               |
| ----------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| M4-01 Ledger            | Every stock change is a movement; `inventory_balances` always equals the sum of movements for the location/ingredient (verified by a reconciliation test)         |
| M4-02 Consumption       | Completing an order deducts exactly the recipe quantities for the active version, with idempotency so a retry cannot double-deduct; modifier ingredients included |
| M4-03 Recipe versioning | Editing a recipe creates a new version; historical orders keep their original cost; at most one active version enforced by the DB                                 |
| M4-04 Counts            | Count submission computes variance against snapshot; approval writes correction movements; approved counts are immutable                                          |
| M4-05 Procurement       | PO approval enforced by permission; receipt can be partial and updates PO received quantities; receiving writes movements with unit cost                          |
| M4-06 Transfers         | Dispatch and receipt are separate, both audited; in-transit stock is visible; a cancelled transfer returns stock                                                  |
| M4-07 Wastage           | Wastage reduces stock and appears in cost of goods; reason codes are mandatory                                                                                    |
| M4-08 Valuation         | Valuation report derives from movements at latest cost; totals reconcile with the P&L cost figure                                                                 |

**Dependencies:** M2 (orders) for consumption; M3 recommended but only for cost reporting; schema §C.15–C.17.

**Risks:** cost method ambiguity (fixed: latest unit cost snapshot at movement time, documented in
`DATABASE_SCHEMA.md` §E.3); negative stock policy needs a product decision per tenant (configurable).

**Exit criteria:** one week of simulated service with stock never drifting from the ledger; cost of
goods for a day reproducible from movements alone; PO → receipt → stock → cost chain demonstrated.

---

### M5 — Business intelligence ⏸

**Objective:** owners can answer "are we making money, and where?" without exporting spreadsheets.

**Scope in**

- `daily_summaries` built from events, rebuildable; frozen `reporting_snapshots` for period comparisons.
- Sales, product mix, category performance, discount and refund analysis, tax summary.
- Cost of goods from inventory movements; gross margin per product and per branch; expense capture;
  contribution and simple P&L.
- Customers: profiles, consent history, loyalty accrual/redemption, segmentation basics.
- Reviews: capture, moderation, responses; complaint categories feeding quality reporting.
- Campaigns (email/SMS through the notification port) with redemption tracking.
- Management dashboards and export (CSV) for the reports above.

**Scope out:** AI narrative answers, forecasting, cross-tenant benchmarks.

| Deliverable               | Acceptance criteria                                                                                                                      |
| ------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| M5-01 Summaries           | Rebuilt from scratch they equal incremental values (property test); a late refund updates the affected day and only that day             |
| M5-02 Sales reporting     | Totals reconcile to the sum of orders for the period with zero difference; timezone boundaries use branch local days                     |
| M5-03 Profitability       | Product margin = (net sales − cogs)/net sales using snapshotted costs; unknown costs are surfaced as _cost incomplete_, never as zero    |
| M5-04 Expenses & P&L      | Expenses by category roll into contribution; report states its basis and period                                                          |
| M5-05 Customers & consent | Consent history is append-only; withdrawn consent blocks marketing sends immediately; loyalty balance equals the sum of its transactions |
| M5-06 Reviews             | One review per order; average rating matches stored reviews; responses are attributed and audited                                        |
| M5-07 Exports             | CSV export matches on-screen figures exactly and records who exported what                                                               |

**Dependencies:** M3 (payments) and M4 (costs) complete; schema §C.18–C.20.

**Exit criteria:** an owner-facing dashboard whose numbers an accountant can independently reproduce
from the transactional tables; every report states period, basis and freshness; no report reads
transactional tables during peak hours.

---

### M6 — AI intelligence ⏸

**Objective:** grounded, permission-aware assistance that answers from the same numbers the dashboards show.

**Scope in**

- Tool registry (`ai_tool_definitions`) over existing services: sales summary, product performance,
  inventory position, wastage, purchase suggestions, staff coverage.
- Conversation with streaming answers, tool calls logged (`ai_tool_executions`) with `result_hash`,
  citations to the tool and period, and `dataSource` + `generatedAt` on every figure.
- Recommendation engine over summaries (menu engineering, waste reduction, staffing) with lifecycle
  (`new → seen → accepted/dismissed`).
- Forecasts (sales, ingredient demand) stored in `ai_forecasts`, clearly labelled as estimates.
- Approvals workflow: AI proposes a purchase order / availability change / price change; a human with
  permission approves or rejects; execution is performed by the owning module with the human as actor.
- Guardrails: no write tools; tenant-scoped tools; prompt-injection screening on customer-supplied text;
  cost and rate limits (`ai_usage_records`); refusal when data is insufficient.
- Evaluation suite: golden questions with expected tool calls and figure ranges, run in CI.

**Scope out:** autonomous actions, model fine-tuning, cross-tenant learning.

| Deliverable            | Acceptance criteria                                                                                                                            |
| ---------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| M6-01 Tool registry    | Adding a tool requires no change to the conversation layer; unknown tool call is rejected, not improvised                                      |
| M6-02 Grounded answers | Every numeric claim in an answer maps to a logged tool execution with a hash; a question outside the tenant's data returns "insufficient data" |
| M6-03 Permissions      | A cashier's AI session cannot retrieve owner-only figures, even if asked directly; denial is logged                                            |
| M6-04 Approvals        | No AI-originated write occurs without an approval row, an approving user and an audit entry; expired approvals cannot execute                  |
| M6-05 Cost control     | Per-org quota enforced; exceeding it degrades gracefully with a clear message                                                                  |
| M6-06 Evals            | Golden set of ≥ 30 questions passes at the agreed threshold; regression blocks merge                                                           |

**Dependencies:** M5 (trusted summaries); schema §C.21.

**Exit criteria:** eval suite green; a demo where an owner asks a question, sees cited figures, approves a
proposed purchase order, and the PO appears with the owner as actor in the audit log.

---

### M7 — Production readiness ⏸

**Objective:** operate the system for real restaurants with confidence.

**Scope in**

- Multi-branch hardening: branch switcher performance, cross-branch permissions, organization-level settings.
- Offline resilience for POS and KDS: queued actions, replay on reconnect, conflict handling, visible sync state.
- Performance: load test at target concurrency, index review, query budgets, caching for hot reads.
- Security: dependency audit, secret rotation procedure, penetration-test readiness checklist, rate limiting.
- Reliability: backups with verified restore drill, migration rollback drill, runbooks, alerting and dashboards.
- Deployment: production environment, zero-downtime deploys, staging parity, feature flags.
- Pilot: one real branch for two weeks with daily review; fix list triaged into follow-up milestones.

**Exit criteria:** restore drill completed inside the RTO with data intact; load test meets PRD targets;
security checklist signed; pilot branch runs a full week without a Sev-1; on-call runbooks published.

---

## 6. Cross-cutting quality gates

**Every pull request**

| Gate          | Requirement                                                               |
| ------------- | ------------------------------------------------------------------------- |
| Format & lint | `pnpm format:check`, `pnpm lint` clean                                    |
| Types         | `pnpm typecheck` across all workspaces                                    |
| Tests         | Unit + integration for changed modules; no skips without a linked issue   |
| Contracts     | Any route change updates `docs/api/openapi.json`; drift fails CI          |
| Migrations    | New migration applies, replays as no-op, and updates `DATABASE_SCHEMA.md` |
| Docs          | Behavioural change updates the relevant doc in the same PR                |

**Every milestone exit**

| Gate          | Requirement                                                                  |
| ------------- | ---------------------------------------------------------------------------- |
| Demo          | Scripted demo on a running deployment, not a slide                           |
| Acceptance    | Every deliverable criterion demonstrated and ticked in the tracker           |
| Isolation     | Tenant isolation suite green for all tables introduced                       |
| Performance   | Documented p95 for the milestone's hot paths, compared to budget             |
| Security      | New endpoints reviewed for authorization and input validation                |
| Observability | New flows emit logs/metrics sufficient to debug a failure without a debugger |

---

## 7. Definition of Done (deliverable level)

A deliverable is done when: the vertical slice works against a real database; authorization is enforced
server-side; errors use the standard envelope; the happy path and at least one failure path are tested;
contracts and docs are updated; the tracker row is ticked with evidence; and a reviewer has confirmed the
acceptance criteria rather than the code's existence.

---

## 8. Release and deployment cadence

| Environment | Purpose                                               | Deploy trigger                                |
| ----------- | ----------------------------------------------------- | --------------------------------------------- |
| Local       | Development with PGlite or Docker Postgres            | on demand                                     |
| Preview     | Per-branch ephemeral environment for review and demos | every push                                    |
| Staging     | Migration rehearsal, load tests, pilot shadow data    | on milestone exit                             |
| Production  | Real tenants                                          | tagged release, migrations as a separate step |

Migrations always run before the new application version, are backwards compatible with the previous
version, and are never bundled into an application boot on production.

---

## 9. Roles and ownership

| Role              | Owns                                        | Decides                                      |
| ----------------- | ------------------------------------------- | -------------------------------------------- |
| Lead architect    | Boundaries, schema, ADRs                    | Architecture changes, spec amendments        |
| Backend engineer  | Services, API, migrations                   | Implementation detail within boundaries      |
| Frontend engineer | Guest/management/POS/KDS apps               | Component structure within the design system |
| Database engineer | Schema, indexes, RLS, performance           | Indexing and query plans                     |
| QA                | Test strategy, E2E, acceptance verification | Whether a criterion is truly met             |
| DevOps            | CI/CD, environments, observability          | Deployment mechanics                         |
| Product/design    | Screen inventory, UX flows                  | Scope priorities within a milestone          |

No deliverable has two accountable roles. Shared ownership is a defect in the plan.

---

## 10. Sequencing rules and critical path

1. **Schema → service → API → UI → tests** within a milestone; never UI before its API exists.
2. **Critical path:** M1 tenancy/RBAC → M2 orders/status → M3 payments → M5 summaries → M6 AI.
   Inventory (M4) can absorb schedule pressure without delaying M5's revenue reporting, but not M5's
   profitability.
3. **Parallel-safe work:** design/Stitch screens for a milestone may start once its scope table is fixed;
   they must be reviewed against the real API before implementation.
4. **Cut order under pressure:** campaigns → loyalty → reviews → forecasting → AI recommendations.
   Never cut: tenant isolation, payment correctness, stock ledger integrity, audit trail.
5. **No milestone starts while its hard dependency's exit criteria are unmet**, even if the code "mostly works".

---

## 11. Risk register

| ID   | Risk                                              | Impact   | Mitigation                                                               | Milestone |
| ---- | ------------------------------------------------- | -------- | ------------------------------------------------------------------------ | --------- |
| R-01 | Tenant data leak through a missed scope filter    | Critical | RLS + repository scope + isolation suite per table                       | M1        |
| R-02 | Payment provider differences force rework         | High     | Adapter contract fixed before first integration; stub provider tests     | M3        |
| R-03 | Stock drift from async consumption                | High     | Idempotent movements in the order transaction; daily reconciliation test | M4        |
| R-04 | Reporting numbers disagree with transactions      | High     | Summaries rebuildable and reconciled nightly; no manual edits            | M5        |
| R-05 | AI hallucinated figures                           | High     | Tool-only answers, result hashes, "insufficient data" refusal, evals     | M6        |
| R-06 | Offline POS conflicts duplicate orders            | Medium   | Idempotency keys on all writes; replay tested                            | M7        |
| R-07 | Migration locks during service hours              | Medium   | Online index builds, backwards-compatible steps, staging rehearsal       | M7        |
| R-08 | Scope creep from "small" feature requests         | Medium   | Change control §12; tracker is the only queue                            | all       |
| R-09 | Kitchen/guest status disagreement                 | Medium   | Single transition table, server-enforced                                 | M2        |
| R-10 | Design drift between Stitch output and UI package | Low      | Tokens + primitives are the contract; screens reviewed against them      | M2+       |

---

## 12. Change control

1. Any new scope enters as a written proposal: what, why, which milestone, what it displaces.
2. The lead architect and product owner accept or reject in writing; accepted changes update this plan and
   the tracker in the same PR.
3. A change that violates a boundary in `SYSTEM_ARCHITECTURE.md` requires an ADR before implementation.
4. Emergency fixes may skip the queue but must be retro-documented within two working days.
5. Dates are only revised at milestone boundaries, never silently mid-milestone.

**Accepted changes**

| Date       | Change                                                                                                                                                                                 | Displaces                  |
| ---------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------- |
| 2026-12-01 | M2 re-scoped from "customer ordering loop" to "restaurant setup, menu and catalogue management"; the ordering loop is kept intact below as **M2b** so no M3–M7 reference is renumbered | Ordering loop moves to M2b |

---

## 13. Tracking and reporting

- `docs/planning/IMPLEMENTATION_TRACKER.md` holds the live status of every deliverable, one row per item,
  with evidence links.
- Weekly report: milestone state, deliverables completed, blockers, risks changed, next week's intent.
- A milestone shows **percentage complete** only when derived from ticked deliverables — never estimated.
- Blockers are reported the day they are found, with the decision needed and the options available.

---

## 14. Appendix — milestone coverage

| PRD area                   | Modules                                  | Milestones | Primary screens                                                    |
| -------------------------- | ---------------------------------------- | ---------- | ------------------------------------------------------------------ |
| A. Customer experience     | Menu, cart, ordering, tracking, feedback | M2b, M5    | `SCR-GST-01…12`                                                    |
| B. Kitchen operations      | Stations, tickets, KDS                   | M2b        | `SCR-KDS-01…05`                                                    |
| C. Order management        | Orders, status, history                  | M2b        | `SCR-WTR-01…06`                                                    |
| D. Payments & POS          | Payments, bills, refunds, shifts         | M3         | `SCR-CSH-01…10`                                                    |
| E. Inventory & procurement | Ingredients, recipes, ledger, purchasing | M4         | `SCR-INV-01…09`                                                    |
| F. Analytics & AI          | Summaries, reports, AI, approvals        | M5, M6     | `SCR-OWN-01…08`                                                    |
| G. Platform & admin        | Tenants, branches, users, roles, audit   | M1         | `SCR-BRM-01…06`, `SCR-ORG-01…05`, `SCR-PLT-01…04`, `SCR-SYS-01…03` |
| H. Restaurant setup        | Profile, hours, tables, QR, menus        | M2         | `SCR-BRM-01…05`, `SCR-MEN-01…04`                                   |

Full screen-to-role mapping: [`docs/design/SCREEN_INVENTORY.md`](design/SCREEN_INVENTORY.md).

---

## 15. Immediate next actions

1. **M2b-01** — dining sessions on the M2 table registry (one open session per table, enforced in the
   database, not in a handler).
2. **M2b-03** — service-hours gating and "86-ing", reading the published menu M2 already serves.
3. **M2b-05** — orders with snapshots and idempotency, priced through the M2 pricing module rather than a
   second implementation of the same arithmetic.
4. Keep `docs/api/openapi.json` and this plan's acceptance criteria in step with every PR.

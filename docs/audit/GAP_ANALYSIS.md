# GAP_ANALYSIS.md

> **Location note (2026-12-29):** this is one of the Task-2 audit documents. They were moved from `docs/` to `docs/audit/` when the sibling implementation branch was merged and its own specs took the plain names (`docs/SYSTEM_ARCHITECTURE.md`, `docs/DATABASE_SCHEMA.md` are the v1.0/v1.5 specifications; the audit's files are these). Sibling links inside this set (`SYSTEM_ARCHITECTURE.md`, `DATABASE_SCHEMA.md`) refer to the files in this folder.

**Date:** 2026-12-29 · **Baseline audited:** sibling branch `arena/8c28ad4c-resturent` @ `f065121`
(read-only mirror; see `PROJECT_AUDIT.md`) · **Target:** `docs/PRD.md` (v1.0, imported verbatim
from the owner's Drive) · **Status vocabulary:** `Exists` · `Partial` · `Missing` · `Conflicts`.

---

## 0. About the requested section numbering — read before using the table

The prompt asks for a mapping of **"every spec section (Parts I–XIX, Modules 1–10, Sections
6.1–6.6)"** and references **"Spec 5.2"** and a **"four-layer architecture in Spec Part II"**.

**No document reachable from this environment contains that structure.** Searched, on 2026-12-29:

| Where searched                                                             | What was searched                                         | Result                                                                                                                                                                                    |
| -------------------------------------------------------------------------- | --------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| This repo `/home/user/Resturent` (all files)                               | `Part II`, `four-layer`, `Modules 1`, `6.6`, `5.2`, `D13` | 0 matches                                                                                                                                                                                 |
| Every git ref (`git log --all`, `git show` of all 3 branches)              | same terms                                                | 0 matches (only the PRD/DATABASE_SCHEMA headings quoted below)                                                                                                                            |
| Sibling branch, all 304 files incl. `docs/` (41 md files)                  | same terms, plus `IMPL_T`                                 | `PRD.md` uses `1.`…`16.` and `A1`…`I3`; `SYSTEM_ARCHITECTURE.md` has `6.1`–`6.5` and **ends at 6.5** (no 6.6); `DATABASE_SCHEMA.md` has **no** section 5.2 — its sections are letters A–L |
| Google Drive, all 17 files, `search_files` full-text                       | `Part II`, `four-layer`, `D13`, `Modules 1 to 10`, `6.6`  | 6 hits, all unrelated (a school textbook and an HMPI-X proposal)                                                                                                                          |
| GitHub (`kashifiltaf0-max/Resturent`)                                      | issues, PRs, branches, code search                        | none                                                                                                                                                                                      |
| This session's `docs/PRODUCT_THESIS.md`, `docs/TECHNICAL_SPECIFICATION.md` | —                                                         | flagged placeholders, source never supplied (D-001)                                                                                                                                       |

⇒ The referenced structure cannot be mapped without the source. That is recorded as
**D-005** (numbering), **D-006** (four-layer architecture — I adopted a definition in
`SYSTEM_ARCHITECTURE.md` §1.1), **D-007** (the team-lead decisions D1–D13 — listed verbatim in
`DECISIONS.md` §2, all _pending approval_), and **D-001** (the two missing brief documents).

**What this table maps to instead** — the three documents that actually exist and between them cover
the same ground the missing spec would:

| Requested (not found)              | Closest located document                                             | Its real sections used below                                                                                                                                    |
| ---------------------------------- | -------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| "Spec Parts I–XIX"                 | **`docs/PRD.md`** (1,365 lines, imported verbatim)                   | `PRD §1`–`§16`, Modules `A`–`I` with sub-sections `A1`…`I3`, `§5.1`–`§5.4`, `§7.1`–`§7.4`, `§8.1`–`§8.4`                                                        |
| "the spec's architecture §6.1–6.5" | **`docs/SYSTEM_ARCHITECTURE.md`** (v1.0 spec)                        | `§1.2` logical layers, `§2` components, `§3` contracts, `§4` flows, `§5` API, `§6.1`–`§6.5` tenancy/security, `§7` AI, `§8` realtime, `§9` offline, `§10` infra |
| "Spec 5.2 table list"              | **`docs/DATABASE_SCHEMA.md`** §B entity inventory (v1.5, 114 tables) | `§B` inventory, `§C` specs, `§G` isolation, `§K` retention                                                                                                      |
| "Modules 1–10"                     | **`docs/PRD.md` Modules A–I** (9 modules)                            | A Guest Experience · B Order & Kitchen · C Menu/Pricing · D Inventory & Supply · E Financial & Analytics · F Multi-Branch · G AI · H CRM · I Employee & Ops     |
| "Sections 6.1–6.6"                 | `SYSTEM_ARCHITECTURE.md` §6.1–§6.5 (no 6.6)                          | 6.1 tenant id · 6.2 isolation · 6.3 RBAC · 6.4 sensitive data · 6.5 audit                                                                                       |

If the owner supplies the missing spec, a second pass will re-key this table row-for-row; nothing
below would be lost, only renumbered.

---

## 1. Reading the verdicts

- **Exists** — implemented and covered by at least one test or documented live harness.
- **Partial** — some of it is built; the specific missing piece is named in the Evidence column.
- **Missing** — nothing in the codebase.
- **Conflicts** — the implementation actively contradicts the brief's non-negotiables (brief §"Rules").

Evidence abbreviations: **R** = re-verified by me this session (command quoted in `PROJECT_AUDIT.md`
§3); **D** = documented on the sibling branch (tracker / ADR / harness); **—** = absent (grep count 0).

---

## 2. PRD §1–§3 — vision, objectives, users and roles

| PRD ref                | Requirement                                                                         | Verdict     | Evidence                                                                                                                                             |
| ---------------------- | ----------------------------------------------------------------------------------- | ----------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| §1.1–1.3               | Product vision: guest digital menu + QR ordering, ops, management, multi-branch, AI | Partial     | Guest/ops/management built (M1–M3). Multi-branch org→restaurant→branch exists (ADR-0008). AI — **none**.                                             |
| §2                     | Product objectives (speed, accuracy, control, insight)                              | Partial     | Ordering→kitchen→payment loop works; insight/AI absent                                                                                               |
| §3.1                   | Platform-level users (ServeMind operator, support)                                  | **Missing** | no platform role, no screens, no `platform_*` tables (R: `grep -ri 'platform_admin' apps` → 0)                                                       |
| §3.2                   | Restaurant-level users (owner, manager, cashier, waiter, kitchen, …)                | Partial     | owner/manager/administrator/staff system roles (4) + 51 permissions (R: seeds). No waiter view, no employee record; "waiter" is a role, not a screen |
| §3.3                   | External users (guest, no account)                                                  | Exists      | guest token flow (10 pages, 4 guest API groups)                                                                                                      |
| §3 (permissions model) | Role → permission, section-level access                                             | Exists      | `permissions` 51, `roles`, `role_permissions`, `user_role_assignments` (branch-narrowed via `branch_id`); RBAC tests (R)                             |

## 3. PRD §4 — Modules A–I

### Module A — Guest Experience

| Ref | Feature                                                                                                                                  | Verdict     | Evidence                                                                                                                                                                                                                                                 |
| --- | ---------------------------------------------------------------------------------------------------------------------------------------- | ----------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| A1  | QR entry: identifies organization, branch, table; creates dining session; opens menu                                                     | **Exists**  | `table_qr_by_token()` resolver; `/public/tables/{token}`; `/t/[token]` page; 18-byte base64url token, SHA-256 hash stored, one active QR per table (R).                                                                                                  |
| A2  | Digital menu: categories, products, images, descriptions, prices, dietary/allergen labels, search/filter, availability, time-based menus | Partial     | categories/products/modifiers/variants/prices/menus/publish version exist (R). **No allergen field** (`grep allergen` in schema/contracts → 0), **no search/filter param** on the guest menu page, **no time-window/schedule menu**, single-locale text. |
| A3  | Smart recommendations (popular, frequently bought together, personalised)                                                                | **Missing** | no `is_recommended`/`recommendation` code (`grep recommend` → 0); only `is_featured` flag on products                                                                                                                                                    |
| A4  | Cart and checkout (modifiers, quantities, notes, server re-price)                                                                        | **Exists**  | `/t/[token]/cart` + `/checkout`; quote endpoint re-prices every line server-side; guest sends no prices (R: `ordering.test.ts`)                                                                                                                          |
| A5  | Customer ordering (place, confirm, order history per session)                                                                            | **Exists**  | `POST /public/tables/{token}/orders` idempotent; `/orders` list; session-bound guest lookup (`guest_order_lookup()`)                                                                                                                                     |
| A6  | Order tracking (live status, estimated time)                                                                                             | Partial     | SSE status stream per order; timestamps on events. **No estimated ready time**                                                                                                                                                                           |
| A7  | Digital payments (the guest pays)                                                                                                        | **Missing** | no guest payment page; cards are settled by staff at the POS only; `SimulatedProvider` only (see B5)                                                                                                                                                     |
| A8  | Reviews & feedback                                                                                                                       | Partial     | guest review submit + staff read (`/reviews`, screen). **No owner reply table**, no complaint category UI, no review analytics                                                                                                                           |

### Module B — Order & Kitchen Management

| Ref              | Feature                                                                           | Verdict    | Evidence                                                                                                                                                                                                                       |
| ---------------- | --------------------------------------------------------------------------------- | ---------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| B1               | Central order management (intake, accept/reject, status, history, edit)           | **Exists** | `operations` module (24 endpoints): incoming queue, accept, reject with refund decision, status walk, `order_edits`, `order_status_history` append-only                                                                        |
| B2               | Kitchen display (per-station tickets, start/ready/recall/bump)                    | **Exists** | `kitchen_stations`, `kitchen_tickets`, `kitchen_ticket_items`, SSE stream; `/app/kitchen` page; live-m2c 56/56 (D)                                                                                                             |
| B3               | Preparation time management                                                       | Partial    | per-station `prep_seconds` on products exists; **no SLA/overdue tracking**, no ETA surfaced to guest                                                                                                                           |
| B4               | Table management (areas, tables, status, assignments, release)                    | Partial    | `seating_areas`, `dining_tables`, table map, release-on-settle; **no reservations/booking** (out of scope, SA O-3); "assignment" is the dining session's table link (no separate `table_assignments` table)                    |
| B5               | Point of sale: bills, split, discount, void, cash/card, refunds, receipts, shifts | Partial    | bills/split/discount/void/cash+change/simulated card/refund/receipt/shift close + ledger — 106/106 live (D), 12 unit tests (R). **Card is `SimulatedProvider` only — no real gateway (D-010). Printer/cash drawer/PDF absent** |
| B6 (workflow §6) | Order → kitchen → served → payment → feedback                                     | Partial    | loop runs end-to-end except **guest payment** (A7)                                                                                                                                                                             |

### Module C — Menu, Product & Pricing Management

| Ref          | Feature                                                                                   | Verdict     | Evidence                                                                                                                                                                                                                                        |
| ------------ | ----------------------------------------------------------------------------------------- | ----------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| C1           | Product management (categories, variants, modifiers, images, SKU, tags, availability)     | **Exists**  | 22 catalogue endpoints; `categories`, `products` (`image_asset_id` → `assets`), `product_variants` (price, sku), `modifier_groups`, `modifiers`, `product_modifier_groups`, `tax_rates`, `product_price_history`. **No tags/allergens columns** |
| C2           | Menu management (sections, items, branch assignment, publish versions, preview, schedule) | Partial     | menus/sections/items, versioned publish snapshot, branch menus, preview `/menus/preview`. **No time-window menus**                                                                                                                              |
| C3           | Pricing (base price, branch override, price history, multi-currency display)              | Partial     | base + branch override + history (`product_price_history`). **Money stored `numeric(14,4)` not BIGINT minor units — Conflict (D-008)**; single org currency setting                                                                             |
| C4           | Promotions, bundles, coupons, eligibility                                                 | **Missing** | `grep promotion\|coupon` → 0. Manual bill discount exists (payments). No promo tables                                                                                                                                                           |
| C5 (implied) | Menu publish/rollback                                                                     | Exists      | `menu_versions` append-only, pinned version per branch                                                                                                                                                                                          |

### Module D — Inventory & Supply Chain

| Ref      | Feature                                                                                       | Verdict     | Evidence                                                                    |
| -------- | --------------------------------------------------------------------------------------------- | ----------- | --------------------------------------------------------------------------- |
| D1       | Ingredient inventory (ingredients, units, stock levels, thresholds)                           | **Missing** | 0 files reference `ingredient`                                              |
| D2       | Recipes & bill of materials (versioned recipes, yield, component qty)                         | **Missing** | 0 files reference `recipe`                                                  |
| D3       | Stock management (movements, counts, transfers, adjustments, expiry)                          | **Missing** | 0 files; no inventory tables (11 exist in `DATABASE_SCHEMA.md` target only) |
| D4       | Purchasing & suppliers (suppliers, PO, goods receipt, supplier prices)                        | **Missing** | 0 files; 7 target tables absent                                             |
| D5       | Wastage & loss tracking                                                                       | **Missing** | —                                                                           |
| D6       | Inventory analytics (usage vs theoretical, variance, alerts)                                  | **Missing** | no `analytics` module or tables                                             |
| PRD §8.2 | Inventory integrity (deduction on confirm, no negative stock, recipe version pinned to order) | **Missing** | the rule depends on D2/D3 which do not exist                                |

### Module E — Financial & Business Analytics

| Ref | Feature                                                    | Verdict     | Evidence                                                                                                                |
| --- | ---------------------------------------------------------- | ----------- | ----------------------------------------------------------------------------------------------------------------------- |
| E1  | Sales analytics (daily summary, per branch, per method)    | **Missing** | no `daily_sales_summary`/report tables; no `/app/reports` page (`ls apps/management-web/app/app \| grep report` → none) |
| E2  | Product profitability (cost, margin, contribution)         | **Missing** | depends on recipes (D2)                                                                                                 |
| E3  | Product performance (top sellers, slow movers)             | **Missing** | —                                                                                                                       |
| E4  | Customer analytics (repeat, frequency, spend)              | **Missing** | no customers table                                                                                                      |
| E5  | Operational analytics (throughput, prep times, table turn) | **Missing** | `pos_shifts`/kitchen timestamps exist as raw data only                                                                  |
| E6  | Custom reports (date range, branch, export)                | **Missing** | —                                                                                                                       |

### Module F — Multi-Branch Management

| Ref | Feature                                                        | Verdict     | Evidence                                                                                                                                                                                              |
| --- | -------------------------------------------------------------- | ----------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| F1  | Organization structure (org → restaurant → branch)             | **Exists**  | ADR-0008; `organizations`, `restaurants`, `branches`, `memberships` branch narrowing; 2-org / cross-branch tests (R)                                                                                  |
| F2  | Centralized management (shared products/menus across branches) | **Exists**  | products at org level; a branch picks its menu via `branch_settings.menu_id` (default: restaurant's latest published menu — `published_menu_for_branch()`), plus `branch_product_overrides` for price |
| F3  | Branch-level control (settings, hours, floor, QR)              | **Exists**  | 9 branch endpoints, hours, floor, QR                                                                                                                                                                  |
| F4  | Branch comparison                                              | **Missing** | no analytics (E)                                                                                                                                                                                      |
| F5  | Inventory transfers between branches                           | **Missing** | no inventory                                                                                                                                                                                          |

### Module G — Restaurant AI Intelligence

| Ref | Feature                                                        | Verdict     | Evidence                                           |
| --- | -------------------------------------------------------------- | ----------- | -------------------------------------------------- |
| G1  | Conversational business assistant                              | **Missing** | no `ai_*` tables, no LLM SDK in any `package.json` |
| G2  | Business intelligence (grounded answers with figures/limits)   | **Missing** | depends on E                                       |
| G3  | Demand forecasting                                             | **Missing** | `grep forecast` → 0                                |
| G4  | Recommendation engine                                          | **Missing** | —                                                  |
| G5  | AI operational agent (propose → human approve → execute)       | **Missing** | no `ai_approvals`, no approval UI                  |
| G6  | AI reliability (no fabricated numbers, tool-only reads, audit) | **Missing** | nothing to apply it to                             |

### Module H — CRM & Marketing

| Ref | Feature                                                 | Verdict     | Evidence                                     |
| --- | ------------------------------------------------------- | ----------- | -------------------------------------------- |
| H1  | Customer profiles (identity, contact, consent, history) | **Missing** | guest is anonymous; `customers` table absent |
| H2  | Loyalty programme (points ledger, tiers, redemption)    | **Missing** | —                                            |
| H3  | Campaigns (segments, messages, scheduling)              | **Missing** | —                                            |
| H4  | Retention analytics                                     | **Missing** | —                                            |

### Module I — Employee & Operational Management

| Ref | Feature                                                        | Verdict     | Evidence                                                                                                                                                                                                                                                                |
| --- | -------------------------------------------------------------- | ----------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| I1  | Employee management (profiles, branch/role assignment, status) | **Missing** | users+memberships exist, but no `employees` record, no employment status, no staff scheduling/roster                                                                                                                                                                    |
| I2  | Operational tasks (checklists: opening, closing, cleaning, …)  | **Missing** | —                                                                                                                                                                                                                                                                       |
| I3  | Activity logs (audit of important actions)                     | **Exists**  | `audit_logs` append-only, written in-transaction for critical actions; `audit` module + `/app/audit`? (screen present), 1 audit endpoint. Covers order changes, refunds, discounts, price/permission changes; **not** inventory/AI-approved (those modules don't exist) |

## 4. PRD §5 — Unified User Experiences

| Ref             | Requirement                                                         | Verdict     | Evidence                                                                                                                                                            |
| --------------- | ------------------------------------------------------------------- | ----------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| §5.1            | Customer interface (phone-first, no install, fast, clear states)    | Partial     | 10 guest pages, mobile-first, loading/empty/error states in-component; **no PWA/offline**, no guest payment, no search                                              |
| §5.2            | Restaurant operations interface (orders, kitchen, tables, POS)      | Partial     | 48 management pages cover order board, kitchen, floor, POS; **no waitstaff order-taking on a phone**, no employee scheduling                                        |
| §5.3            | Owner dashboard (consolidated KPIs, branch comparison, AI insights) | **Missing** | no reports/dashboard pages beyond raw operational screens (`ls /app` → no reports/dashboard)                                                                        |
| §5.4            | Kitchen interface (large touch targets, station filter, ticket age) | Partial     | kitchen screen exists (station filter, SSE, ticket age styling); no dedicated device/kiosk mode, no audio alert                                                     |
| (cross-cutting) | Every screen: loading/empty/error/success, responsive, WCAG AA      | Partial     | states are implemented in-component via `useResource`; **0 dedicated `loading.tsx`/`error.tsx`/`not-found.tsx` files** (R); no automated a11y check; 0 UI tests (R) |

## 5. PRD §6 — Core end-to-end workflows

| Workflow                                                                                                 | Verdict     | Where it breaks                                                                                                                            |
| -------------------------------------------------------------------------------------------------------- | ----------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| §6.1 QR scan → order → kitchen → served → **payment** → feedback                                         | Partial     | steps 1–13 work (unit tests R; live-m3 D). **Step 14 "Payment is reconciled"** is staff-side only (no guest payment). Step 15 review works |
| §6.2 Order confirmed → recipe version → ingredient consumption → cost → analytics → reorder alert        | **Missing** | entire chain absent (Module D, E)                                                                                                          |
| §6.3 Stock threshold → suggested PO → manager approves → goods receipt → inventory update → cost history | **Missing** | Module D4 absent                                                                                                                           |
| §6.4 Owner dashboard → branch comparison → investigate → AI insight → approve action                     | **Missing** | Modules E, G absent                                                                                                                        |
| §6.5 Owner asks AI → tools retrieve → deterministic calc → explanation → approved action                 | **Missing** | Module G absent                                                                                                                            |

## 6. PRD §7 — System architecture

| Ref                                                                                                                                                                                                                                                               | Requirement                                                 | Verdict       | Evidence                                                                                                                                                                                                                                                                          |
| ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------- | ------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| §7.1.1 modular design                                                                                                                                                                                                                                             | modular monolith                                            | **Exists**    | 20 API modules, each owning its tables (SA §2)                                                                                                                                                                                                                                    |
| §7.1.2 multi-tenant isolation                                                                                                                                                                                                                                     | tenant isolation                                            | **Exists**    | org id on every tenant table, RLS enabled+forced (48), non-owner role `app_api`, RLS tests (R)                                                                                                                                                                                    |
| §7.1.3 shared data foundation                                                                                                                                                                                                                                     | one Postgres schema                                         | **Exists**    | schema `app`                                                                                                                                                                                                                                                                      |
| §7.1.4 API-first                                                                                                                                                                                                                                                  | REST contract                                               | **Exists**    | OpenAPI 128 paths; shared TypeBox `contracts` package                                                                                                                                                                                                                             |
| §7.1.5 event-driven internal communication                                                                                                                                                                                                                        | outbox + events                                             | **Partial**   | `outbox_events` written in-transaction; **no consumer** (`grep processed_at` → 0) — write-only                                                                                                                                                                                    |
| §7.1.6 strong transaction consistency                                                                                                                                                                                                                             | transactions                                                | **Exists**    | `withTenant` transaction wrapper; orders + items + history + outbox in one tx (R)                                                                                                                                                                                                 |
| §7.1.7 secure authorization                                                                                                                                                                                                                                       | permissions at server                                       | **Exists**    | permission guard on every route; RBAC tests (R)                                                                                                                                                                                                                                   |
| §7.1.8 extensible integrations                                                                                                                                                                                                                                    | adapters                                                    | **Missing**   | no provider adapter framework beyond payments' simulated one; no webhook outbound                                                                                                                                                                                                 |
| §7.1.9 AI independence from core calculations                                                                                                                                                                                                                     | deterministic calcs separate                                | n/a (Missing) | no AI                                                                                                                                                                                                                                                                             |
| §7.1.10 observability + auditability                                                                                                                                                                                                                              | logs, request id, audit                                     | Partial       | pino + request id, redaction; audit append-only; **no metrics, no tracing, no alerting**                                                                                                                                                                                          |
| §7.2 modular monolith + event/background jobs                                                                                                                                                                                                                     | worker processing                                           | **Partial**   | monolith Exists; background jobs **Missing**                                                                                                                                                                                                                                      |
| §7.3 frontend: guest, staff, kitchen, owner apps                                                                                                                                                                                                                  | 4 surfaces                                                  | Partial       | guest + management (contains kitchen/POS as pages); no separate owner analytics; no separate staff mobile                                                                                                                                                                         |
| §7.3 database: indexing, tenant access controls, outbox, backups                                                                                                                                                                                                  |                                                             | Partial       | indexing exists (partial indexes, perf notes); tenant controls Exists; outbox Exists (write); **backups/recovery: none** (no deployment)                                                                                                                                          |
| §7.3 background processing                                                                                                                                                                                                                                        | notifications, reports, aggregation, forecasting, scheduled | **Missing**   | no worker                                                                                                                                                                                                                                                                         |
| §7.3 realtime: WebSockets or appropriate transport                                                                                                                                                                                                                |                                                             | Partial       | SSE (appropriate transport) works in-process; **no cross-instance fan-out** (D-011)                                                                                                                                                                                               |
| §7.3 AI infrastructure (provider abstraction, tool layer, permission checks, context, structured outputs, audit)                                                                                                                                                  |                                                             | **Missing**   | —                                                                                                                                                                                                                                                                                 |
| §7.4 core data model: organization → subscription, users, roles, branches → tables, stations, employees, inventory, orders, transactions; products, categories, menus, recipes, ingredients, suppliers, POs, customers, promotions, reviews, reports, AI activity |                                                             | Partial       | built: organization, users, roles, branches, tables, stations, products, categories, menus, orders, transactions, reviews. **Missing: subscription, employees, inventory, recipes, ingredients, suppliers, POs, customers, promotions, reports, AI activity** (11 of 22 entities) |

## 7. PRD §8 — Data integrity and business rules

| Ref                         | Rule                                                                                  | Verdict                | Evidence                                                                                                                                      |
| --------------------------- | ------------------------------------------------------------------------------------- | ---------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| §8.1 Order integrity        | immutable snapshots, server pricing, status transitions, no re-price of placed orders | **Exists**             | `order_items` snapshot unit price + name; items append-only (`order_item_modifiers` revoked update/delete); status CHECK + history; tests (R) |
| §8.2 Inventory integrity    | deduct on confirm, no negative stock, recipe version pinned                           | **Missing**            | Module D absent                                                                                                                               |
| §8.3 Financial integrity    | bills/payments/refunds equal orders; ledger immutable; correction = new row           | **Exists (simulated)** | `payment_transactions`, `bill_items`, `receipts` append-only; ledger + shift reconciliation; refund creates new row; 12 payment tests (R)     |
| §8.4 Multi-tenant integrity | RLS, org on every row, cross-tenant must fail                                         | **Exists**             | RLS tests across 2 orgs (R); `rls.test.ts`; security-definer lookups pinned search_path                                                       |

## 8. PRD §9–§12 — security, reliability, performance, configuration

| Ref | Requirement                                                                                                                                        | Verdict | Evidence                                                                                                                                                                                                                                                           |
| --- | -------------------------------------------------------------------------------------------------------------------------------------------------- | ------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| §9  | Security, privacy & compliance (tenant isolation, least privilege, PII minimisation, audit, secret handling, password hashing, session revocation) | Partial | scrypt/salted, JWT HS256 15 min + rotating refresh, session revoke on password change, audit, secrets via env (Zod) — **but `PAYMENT_*` read directly from `process.env` (BUG-02)**; no MFA implementation; no retention policy; no GDPR export/erase; no pen test |
| §10 | Reliability & offline strategy (guest survives flaky network, queued orders, idempotency)                                                          | Partial | idempotency on orders (key replay) + webhooks; **no offline queue / service worker**; no retry policy on outbound calls                                                                                                                                            |
| §11 | Performance & quality requirements (targets named in PRD)                                                                                          | Partial | index notes, pagination on list endpoints, `cache-control: no-store` on responses; **no load test, no perf numbers** (tracker T-29)                                                                                                                                |
| §12 | Product configuration & extensibility (settings, feature flags, custom fields, per-tenant config, integrations)                                    | Partial | `organization_settings`, `branch_settings`, `menu_versions`, pricing overrides; **no feature flags, no custom fields, no integration registry**                                                                                                                    |

## 9. PRD §13–§16 — business model, metrics, strategy, acceptance

| Ref                                                                            | Requirement | Verdict               | Evidence                                                                                                                                                                      |
| ------------------------------------------------------------------------------ | ----------- | --------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| §13 SaaS business model (plans, subscriptions, entitlements, revenue features) |             | **Missing**           | `subscription_plans`, `subscriptions`, `tenant_entitlements` exist only in the target schema; no code. **Commercially significant → D-013 (pending approval of plan limits)** |
| §14 Product metrics & success criteria                                         |             | **Missing**           | nothing instrumented (no analytics events, no dashboards)                                                                                                                     |
| §15 Development strategy (workstreams, sequence, parallel rules)               |             | **Exists (process)**  | `docs/DEVELOPMENT_MASTER_PLAN.md` M0–M7; sibling delivered M0–M3                                                                                                              |
| §16 Initial release acceptance criteria (14 lines)                             |             | Partial — **9 of 14** | see §10 below                                                                                                                                                                 |

### §10 PRD §16 acceptance criteria — line by line

| #   | Criterion                                                         | Verdict    | Note                                                                         |
| --- | ----------------------------------------------------------------- | ---------- | ---------------------------------------------------------------------------- |
| 1   | Restaurant can register and configure an organization             | ✅         | auth + onboarding + organization settings (tested)                           |
| 2   | Owner can create at least one branch                              | ✅         | branches module                                                              |
| 3   | Owner can configure tables and QR codes                           | ✅         | floor module + QR render                                                     |
| 4   | Customer scans QR → correct menu                                  | ✅         | guest resolver (R)                                                           |
| 5   | Customer can customize and place an order                         | ✅         | ordering tests (R)                                                           |
| 6   | Restaurant receives the order in its ops interface                | ✅         | operations incoming queue                                                    |
| 7   | Kitchen staff can update preparation status                       | ✅         | kitchen tickets + SSE                                                        |
| 8   | Customer can see order progress                                   | ✅         | guest SSE tracking                                                           |
| 9   | Payments can be recorded and reconciled through supported methods | ⚠️ Partial | recorded (cash + **simulated** card), shifts reconcile; **no real provider** |
| 10  | Completed sales update relevant reporting records                 | ❌         | no reporting records exist                                                   |
| 11  | Recipe-based ingredient consumption can be calculated             | ❌         | Module D absent                                                              |
| 12  | Inventory movements can be inspected and reconciled               | ❌         | Module D absent                                                              |
| 13  | Owners can view basic sales and product performance               | ❌         | Module E absent                                                              |
| 14  | Manager can access only authorized branch information             | ✅         | branch narrowing + tests (R)                                                 |

## 10. SYSTEM_ARCHITECTURE.md §6.1–§6.5 (the closest thing to "Spec 6.1–6.6")

| Ref — requirement                                                                                                            | Verdict                              | Evidence                                                                                                                                    |
| ---------------------------------------------------------------------------------------------------------------------------- | ------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------- |
| §6.1 Tenant identification (org from token; branch claim validated; never from body)                                         | **Exists**                           | `requireOrganization` + branch-membership check on every route; tests (R)                                                                   |
| §6.2 Isolation layers (app + DB + transport + test)                                                                          | **Exists**                           | `withTenant` (`set local role app_api`), RLS on 48 tables, cross-tenant 404 tests, guest tokens cannot reach staff routes (R)               |
| §6.3 RBAC (resource:action, org/branch-scoped roles, deny by default, audited changes)                                       | **Exists**                           | 51 permissions, 4 roles, no cross-request cache; permission-change audit                                                                    |
| §6.4 Sensitive data (scrypt passwords, tokens only for payments, PII minimisation, immutable financial rows, secrets in env) | Partial                              | hashing/session/tokens/immutable rows Exists; **payment provider tokens absent (simulated)**; no retention/consent machinery (no customers) |
| §6.5 Audit (actor, action, target, before/after, request id, IP, same-transaction, append-only)                              | **Exists**                           | `audit_logs` append-only, written in-transaction for critical writes; `recordAudit()`                                                       |
| §6.6                                                                                                                         | — **does not exist** in the document | n/a                                                                                                                                         |

## 11. DATABASE_SCHEMA.md (target v1.5) vs built schema

| Domain                                                     | Target tables (v1.5) | Built in migrations | Verdict                                                                                                                                  |
| ---------------------------------------------------------- | -------------------- | ------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| Identity / tenancy / platform                              | ~10                  | 16                  | **Exists** (identity 4 + tenancy 4 + access 6 + audit_logs + outbox_events — the last two are in the target's "platform infrastructure") |
| Catalogue / menus / floor                                  | ~19                  | 24                  | **Exists**                                                                                                                               |
| Ordering / sessions / ops                                  | ~16                  | 15                  | **Exists**                                                                                                                               |
| Payments / bills / shifts                                  | ~13                  | 13                  | **Exists** (simulated provider)                                                                                                          |
| Employees                                                  | 3                    | 0                   | **Missing**                                                                                                                              |
| Inventory                                                  | 11                   | 0                   | **Missing**                                                                                                                              |
| Recipes                                                    | 3                    | 0                   | **Missing**                                                                                                                              |
| Procurement                                                | 7                    | 0                   | **Missing**                                                                                                                              |
| Customers / loyalty                                        | 6                    | 0                   | **Missing**                                                                                                                              |
| Promotions / coupons / price lists                         | 4                    | 0                   | **Missing**                                                                                                                              |
| Analytics / reporting                                      | 4                    | 0                   | **Missing**                                                                                                                              |
| AI                                                         | 9                    | 0                   | **Missing**                                                                                                                              |
| Notifications / webhooks / integrations / platform billing | ~9                   | 0                   | **Missing**                                                                                                                              |
| **Total**                                                  | **114**              | **54**              | 47% by table count; see `DATABASE_SCHEMA.md` §3 for the merge decision                                                                   |

## 12. Brief non-negotiables checklist (AGENT_BRIEF.md §2 rules 1–15)

| Rule                                                            | Verdict                                                      | Evidence                                                                                                                                                                                                    |
| --------------------------------------------------------------- | ------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1 inspect before changing                                       | ✅ (this document set)                                       | —                                                                                                                                                                                                           |
| 2 server-side authority for money/status/tenant/permissions     | ✅ (except simulated payments)                               | server re-price; status transitions guarded; tenant from token; permission guard                                                                                                                            |
| 3 `organization_id` (+`branch_id`), RLS, ≥2-org tests           | ✅                                                           | R 48/48, rls.test.ts                                                                                                                                                                                        |
| 4 service-role key only in server/CI                            | ✅ (nothing deployed yet; no key in repo)                    | `grep sb_secret` → 0                                                                                                                                                                                        |
| 5 money = BIGINT minor units + ISO currency, never float        | ❌ **Conflict**                                              | `numeric(14,4)` in 16 tables / 34 money columns; `money.ts` scales to BigInt — D-008                                                                                                                        |
| 6 timestamptz UTC; report day in branch tz                      | ✅                                                           | all columns `timestamptz`; `branch_timezone` column exists                                                                                                                                                  |
| 7 no fake data in production paths; dev seed labelled           | ⚠️ Partial                                                   | no fake data in apps; `SimulatedProvider` **is** mock behaviour in the card path, labelled `isSimulated`; demo script is dev-only; **reference seeds not labelled dev-only** (they are reference, not demo) |
| 8 critical writes transactional; external writes idempotent     | ✅ orders/webhooks (idempotency keys); outbox in-transaction | —                                                                                                                                                                                                           |
| 9 audit_logs for sensitive actions, no secrets/PII              | ✅                                                           | audit append-only; redaction in pino                                                                                                                                                                        |
| 10 vertical slices only                                         | ✅ (API+DB+UI per milestone)                                 | —                                                                                                                                                                                                           |
| 11 loading/empty/error/success states, responsive               | ⚠️ Partial                                                   | in-component states; no e2e/a11y verification                                                                                                                                                               |
| 12 modular monolith, no new infra without reason, document deps | ✅                                                           | monorepo, no Redis/S3 yet                                                                                                                                                                                   |
| 13 business logic in services/functions, not in components      | ✅                                                           | `apps/api/src/modules/*/services`                                                                                                                                                                           |
| 14 ambiguity protocol → DECISIONS.md                            | ✅ (this set: D-001…D-013)                                   | `DECISIONS.md`                                                                                                                                                                                              |
| 15 never claim complete without tests                           | ✅ (127 tests quoted; build not re-run — declared)           | —                                                                                                                                                                                                           |

---

## 13. Summary count

| Area                | Exists         | Partial        | Missing    | Conflicts |
| ------------------- | -------------- | -------------- | ---------- | --------- |
| PRD §1–§3           | 2              | 3              | 1          | 0         |
| Module A            | 3 (A1, A4, A5) | 3 (A2, A6, A8) | 2 (A3, A7) | 0         |
| Module B            | 3 (B1, B2, B6) | 3 (B3, B4, B5) | 0          | 0         |
| Module C            | 2 (C1, C5)     | 2 (C2, C3)     | 1 (C4)     | 1 (money) |
| Module D            | 0              | 0              | 7          | 0         |
| Module E            | 0              | 0              | 6          | 0         |
| Module F            | 3 (F1–F3)      | 0              | 2 (F4, F5) | 0         |
| Module G            | 0              | 0              | 6          | 0         |
| Module H            | 0              | 0              | 4          | 0         |
| Module I            | 1 (I3)         | 0              | 2 (I1, I2) | 0         |
| PRD §5 UX           | 0              | 4              | 1          | 0         |
| PRD §6 workflows    | 0              | 1              | 4          | 0         |
| PRD §7 architecture | 6              | 6              | 5          | 0         |
| PRD §8 integrity    | 3              | 0              | 1          | 0         |
| PRD §9–§12          | 0              | 4              | 0          | 0         |
| PRD §13–§16         | 1              | 1              | 2          | 0         |
| SA §6.1–§6.5        | 4              | 1              | 0          | 0         |
| **Rough total**     | **~28**        | **~31**        | **~43**    | **1**     |

**The shape of the gap is unambiguous:** the _transactional core_ (identity, catalogue, floor,
ordering, kitchen, bills/payments-as-recorded, audit, tenancy) is built and tested. Three whole
value columns of the PRD — **inventory/recipes (D)**, **analytics (E)** and **AI (G)** — plus
**CRM (H)** have nothing at all. Everything the PRD calls "intelligence" and "management" is future
work; everything it calls "operations" is M0–M3.

---

_End of GAP_ANALYSIS.md. Related: `PROJECT_AUDIT.md` · `SYSTEM_ARCHITECTURE.md` ·
`DATABASE_SCHEMA.md` · `FEATURE_STATUS_MATRIX.md` · `DEVELOPMENT_ROADMAP.md` · `DECISIONS.md`._

# FEATURE_STATUS_MATRIX.md

> **Location note (2026-12-29):** this is one of the Task-2 audit documents. They were moved from `docs/` to `docs/audit/` when the sibling implementation branch was merged and its own specs took the plain names (`docs/SYSTEM_ARCHITECTURE.md`, `docs/DATABASE_SCHEMA.md` are the v1.0/v1.5 specifications; the audit's files are these). Sibling links inside this set (`SYSTEM_ARCHITECTURE.md`, `DATABASE_SCHEMA.md`) refer to the files in this folder.

**Date:** 2026-12-29 · **Baseline:** sibling branch `arena/8c28ad4c-resturent` @ `f065121`
(verified read-only; see `PROJECT_AUDIT.md`) · **Reference:** `docs/PRD.md` modules A–I, PRD §5–§16.

**Status key:** `✅ Done` — built and verified · `🟡 Partial` — built in part; the note says what is
missing · `⬜ Not started` — nothing in the codebase.
**Blocking dependency key:** `M#` = roadmap milestone (`DEVELOPMENT_ROADMAP.md`) · `D-##` = decision
pending in `DECISIONS.md` · `—` = nothing blocks it beyond normal build work.

One row per feature. Where a feature has natural sub-parts that differ in status, the note lists them.

---

## 1. Module A — Guest Experience

| ID    | Feature (PRD)                                                                  | Status         | What exists / what is missing                                                                                | Blocking dependency                                 |
| ----- | ------------------------------------------------------------------------------ | -------------- | ------------------------------------------------------------------------------------------------------------ | --------------------------------------------------- |
| F-A1  | QR entry → resolve org/branch/table → dining session → menu (A1)               | ✅ Done        | Signed table QR (`table_qr_codes`, hashed token), `table_qr_by_token()`, `/t/[token]`, session open/retrieve | —                                                   |
| F-A2a | Digital menu — catalogue, categories, variants, modifiers, images, prices (A2) | ✅ Done        | `published_menu_for_branch()`, 10 guest pages, server-priced                                                 | —                                                   |
| F-A2b | Digital menu — allergen / dietary labels (A2)                                  | ⬜ Not started | No allergen field on products anywhere                                                                       | M4 (schema change), needs product content decision  |
| F-A2c | Digital menu — search and filter (A2)                                          | ⬜ Not started | No `q`/category filter on the guest menu page or endpoint                                                    | M2.5                                                |
| F-A2d | Digital menu — time-based menus (breakfast/lunch/dinner) (A2)                  | ⬜ Not started | No availability window model                                                                                 | M4 (D-018, table `menu_item_availability` proposed) |
| F-A2e | Digital menu — multi-language (A2, PRD §12)                                    | ⬜ Not started | `locale` columns exist; no translated content tables                                                         | M5                                                  |
| F-A3  | Smart recommendations (A3)                                                     | ⬜ Not started | Only an `is_featured` flag on products; no recommendations                                                   | M6 (needs analytics + AI), D-013 not relevant       |
| F-A4  | Cart & checkout server re-pricing (A4)                                         | ✅ Done        | `/cart`, `/checkout`, quote endpoint re-prices every line; no client price accepted                          | —                                                   |
| F-A5  | Customer ordering — place/confirm/history (A5)                                 | ✅ Done        | Idempotent `POST /public/tables/{token}/orders`; guest order lookup bound to session                         | —                                                   |
| F-A6a | Order tracking — live status (A6)                                              | ✅ Done        | SSE `/public/tables/{token}/orders/{orderId}/stream`                                                         | —                                                   |
| F-A6b | Order tracking — estimated ready time (A6)                                     | ⬜ Not started | Event timestamps exist; no ETA computed or shown                                                             | M3.5 (needs prep-time model, B3)                    |
| F-A7  | Guest digital payment (A7)                                                     | ⬜ Not started | No guest payment page or endpoint; staff settle at POS                                                       | **D-010** real provider · M3.5                      |
| F-A8a | Reviews — guest submit, staff read (A8)                                        | ✅ Done        | `reviews` (rating, food/service, complaint category, comment), review screen, `/reviews`                     | —                                                   |
| F-A8b | Reviews — owner reply, feedback analytics (A8)                                 | ⬜ Not started | No `review_responses` table                                                                                  | M4                                                  |

## 2. Module B — Order & Kitchen

| ID    | Feature (PRD)                                                                       | Status          | What exists / what is missing                                                                         | Blocking dependency                         |
| ----- | ----------------------------------------------------------------------------------- | --------------- | ----------------------------------------------------------------------------------------------------- | ------------------------------------------- |
| F-B1  | Central order management — intake, accept/reject, status walk, edit, history (B1)   | ✅ Done         | Operations module: 24 endpoints; `order_edits`, `order_status_history` append-only; unit + live tests | —                                           |
| F-B2  | Kitchen display — per-station tickets, start/ready/recall (B2)                      | ✅ Done         | `kitchen_stations`, `kitchen_tickets`, `kitchen_ticket_items`, SSE, `/app/kitchen`                    | —                                           |
| F-B3  | Preparation time management (B3)                                                    | 🟡 Partial      | `station_kind` routing exists; **no SLA/overdue tracking, no ETA**                                    | M3.5                                        |
| F-B4  | Table management — areas, tables, map, release (B4)                                 | ✅ Done         | `seating_areas`, `dining_tables`, table map, release on settle                                        | —                                           |
| F-B4b | Reservations/booking                                                                | ⬜ Out of scope | Not in PRD; no tables                                                                                 | Product decision required to start (SA O-3) |
| F-B5a | POS — bills, split, discount, void, cash + change, shift close, reconciliation (B5) | ✅ Done         | 106-check live harness, 12 unit tests; `bill_items`/`receipts` append-only                            | —                                           |
| F-B5b | POS — card payments with a real gateway (B5)                                        | ⬜ Not started  | `SimulatedProvider` only, clearly labelled `isSimulated`                                              | **D-010** (provider choice) · M3.5          |
| F-B5c | POS — refunds (B5)                                                                  | ✅ Done         | `order_refunds` append-only, refund ceiling enforced                                                  | —                                           |
| F-B5d | POS — receipts (B5)                                                                 | ✅ Done         | `receipts` snapshot, print-ready HTML                                                                 | —                                           |
| F-B5e | POS — printer, cash drawer, PDF receipt (B5)                                        | ⬜ Not started  | No hardware integration, no PDF                                                                       | M7 / hardware availability                  |
| F-B5f | POS — cash drawer events / shift ledger table (B5)                                  | 🟡 Partial      | Variance is columns on `pos_shifts`; no separate event ledger table                                   | M3.5 (see DATABASE_SCHEMA §2.3)             |

## 3. Module C — Menu, Product, Pricing

| ID    | Feature (PRD)                                                                       | Status         | What exists / what is missing                                                           | Blocking dependency        |
| ----- | ----------------------------------------------------------------------------------- | -------------- | --------------------------------------------------------------------------------------- | -------------------------- |
| F-C1  | Product management (categories, variants, modifiers, images, SKU/availability) (C1) | ✅ Done        | 22 catalogue endpoints; `assets` content-addressed images; price history                | —                          |
| F-C1b | Product management — tags/allergens (C1)                                            | 🟡 Partial     | No tags, no allergen columns (grep → 0)                                                 | M4                         |
| F-C2  | Menu management — sections, items, versioned publish, preview (C2)                  | ✅ Done        | `menus`, `menu_categories`, `menu_items`, `menu_versions` append-only, `/menus/preview` | —                          |
| F-C2b | Menu management — time-window availability (C2)                                     | ⬜ Not started | No `menu_item_availability`                                                             | M4                         |
| F-C3a | Pricing — base, branch override, price history (C3)                                 | ✅ Done        | `product_variants.price` (numeric), `branch_product_overrides`, `product_price_history` | —                          |
| F-C3b | Money representation — integer minor units (brief non-negotiable 5)                 | 🟡 Conflicts   | `numeric(14,4)` in 16 tables / 34 money columns; `money.ts` scales to BigInt            | **D-008** · M0.5 migration |
| F-C3c | Pricing — price lists / tiered pricing (C3)                                         | ⬜ Not started | No `price_lists`                                                                        | M4 (D-019)                 |
| F-C4  | Promotions, bundles, coupons, eligibility (C4)                                      | ⬜ Not started | 0 files; only manual bill-level discount exists                                         | M4                         |

## 4. Module D — Inventory & Supply Chain

| ID   | Feature (PRD)                                                                                   | Status         | Blocking dependency |
| ---- | ----------------------------------------------------------------------------------------------- | -------------- | ------------------- |
| F-D1 | Ingredient inventory (units, ingredients, stock, thresholds)                                    | ⬜ Not started | M4                  |
| F-D2 | Recipes & BOM (versioned, yield, components)                                                    | ⬜ Not started | M4                  |
| F-D3 | Stock management (movements, counts, transfers, adjustments, expiry)                            | ⬜ Not started | M4                  |
| F-D4 | Purchasing & suppliers (suppliers, PO, goods receipt, supplier prices)                          | ⬜ Not started | M4                  |
| F-D5 | Wastage & loss tracking                                                                         | ⬜ Not started | M4                  |
| F-D6 | Inventory analytics (usage vs theoretical, variance, alerts)                                    | ⬜ Not started | M4 (needs M5 reads) |
| F-D7 | Inventory integrity — auto-deduction on order confirm, no negative stock, recipe version pinned | ⬜ Not started | M4                  |

## 5. Module E — Financial & Business Analytics

| ID   | Feature (PRD)                                             | Status         | Blocking dependency          |
| ---- | --------------------------------------------------------- | -------------- | ---------------------------- |
| F-E1 | Sales analytics (daily summary, per branch, per method)   | ⬜ Not started | M5                           |
| F-E2 | Product profitability (cost, margin, contribution)        | ⬜ Not started | M5 (needs M4 recipe costing) |
| F-E3 | Product performance (top sellers, slow movers)            | ⬜ Not started | M5                           |
| F-E4 | Customer analytics (repeat, frequency, spend)             | ⬜ Not started | M5 (needs customers, M4)     |
| F-E5 | Operational analytics (throughput, prep time, table turn) | ⬜ Not started | M5                           |
| F-E6 | Custom reports (range, branch, export)                    | ⬜ Not started | M5                           |

## 6. Module F — Multi-Branch

| ID   | Feature (PRD)                                                  | Status         | What exists / missing                                                                                                                   | Blocking dependency |
| ---- | -------------------------------------------------------------- | -------------- | --------------------------------------------------------------------------------------------------------------------------------------- | ------------------- |
| F-F1 | Organization structure — org → restaurant → branch             | ✅ Done        | `organizations`, `restaurants`, `branches`, branch-narrowed role assignment                                                             | —                   |
| F-F2 | Centralized management — shared products/menus across branches | ✅ Done        | org-level products, branch menu via `branch_settings.menu_id` (default: restaurant's latest published menu), `branch_product_overrides` | —                   |
| F-F3 | Branch-level control — settings, hours, floor, QR              | ✅ Done        | 9 branch endpoints, hours, floor, QR                                                                                                    | —                   |
| F-F4 | Branch comparison                                              | ⬜ Not started | Depends on M5                                                                                                                           | M5                  |
| F-F5 | Inventory transfers between branches                           | ⬜ Not started | Depends on M4                                                                                                                           | M4                  |

## 7. Module G — Restaurant AI Intelligence

| ID   | Feature (PRD)                                                    | Status         | Blocking dependency |
| ---- | ---------------------------------------------------------------- | -------------- | ------------------- |
| F-G1 | Conversational business assistant                                | ⬜ Not started | M6                  |
| F-G2 | Business intelligence — grounded answers with figures and limits | ⬜ Not started | M6 (needs M5)       |
| F-G3 | Demand forecasting                                               | ⬜ Not started | M6                  |
| F-G4 | Recommendation engine                                            | ⬜ Not started | M6                  |
| F-G5 | AI operational agent — propose → human approve → execute         | ⬜ Not started | M6                  |
| F-G6 | AI reliability — tool-only reads, no fabricated numbers, audit   | ⬜ Not started | M6                  |

## 8. Module H — CRM & Marketing

| ID   | Feature (PRD)                                           | Status         | Blocking dependency |
| ---- | ------------------------------------------------------- | -------------- | ------------------- |
| F-H1 | Customer profiles (identity, contact, consent, history) | ⬜ Not started | M4 (CRM)            |
| F-H2 | Loyalty programme (points ledger, tiers, redemption)    | ⬜ Not started | M4                  |
| F-H3 | Campaigns (segments, messages, scheduling)              | ⬜ Not started | M4                  |
| F-H4 | Retention analytics                                     | ⬜ Not started | M5                  |

## 9. Module I — Employee & Operational Management

| ID    | Feature (PRD)                                                                        | Status         | What exists / missing                                                    | Blocking dependency |
| ----- | ------------------------------------------------------------------------------------ | -------------- | ------------------------------------------------------------------------ | ------------------- |
| F-I1  | Employee management (profiles, branch/role assignment, employment status)            | ⬜ Not started | users+memberships exist; no `employees`, no employment status, no roster | M5                  |
| F-I2  | Operational tasks (checklists: opening, closing, cleaning, …)                        | ⬜ Not started | —                                                                        | M5                  |
| F-I3  | Activity logs (audit of order changes, refunds, discounts, price/permission changes) | ✅ Done        | `audit_logs` append-only, in-transaction, `audit` module                 | —                   |
| F-I3b | Activity logs for inventory / AI-approved actions                                    | ⬜ Not started | Those modules don't exist yet                                            | M4 / M6             |

## 10. Platform & cross-cutting

| ID    | Feature                                                                    | Status         | What exists / missing                                                        | Blocking dependency   |
| ----- | -------------------------------------------------------------------------- | -------------- | ---------------------------------------------------------------------------- | --------------------- |
| F-P1  | Authentication — email/password, JWT, refresh rotation, session revocation | ✅ Done        | jose HS256, 15-min access, rotating opaque refresh, `sessions` table         | —                     |
| F-P2  | RBAC — permissions, roles, branch narrowing, deny by default               | ✅ Done        | 51 permissions, 4 system roles, tests                                        | —                     |
| F-P3  | Invitations (staff onboarding)                                             | 🟡 Partial     | Invitation records + accept flow via UI; **no email transport**              | M2.5 (mail provider)  |
| F-P4  | Password reset                                                             | 🟡 Partial     | Token generation + reset screen; **no email transport**                      | M2.5                  |
| F-P5  | Multi-tenant RLS isolation                                                 | ✅ Done        | 48/48 enabled+forced, `app_api` non-owner role, cross-tenant tests           | —                     |
| F-P6  | Audit log (append-only, in-transaction)                                    | ✅ Done        | `audit_logs` + `recordAudit()`                                               | —                     |
| F-P7  | Outbox (transactional event write)                                         | 🟡 Partial     | `outbox_events` written in-transaction; **no consumer/worker**               | M2.5                  |
| F-P8  | Realtime — SSE for kitchen/operations/guest tracking                       | 🟡 Partial     | In-process SSE works; **no cross-instance fan-out**; no WebSocket            | M2.5 (worker) · D-011 |
| F-P9  | Health endpoints                                                           | ✅ Done        | `/health` OK; `/health/ready` fixed 2026-12-29 (BUG-01) + wire-protocol test | —                     |
| F-P10 | Config validation via Zod                                                  | ✅ Done        | `EnvSchema` validates everything, `PAYMENT_*` included since 2026-12-29      | —                     |
| F-P11 | OpenAPI document                                                           | ✅ Done        | 128 paths, drift test in CI                                                  | —                     |
| F-P12 | Design system + tokens                                                     | ✅ Done        | `packages/design-tokens`, `packages/ui`, `/design` galleries                 | —                     |
| F-P13 | Loading/empty/error/success states on every screen                         | 🟡 Partial     | In-component via `useResource`; 0 dedicated `loading/error/not-found` files  | M2.5                  |
| F-P14 | Responsive phone/tablet/desktop                                            | 🟡 Partial     | Tailwind breakpoints used; not verified in a browser (no E2E)                | M2.5                  |
| F-P15 | WCAG AA accessibility                                                      | 🟡 Partial     | Labels, focus states, contrast tokens; no automated a11y audit               | M2.5                  |
| F-P16 | Image / asset storage                                                      | 🟡 Partial     | Local-disk content-addressed store; not object storage                       | **D-012** · M2.5      |
| F-P17 | Rate limiting                                                              | 🟡 Partial     | One global limit; no per-route classes                                       | M2.5                  |
| F-P18 | Idempotency for order placement and payment webhooks                       | ✅ Done        | Request idempotency keys; webhook event dedupe                               | —                     |
| F-P19 | Unit / API tests                                                           | ✅ Done        | 127 tests, 0 failed (R)                                                      | —                     |
| F-P20 | Browser E2E (Playwright)                                                   | ⬜ Not started | No Playwright installed, no browser in sandbox                               | M2.5 (Xvfb/browser)   |
| F-P21 | CI (lint, typecheck, test, build, OpenAPI, Postgres migrations)            | ✅ Done        | `.github/workflows/ci.yml`                                                   | —                     |
| F-P22 | Deployment (web + API + worker + managed DB)                               | ⬜ Not started | Vercel project holds only a static HTML page; Supabase paused                | **D-003**, **D-004**  |
| F-P23 | Observability — metrics, tracing, alerting                                 | ⬜ Not started | Structured logs + request id only                                            | M7                    |
| F-P24 | Offline mode / PWA (PRD §10)                                               | ⬜ Not started | No service worker, no local queue                                            | M5 (after core)       |
| F-P25 | Multi-currency display                                                     | 🟡 Partial     | One org currency setting; no per-branch/currency conversion                  | M4                    |
| F-P26 | Platform super-admin (PRD §3.1)                                            | ⬜ Not started | No platform role or screens                                                  | M6 (with D-013)       |
| F-P27 | Subscription / plans / entitlements (PRD §13)                              | ⬜ Not started | Target tables only                                                           | **D-013**             |
| F-P28 | Backup / restore / PITR drill                                              | ⬜ Not started | No hosted DB yet                                                             | M7                    |

---

## Summary

| Status                         | Count            |
| ------------------------------ | ---------------- |
| ✅ Done                        | 28               |
| 🟡 Partial (incl. 1 Conflicts) | 16               |
| ⬜ Not started                 | 48               |
| Out of scope (noted)           | 1 (reservations) |
| **Total rows**                 | **93**           |

**Thematic read:** the _operational loop_ (QR → menu → order → kitchen → bill → cash/simulated-card →
receipt) is done. The _management loop_ (inventory, recipes, purchasing, analytics, CRM, AI,
workforce, platform billing) is not started. Everything partial clusters around: real payments
(D-010), a worker/outbox consumer, object storage (D-012), money representation (D-008), and the
missing hosted environment (D-003/D-004).

**Do not read "Done" without the audit.** "Done" here means _exists and is covered by a test or a
documented live harness on the implementation branch_ — not _deployed_. Nothing is deployed.

---

_End of FEATURE_STATUS_MATRIX.md. Related: `GAP_ANALYSIS.md` (same facts keyed to PRD sections) ·
`DEVELOPMENT_ROADMAP.md` · `DECISIONS.md`._

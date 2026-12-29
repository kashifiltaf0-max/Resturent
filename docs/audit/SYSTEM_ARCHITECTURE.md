# SYSTEM_ARCHITECTURE.md

> **Location note (2026-12-29):** this is one of the Task-2 audit documents. They were moved from `docs/` to `docs/audit/` when the sibling implementation branch was merged and its own specs took the plain names (`docs/SYSTEM_ARCHITECTURE.md`, `docs/DATABASE_SCHEMA.md` are the v1.0/v1.5 specifications; the audit's files are these). Sibling links inside this set (`SYSTEM_ARCHITECTURE.md`, `DATABASE_SCHEMA.md`) refer to the files in this folder.

**Inspection date:** 2026-12-29 · **Status:** target architecture (recorded here to fix the design
intent before any code is written on this branch).
**Basis:** `docs/PRD.md` (imported verbatim, PRD v1.0) §5–§12, §14–§20 and §7.1 "Foundational
decisions"; `docs/SYSTEM_ARCHITECTURE.md` (v1.0 spec) as the design
rationale; plus the working note _"target four-layer architecture"_ quoted in the Principal Engineer
brief (no source anywhere — see **D-005**). The numbering "Spec Part II" does not exist in any
reachable document (see `GAP_ANALYSIS.md` §0).

> **Reading note on sources.** Everything marked **(target)** belongs to this document set and has
> not been built. Everything marked **(existing)** is a verified fact about the sibling branch
> `arena/8c28ad4c-resturent` (read-only mirror), as audited in `PROJECT_AUDIT.md`. Dates: 2026-12-29.

---

## 1. Architecture at a glance

### 1.1 The four-layer target architecture

The brief calls for a **four-layer architecture**. No document in the workspace, Drive or GitHub
describes such a model (D-005), so this document defines one, from the PRD's own layers, and
pins it down here as the reference for everything that follows:

| Layer  | Name                                   | Owns                                                                                                                                                        | Never does                                                                                                         |
| ------ | -------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| **L1** | **Clients / experience**               | Guest web, management web, kitchen display, POS, waiter view                                                                                                | Query the DB; compute prices, totals, tax, discounts; decide status; hold secrets                                  |
| **L2** | **API edge & access control**          | HTTP endpoints (REST, `/api/v1`), authentication, tenant resolution, request validation, rate limiting, error contract, idempotency keys, background worker | Contain domain rules — it only routes, authenticates, validates and shapes                                         |
| **L3** | **Domain modules & platform services** | Business rules, transactions, state machines, pricing, permissions, audit, outbox, realtime fan-out, AI tool registry                                       | Talk to the network directly without an adapter; write tenant data without a tenant context                        |
| **L4** | **Data & platform storage**            | PostgreSQL (system of record), object storage (images/receipts), Redis (cache, rate limits, locks only), auth provider, external payment/webhook endpoints  | Be the source of truth for anything except PostgreSQL — no money, stock or status is derived from cache or browser |

Cross-cutting (in every layer): observability (structured logs with request ID, metrics), security
(secret handling, input validation at boundaries), audit.

```mermaid
flowchart TB
    subgraph L1["L1 · Clients (experience)"]
        GW["Guest web<br/>phone, table QR, no install"]
        MW["Management web<br/>owner · manager · staff"]
        KDS["Kitchen display · POS · Waiter"]
    end

    subgraph L2["L2 · API edge &amp; access control"]
        AUTHN["Authentication<br/>staff JWT + guest table token"]
        TENANT["Tenant & branch resolution<br/>org from token, branch from claim"]
        VALID["Validation · rate limit · idempotency<br/>single error envelope · request ID"]
        REST["REST /api/v1"]
        SSE["Realtime fan-out<br/>SSE (target: WS)"]
        WORKER["Background worker<br/>(target) outbox consumer · mail · jobs"]
    end

    subgraph L3["L3 · Domain modules &amp; platform services"]
        DOM["Domain modules 1..n<br/>orders · catalogue · menus · floor · payments ·<br/>inventory · procurement · CRM · analytics · AI"]
        PLAT["Platform services<br/>identity · permissions · audit · event bus · notifications"]
        AIG["AI gateway + tool registry<br/>read-only tools · human-approved writes"]
    end

    subgraph L4["L4 · Data &amp; platform storage"]
        PG[("PostgreSQL<br/>system of record<br/>RLS · audit · outbox")]
        OBJ[("Object storage<br/>images · receipts")]
        RDS[("Redis<br/>cache · rate limits · locks only")]
        EXT["External providers<br/>payment gateway · webhooks · email · LLM"]
    end

    GW --> AUTHN
    MW --> AUTHN
    KDS --> AUTHN
    AUTHN --> TENANT --> VALID
    VALID --> REST --> DOM
    VALID --> SSE
    DOM --> PLAT
    DOM --> PG
    DOM --> OBJ
    VALID --> RDS
    WORKER --> PG
    WORKER --> EXT
    DOM --> EXT
    AIG --> DOM
    AIG --> PG
    PLAT --> PG
```

### 1.2 The rule that makes the layers real

Everything the product promises (correct prices, correct totals, legal status transitions, correct
stock deduction, verified payments, entitlements, permissions) is decided in **L3 on top of L4**. L1
is a view over that. Any L1 logic that looks like a rule (a price, a total, a "can I?" check) is a
defect. This mirrors the PRD's non-negotiable: _"Business logic → Service layer … API → Business
logic → Database … No business logic in components."_

### 1.3 Current state against the four layers (2026-12-29)

| Layer                | Built?                 | What exists (existing branch)                                                                                                                                                                                                                                 | What is missing                                                                                                                                                                                                                                                                                                      |
| -------------------- | ---------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| L1 Clients           | **Partial**            | 2 Next.js 16 apps: guest (10 pages) + management (48 pages). Kitchen display and POS are pages of management-web. No waiter-specific view. No offline mode.                                                                                                   | 58 pages, **0 unit tests**, **0 E2E**; guest payment page; delivery; waiter order-taking screen; multi-language; PWA/offline                                                                                                                                                                                         |
| L2 API edge          | **Partial–strong**     | Fastify 5, 16 module dirs, 128 documented paths, Zod + TypeBox validation, auth (jose HS256, rotating refresh), `withTenant` role switch, rate limit (global only), error envelope, pino + request id, OpenAPI; **SSE** in-process                            | **Worker process absent** (outbox written, never consumed); no per-endpoint rate limit tuning; idempotency supported on orders/webhooks only; no WebSocket upgrade; `PAYMENT_*` now schema-validated (BUG-02 fixed 2026-12-29); `/health/ready` fixed on real Postgres (BUG-01 fixed 2026-12-29, wire-protocol test) |
| L3 Domain + platform | **Partial**            | 3 milestones of modules (platform core, catalogue/menu/floor, ordering + kitchen ops + payments) — all in `apps/api/src/modules/*/services/*.ts`, transactionally tested; platform services: permissions, audit (append-only), outbox (write), realtime (SSE) | inventory, procurement, recipes, CRM, marketing, analytics, AI, notifications — **none**; staff scheduling; delivery; promotions; loyalty; platform super-admin                                                                                                                                                      |
| L4 Data              | **Partial–strong**     | PostgreSQL schema `app`, 54 tables, RLS on 48 (enabled + forced), 9 security-definer functions, 11 append-only tables, roles `app_api` / owner, dual driver (PGlite dev/tests, `postgres` real), Drizzle migrations                                           | Only 54 of the target ~114 tables; no object storage (images are on local disk inside the API process); no Redis; no read replica; no backup/restore drill; no PITR; tables for inventory (11), procurement (7), CRM (6), analytics (4), AI (9), promotions, notifications are absent (see `DATABASE_SCHEMA.md`)     |
| External providers   | **None in production** | `SimulatedProvider` for cards (deliberate, labelled `isSimulated`); no gateway, no mailer, no LLM                                                                                                                                                             | A real payment provider (decision **D-010**), mail, LLM provider                                                                                                                                                                                                                                                     |

---

## 2. Current (existing) architecture — as built

Everything in this section is **(existing)** — verified on `arena/8c28ad4c-resturent`.

### 2.1 Deployment shape today

```mermaid
flowchart LR
    subgraph dev["Developer machine (the only place it runs today)"]
        CWEB["customer-web<br/>next dev :3000"]
        MWEB["management-web<br/>next dev :3001"]
        API["apps/api<br/>Fastify :4000"]
        PG[("PGlite<br/>embedded Postgres in-process<br/>apps/api/.data or :memory:")]
    end
    CWEB -->|"HTTP /api/v1 + SSE"| API
    MWEB -->|"HTTP /api/v1 + SSE"| API
    API --> PG
```

Facts:

- **One API process serves everything.** SSE streams (kitchen, operations, order tracking) are held
  in memory in that process. A second API instance would not see the first one's streams — there is
  no cross-process fan-out today (the outbox exists for that, but has no consumer).
- **PGlite** (an in-process WASM Postgres) is the default driver. The `postgres` driver exists in
  `packages/database/src/client.ts` and is used by CI. `/health/ready` used to break on it
  (BUG-01, fixed 2026-12-29; regression test `packages/database/test/postgres-ping.test.ts`).
- **No Redis, no object storage, no worker.** Product images are validated by magic number and
  written under a content-addressed name on the **local filesystem** (`apps/api/src/modules/assets/`,
  up to 5 MB, SHA-256 name); this works for one instance and breaks behind a load balancer without a
  shared volume.
- **No deployment.** Vercel holds only a static HTML dashboard (`servemind-dashboard`), not these
  apps; the Supabase project is paused and has no schema.

### 2.2 Request path today (one example: guest places an order)

```mermaid
sequenceDiagram
    autonumber
    participant G as Guest phone (L1)
    participant E as Fastify edge (L2)
    participant O as orders module (L3)
    participant DB as PostgreSQL via withTenant (L4)
    G->>E: POST /api/v1/public/tables/{token}/orders<br/>{sessionId, lines[{productId, qty, modifiers}], idempotencyKey}
    E->>E: resolve guest token → table_qr_by_token() → org, branch, table
    E->>E: validate body (TypeBox) · rate limit
    E->>O: placeGuestOrder(context, body)
    O->>DB: BEGIN; set local role app_api; set app.current_organization_id
    O->>DB: ensure_guest_session / read published menu snapshot, prices, modifiers
    O->>O: price every line server-side (no client price trusted)
    O->>DB: INSERT orders, order_items, order_item_modifiers, order_status_history, outbox_events — one transaction
    DB-->>O: commit
    O->>E: order (with server total)
    E-->>G: 201 {order}
    E-->>G: SSE frame on /public/tables/{token}/orders/{orderId}/stream
```

The pattern is uniform across modules: edge authenticates and validates → service opens a tenant
transaction (`withTenant` → `set local role app_api` so RLS applies) → every read/write in one
transaction → domain event to `outbox_events` inside the same transaction. It is the target pattern;
it is the implementation's strongest asset.

### 2.3 Data flow today (modules, realtime, events)

```mermaid
flowchart TB
    subgraph clients["L1 clients"]
        GUEST["customer-web<br/>10 pages"]
        MGMT["management-web<br/>48 pages"]
    end
    subgraph api["L2+L3 apps/api"]
        AUTH["auth module<br/>JWT HS256 · refresh rotation"]
        ORG["organizations · restaurants · branches · members · roles · users"]
        CAT["catalogue · menus · floor · assets"]
        ORD["orders (guest) · operations (staff)"]
        PAY["payments · bills · shifts · receipts"]
        AUD["audit · realtime (in-process SSE)"]
    end
    subgraph data["L4"]
        PG[("PGlite / Postgres<br/>schema app · 54 tables")]
        FS[("Local filesystem<br/>content-addressed images")]
    end

    GUEST --> AUTH & ORD & PAY
    MGMT --> AUTH & ORG & CAT & ORD & PAY & AUD
    AUTH --> PG
    ORG --> PG
    CAT --> PG
    CAT --> FS
    ORD --> PG
    PAY --> PG
    AUD --> PG
    ORD -- "insert outbox_events (no consumer)" --> PG
    ORD -- "SSE frames" --> MGMT
    ORD -- "SSE frames" --> GUEST
```

### 2.4 Component inventory (existing, by route module)

The table column is the **schema file** that owns the tables (verified: every one of the 54 tables
appears exactly once across the 7 schema files listed; `packages/database/src/schema/`).

| Module (API)                               | Responsibility                                                                               | Schema file → tables it owns (54 total)                                                                                          |
| ------------------------------------------ | -------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| **identity/auth**                          | sign-in/up, refresh, logout, password reset, account                                         | `identity.ts` → users, user_profiles, sessions, password_reset_tokens                                                            |
| **access/members/roles**                   | memberships, role bundles, permission map, branch-narrowed role assignment, invitations      | `access.ts` → memberships, roles, permissions, role_permissions, user_role_assignments, invitations                              |
| **organizations / restaurants / branches** | tenant profile + settings, restaurant (brand), branches                                      | `tenancy.ts` → organizations, organization_settings, restaurants, branches                                                       |
| **floor / branch**                         | branch settings, operating hours, seating areas, tables, QR codes, assets                    | `floor.ts` → branch_settings, branch_operating_hours, seating_areas, dining_tables, table_qr_codes, assets                       |
| **catalog**                                | categories, tax rates, products, variants, modifier groups/options, product↔modifier links   | `catalog.ts` → categories, tax_rates, products, product_variants, modifier_groups, modifiers, product_modifier_groups            |
| **menus**                                  | menus, sections, menu items, branch product overrides, publish versions, price history       | `menus.ts` → menus, menu_categories, menu_items, branch_product_overrides, menu_versions, product_price_history                  |
| **orders (guest)**                         | dining sessions, orders, order items, modifiers, status history, reviews                     | `ordering.ts` → dining_sessions, orders, order_items, order_item_modifiers, order_status_history, reviews                        |
| **operations (staff)**                     | kitchen stations, tickets, ticket items, order edits, order refunds                          | `operations.ts` → kitchen_stations, kitchen_tickets, kitchen_ticket_items, order_edits, order_refunds                            |
| **payments / POS**                         | payment methods, bills, bill items, payments, transactions, webhook events, receipts, shifts | `payments.ts` → payment_methods, bills, bill_items, payments, payment_transactions, payment_webhook_events, receipts, pos_shifts |
| **platform**                               | audit log, transactional outbox                                                              | `platform.ts` → audit_logs, outbox_events                                                                                        |

Notable structural facts (verified in the schema files): **branch scope is carried on
`user_role_assignments.branch_id`** (null = org-wide) — there is no separate `user_branches` table;
**assets are linked to products via `products.image_asset_id`** (no `product_images` table);
**reviews carry `complaint_category`** but there is no `review_responses` table; **POS shift
variance is a column on `pos_shifts`** (`opening_float`, `expected_cash`, `counted_cash`, `variance`)
— there are no `shift_events`, `cash_movements` or `shift_reconciliations` tables. Terms like
"ledger" in this document therefore mean the append-only `payment_transactions` / `payments` rows,
not a separate ledger table.

---

## 3. Target architecture (the four layers in detail)

### 3.1 L1 — Clients

| App            | Who                     | What it must do                                                                                                                                            | Today                                                                |
| -------------- | ----------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------- |
| Guest web      | Diner, no account       | Scan QR → browse menu → cart → order → track → (target) pay → review                                                                                       | 10 pages, ordering loop complete; no payment, no delivery, no search |
| Management web | Owner / manager / staff | Onboarding, menu & pricing, floor & QR, team & roles, orders, kitchen display, POS & payments, (target) inventory, procurement, reports, CRM, AI approvals | 48 pages; no reports, inventory, procurement, CRM, AI                |
| Waiter view    | Waiter (phone)          | Take order at table, call bills, table map                                                                                                                 | **not built** (only table map inside floor management)               |
| Platform admin | ServeMind operator      | Tenant lifecycle, plan entitlement, support access audited                                                                                                 | **not built**                                                        |

All L1 code: Next.js App Router, server components read from the API (never the DB), tokens kept in
httpOnly cookies via the API's cookie mode (existing behaviour), every screen has
loading / empty / error / success states, responsive phone/tablet/desktop, WCAG AA.

### 3.2 L2 — API edge

- **REST `/api/v1`** (keep — existing surface, 128 paths documented in OpenAPI). Every request:
  authn → tenant resolution → schema validation (Zod at the boundary, TypeBox for response
  contracts) → handler → typed error envelope `{ error: { code, message, details? } }` — no stack
  traces, no SQL text. Request ID in every log line and every error.
- **Rate limits** — today one global limit. Target: per-route classes (public lookup, guest write,
  auth, staff read/write), keyed by IP + token subject, backed by Redis when >1 instance.
- **Idempotency** — `Idempotency-Key` on every POST that can create money or state (orders, payments,
  refunds, bills); stored response replayed; already done for orders and webhooks.
- **Realtime** — today SSE (in-process). Target: WebSocket (PRD §14) _or_ SSE retained if the
  single-instance constraint is accepted (D-011); either way fan-out must go through the outbox, not
  process memory, before a second API instance is allowed.
- **Worker** — a second process from the same codebase, consuming `outbox_events`: realtime
  fan-out, notifications (email/SMS), webhook delivery, AI embeddings/forecasts, scheduled jobs
  (shift close reminders, summary rollups). At-least-once; consumers idempotent.
- **Health** — `/health` (liveness, no dependency), `/health/ready` (DB ping). The real-Postgres
  `ping()` defect (BUG-01) was fixed on 2026-12-29 and is covered by a test; the endpoints are now
  safe for an orchestrator's readiness probe.

### 3.3 L3 — Domain modules & platform services

Each module owns its tables and exposes **services** (functions taking an actor + tenant context)
and **routes** (thin). Modules talk to each other only through services or domain events — not by
reaching into another module's tables. Target module map (existing in **bold**):

```
**identity/auth**  **organizations**  **restaurants**  **branches**  **members/roles/permissions**  **audit**
**catalog** (categories, products, variants, modifiers, tags, allergens)
**menus** (menus, sections, items, versions, publish, branch assignment, (target) time windows)
**floor** (areas, tables, QR, sessions)   **orders** (guest + staff)   **operations** (kitchen, edits, attention)
**payments** (methods, bills, splits, payments, refunds, receipts, shifts, ledger)   **reviews**
inventory (ingredients, units, stock, movements, counts, transfers, waste)      ← M4 target
procurement (suppliers, purchase orders, receipts, supplier prices)              ← M4 target
recipes (recipe versions, components, yield, costing)                            ← M4 target
promotions (promotions, coupons, price lists, eligibility, redemptions)         ← M5 target (PRD C4)
customers (profiles, consent, addresses, loyalty ledger, campaigns)              ← M5 target (PRD H)
analytics (daily summaries, profitability snapshots, branch KPIs, forecasts)     ← M5 target (PRD E, G)
ai (assistant sessions, tool calls, approvals, forecasts, recommendations)       ← M6 target (PRD G)
notifications (templates, deliveries, preferences)                               ← M7 target
platform (tenants, plans, subscriptions, entitlements, support access)           ← target (PRD §13)
```

Platform services (domain-free, usable by every module): **permissions** (resolution: user →
membership → role → permission, branch-narrowed, deny by default, no cross-request cache),
**audit** (append-only, written in the same transaction for critical actions), **outbox**
(transactional event write), **realtime** (fan-out), **notifications** (template + channel),
**AI gateway** (read-only tools, human-approved write proposals).

### 3.4 L4 — Data & platform storage

- **PostgreSQL** is the single source of truth. Schema `app`. Every tenant-owned table carries
  `organization_id` (and `branch_id` where branch-scoped), RLS **enabled and forced**, and the API's
  runtime role is a **non-owner** role (`app_api`) so RLS is actually enforced. Tenant isolation does
  not rely on a `WHERE` clause being remembered (see `SECURITY_PLAN.md`).
- **Money**: integer minor units stored as `BIGINT` + ISO-4217 currency code. (The existing branch
  stores `numeric(14,4)` (16 tables, 34 columns); this is a conflict recorded as **D-008** —
  resolved to BIGINT minor units for new tables, migration of the existing 16 tables in M0.5.)
- **Timestamps**: `timestamptz`, UTC; reports compute day boundaries in the branch's timezone.
- **Object storage** for product images and receipt PDFs (replaces the local-disk `assets` module;
  D-012).
- **Redis** only for cache, rate-limit counters and short-lived locks — never the truth for stock,
  money or status.
- **External providers** behind adapters, one adapter per provider, chosen by configuration; the
  payment adapter is the only code that sees the gateway's raw payload.

---

## 4. Target deployment topology

```mermaid
flowchart TB
    CDN["CDN / TLS / WAF"]
    subgraph vpc["Private network"]
        WEB["web<br/>Next.js guest + management"]
        API1["api instance 1"]
        API2["api instance 2"]
        WK["worker<br/>outbox consumer · jobs · mail"]
        PG[("PostgreSQL<br/>primary + PITR backup<br/>read replica for reports (later)")]
        RDS[("Redis<br/>rate limit · cache · locks")]
        S3[("Object storage<br/>images · receipts")]
    end
    PAYGW["Payment gateway"]
    MAIL["Email provider"]
    LLM["LLM provider"]

    CDN --> WEB --> CDN
    WEB --> API1
    WEB --> API2
    API1 --> PG & RDS & S3
    API2 --> PG & RDS & S3
    WK --> PG & S3
    API1 --> PAYGW & MAIL
    WK --> PAYGW & MAIL & LLM
    API1 --> LLM
```

Rules: 2+ API instances are allowed **only after** realtime fan-out moves to the outbox/Redis
(§3.2); the worker runs the same image with a different command; secrets are injected by the
platform, never in the image or repository; staging is the same topology with synthetic data.

---

## 5. Comparison grid — existing vs target, by layer

| Concern             | Existing (2026-12-29)                                                                 | Target                                                    | Delta                                        |
| ------------------- | ------------------------------------------------------------------------------------- | --------------------------------------------------------- | -------------------------------------------- |
| Client framework    | Next 16 + React 19 + Tailwind 4                                                       | same                                                      | —                                            |
| API framework       | Fastify 5 + TypeBox                                                                   | same                                                      | —                                            |
| Persistence         | PGlite (dev/tests) + `postgres` driver                                                | Postgres 16+ managed                                      | driver path has BUG-01; no managed DB exists |
| Tenancy model       | org → restaurant → branch; `organization_id` on all tenant tables                     | same                                                      | —                                            |
| Isolation           | RLS enabled+forced on 48 tables, `app_api` non-owner role, security-definer functions | same + inventory/CMS tables                               | extend to ~114 tables                        |
| Auth: staff         | JWT HS256 15 min + rotating opaque refresh, session-bound                             | same; optionally move to Supabase Auth (D-009)            | Supabase Auth is unused today                |
| Auth: guest         | signed table token, session per table visit                                           | same                                                      | —                                            |
| Permissions         | 51 permissions, 4 system roles, branch-narrowed membership                            | same, + inventory/analytics/AI permissions                | add                                          |
| Money               | `numeric(14,4)` + BigInt scale helper                                                 | **BIGINT minor units** + currency                         | **conflict D-008**                           |
| Realtime            | SSE, in-process                                                                       | outbox-driven fan-out; WS or SSE (D-011)                  | rebuild fan-out                              |
| Async               | outbox table, no consumer                                                             | worker consuming outbox (idempotent)                      | build                                        |
| Files               | local disk, content-addressed                                                         | object storage with signed access                         | rebuild module                               |
| Payments            | SimulatedProvider only                                                                | real gateway adapter + webhooks + idempotent verification | build (D-010)                                |
| Email/notifications | none                                                                                  | templates + provider                                      | build                                        |
| AI                  | none                                                                                  | gateway + read-only tools + approval workflow             | build                                        |
| Search              | none                                                                                  | Postgres full-text (menus/products); later vector         | build                                        |
| Observability       | pino + request id                                                                     | + metrics, traces, alerting                               | thin                                         |
| CI/CD               | GitHub Actions: verify + Postgres migration job (sibling)                             | + deploy pipeline, + E2E                                  | extend                                       |
| Hosting             | none                                                                                  | web + API + worker + managed PG + Redis + object storage  | greenfield                                   |

---

## 6. Architectural decisions taken in this document (details in DECISIONS.md)

| Ref   | Decision                                                                                                                                                                    | Section here |
| ----- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------ |
| D-005 | "Four-layer architecture" is defined as L1 Clients · L2 API edge · L3 Domain modules & platform services · L4 Data & storage (no source document exists for "Spec Part II") | §1.1, §3     |
| D-009 | Keep the API's own JWT auth as the system of record for staff identity; do not adopt Supabase Auth (it is unused, paused and 0 rows)                                        | §5           |
| D-011 | Realtime transport: keep SSE but move fan-out to the outbox before scaling past 1 API instance; WebSocket only if the PRD requirement is enforced                           | §3.2         |
| D-012 | Object storage replaces local-disk `assets`; contract unchanged (content-addressed keys)                                                                                    | §3.4         |
| D-008 | Money representation: BIGINT minor units (brief) vs `numeric(14,4)` (existing) — new tables use BIGINT; migration of existing in M0.5                                       | §3.4         |

---

_End of SYSTEM_ARCHITECTURE.md. Related: `PROJECT_AUDIT.md` · `GAP_ANALYSIS.md` ·
`DATABASE_SCHEMA.md` · `SECURITY_PLAN.md` · `FEATURE_STATUS_MATRIX.md` ·
`DEVELOPMENT_ROADMAP.md` · `DECISIONS.md`._

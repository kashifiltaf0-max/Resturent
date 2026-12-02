# SYSTEM_ARCHITECTURE.md

**Document type:** technical architecture specification
**Product:** ServeMind — Restaurant OS (working name)
**Version:** 1.0 — first authored version
**Status:** Approved baseline for engineering. Supersedes the derived decisions in ADR-0001…0006 where it is more specific.
**Inputs:** [`PRD.md`](PRD.md) (authoritative product requirements), [`SYSTEM_ARCHITECTURE.brief.md`](SYSTEM_ARCHITECTURE.brief.md) (commission)

---

## 0. How to read this document

- **Confirmed** = decided, and implementation must follow it. Changing it needs an ADR.
- **Recommended** = the chosen approach with trade-offs documented; may be revisited with a reason.
- Every module in §2 lists the data it **owns**. Ownership is the rule that keeps a modular monolith
  from becoming a ball of mud: no module reads another module's tables.
- Where this document and the PRD disagree, the PRD wins on _product_ behaviour and this document wins
  on _technical_ structure; conflicts are listed in §13.

---

## 1. Architecture overview

### 1.1 Product architecture

Five experiences, one data foundation:

```
 Guest experience        Restaurant operations      Business management
 (phone, no install)     (waiter, cashier, KDS)     (menus, stock, finance)
        │                        │                          │
        └──────────────┬─────────┴──────────────────────────┘
                       ▼
        ┌──────────────────────────────────────────┐
        │   Shared business data foundation        │
        │   PostgreSQL · tenant/branch isolation   │
        │   transactional integrity · audit trail  │
        └──────────────────────────────────────────┘
                       ▲
                       │ read-only, tool-mediated
        ┌──────────────┴──────────────────────────┐
        │  Restaurant intelligence (AI layer)     │
        │  grounded analytics · approvals         │
        └─────────────────────────────────────────┘
```

The AI layer sits **above** the business services and reads through authorised tools; it never writes
to transactional tables directly (§7).

### 1.2 Logical architecture

| Layer             | Contains                                                                                   | Rule                                                |
| ----------------- | ------------------------------------------------------------------------------------------ | --------------------------------------------------- |
| Clients           | Guest web, management web, KDS, POS (browser-based)                                        | Talk HTTP/JSON + realtime; never touch the database |
| API edge          | Fastify: authn, tenant resolution, validation, error contract, rate limits                 | No business logic beyond routing and shaping        |
| Domain modules    | 29 modules (§2), each owning its tables                                                    | Communicate via service interfaces or domain events |
| Platform services | Identity, tenant, audit, event bus, notification dispatch                                  | Domain-free                                         |
| Data              | PostgreSQL (system of record), Redis (cache/locks only), object storage (images, receipts) | Postgres is the only source of truth                |
| Intelligence      | AI orchestration + tool registry + analytics queries                                       | Read-only against business services                 |

### 1.3 Deployment architecture

| Environment | Shape                                                                                               | Data                                     |
| ----------- | --------------------------------------------------------------------------------------------------- | ---------------------------------------- |
| Local       | 3 Node processes + embedded PostgreSQL (PGlite)                                                     | Disposable                               |
| CI          | Same images, ephemeral DB; plus a job against real `postgres:16`                                    | Ephemeral                                |
| Staging     | Containers: `web`, `api`, `worker`, `postgres`, `redis`, `object-storage`                           | Seeded reference data, synthetic records |
| Production  | Same topology, ≥2 API instances behind a load balancer, managed PostgreSQL with PITR, managed Redis | Real data, backups, retention policy     |

One deployable unit initially: the **modular monolith** (§1.4). A background **worker** process runs
from the same codebase, consuming the outbox — separate process, same image, no separate service.

### 1.4 Foundational decisions (confirmed)

| Decision         | Choice                                                                                               | Justification                                                                                                         |
| ---------------- | ---------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| Multi-tenancy    | Single database, shared schema, `organization_id` on every tenant-owned row, RLS as defence in depth | Cheapest to operate, keeps cross-entity joins and reporting possible; RLS prevents a missed `where` from leaking data |
| Service shape    | Modular monolith + worker                                                                            | PRD forbids unnecessary microservices; transactions across order/payment/inventory must stay local                    |
| Language/runtime | TypeScript on Node 22 LTS                                                                            | One language across API and clients; shared contracts                                                                 |
| HTTP             | REST/JSON, versioned path                                                                            | Brief specifies REST; simplest to document, cache and integrate                                                       |
| Realtime         | WebSocket (server → client push), same-origin upgrade                                                | Kitchen and guest tracking need push, not polling                                                                     |
| Async work       | Transactional outbox + worker, at-least-once delivery, idempotent consumers                          | Guarantees no lost side effects without 2PC                                                                           |
| Database         | PostgreSQL 16+                                                                                       | Approved; `numeric`, `timestamptz`, partial indexes, RLS, `jsonb`                                                     |
| Cache            | Redis: cache, rate limits, short-lived locks                                                         | Never the source of truth for stock or money                                                                          |
| Files            | Object storage, presigned uploads                                                                    | Menu images and receipts must not live in the database                                                                |
| AI               | Provider-independent gateway, tool-only data access, human approval for writes                       | PRD §G; prevents hallucinated data and unauthorised changes                                                           |
| Auth             | Session tokens (JWT access + rotating refresh) for staff; scoped table token for guests              | Guests must not need accounts; staff need revocable sessions                                                          |
| Deployment       | Containers, single region initially                                                                  | No approved multi-region requirement                                                                                  |

**Recommended but not yet binding** (revisit with load data): read replicas for reporting, table
partitioning for `orders`/`order_items`/`inventory_movements`, and a separate reporting schema built by
nightly jobs. See §11.

### 1.5 Infrastructure overview

```
                    ┌──────────── CDN / TLS / WAF ────────────┐
                    │                                          │
        ┌───────────▼───────────┐                 ┌────────────▼─────────────┐
        │  Web (Next.js)        │                 │  API (Fastify, ≥2)       │
        │  guest · management   │──HTTP/WS───────►│  authn · tenant · modules│
        └───────────────────────┘                 └───┬───────────┬──────────┘
                                                     │           │
                            ┌────────────────────────▼──┐   ┌────▼─────────────┐
                            │ PostgreSQL (primary + PITR)│   │ Redis (cache/lock)│
                            └────────────────────────────┘   └──────────────────┘
                                                     │
                            ┌────────────────────────▼──────────────┐
                            │ Worker (outbox consumer, jobs, AI)     │
                            └───────┬──────────────────┬────────────┘
                                    │                  │
                        ┌───────────▼──────┐  ┌────────▼─────────────┐
                        │ Object storage    │  │ External providers    │
                        │ images, receipts  │  │ payments, email, LLM  │
                        └───────────────────┘  └───────────────────────┘
```

---

## 2. Component architecture

Twenty-nine modules. "Owns" = the tables only this module writes. "Events" = domain events published
(`p` in the dependency matrix) or consumed (`c`).

### 2.1 Platform and identity

| #   | Module                    | Responsibility                                                                                  | Owns                                                                                              | Depends on             | Publishes                                        |
| --- | ------------------------- | ----------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------- | ---------------------- | ------------------------------------------------ |
| 1   | Identity & authentication | Staff accounts, credentials, sessions, refresh rotation, password reset, invitations acceptance | `users`, `user_profiles`, `sessions`, `password_reset_tokens`                                     | Notification           | `user.registered`, `session.revoked`             |
| 2   | Organization & tenant     | Tenant lifecycle, settings, currency/locale, plan linkage                                       | `organizations`, `organization_settings`, `subscriptions`                                         | Subscription, Audit    | `organization.created`, `organization.suspended` |
| 3   | Branch management         | Branch registry, hours, operating policies, branch settings                                     | `branches`, `branch_settings`                                                                     | Organization           | `branch.opened`, `branch.closed`                 |
| 4   | Access control (RBAC)     | Roles, permissions, memberships, assignments, permission resolution                             | `memberships`, `roles`, `permissions`, `role_permissions`, `user_role_assignments`, `invitations` | Identity, Organization | `membership.granted`, `membership.revoked`       |
| 5   | Subscription & billing    | Plans, limits, feature flags, invoice records                                                   | `subscription_plans`, `subscription_invoices`                                                     | Organization           | `subscription.changed`                           |
| 6   | Audit & observability     | Append-only audit trail, actor/action/target, request correlation                               | `audit_logs`                                                                                      | —                      | —                                                |

### 2.2 Catalogue and pricing

| #   | Module               | Responsibility                                                      | Owns                                                                                                                      | Depends on        | Publishes                               |
| --- | -------------------- | ------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------- | ----------------- | --------------------------------------- |
| 7   | Product catalogue    | Products, variants, images, categories, modifiers, allergen data    | `categories`, `products`, `product_variants`, `product_images`, `modifier_groups`, `modifiers`, `product_modifier_groups` | —                 | `product.created`, `product.updated`    |
| 8   | Menu composition     | Menus, sections, branch assignment, time windows, availability      | `menus`, `menu_categories`, `menu_products`, `branch_product_settings`                                                    | Catalogue, Branch | `menu.published`, `product.unavailable` |
| 9   | Pricing & promotions | Price lists, branch overrides, scheduled prices, discounts, bundles | `price_lists`, `product_prices`, `promotions`, `promotion_targets`, `coupons`                                             | Catalogue, Branch | `price.changed`, `promotion.started`    |

### 2.3 Guest experience

| #   | Module                | Responsibility                                                                                             | Owns                                            | Depends on                    | Publishes                                                              |
| --- | --------------------- | ---------------------------------------------------------------------------------------------------------- | ----------------------------------------------- | ----------------------------- | ---------------------------------------------------------------------- |
| 10  | QR & entry            | Table QR issue/rotate/disable, signed table tokens, entry resolution                                       | `table_qr_codes`                                | Tables, Branch                | `qr.rotated`                                                           |
| 11  | Guest menu experience | Publishes the public menu payload (cached), search, featured items, recommendations surface                | — (reads 7–9)                                   | Catalogue, Menu, Pricing      | —                                                                      |
| 12  | Cart & checkout       | Server-validated carts, price/availability re-check, totals, tax and service charge, idempotent submission | `carts`, `cart_items`                           | Catalogue, Pricing, Order     | `cart.abandoned`                                                       |
| 13  | Customer ordering     | Order creation from cart, order types, dine-in sessions linkage                                            | `orders`, `order_items`, `order_item_modifiers` | Cart, Tables, Order lifecycle | `order.placed`                                                         |
| 14  | Order lifecycle       | Status machine, transitions, cancellation, snapshots, history                                              | `order_status_history`, `order_assignments`     | Ordering                      | `order.confirmed`, `order.ready`, `order.completed`, `order.cancelled` |
| 15  | Order tracking        | Guest-facing status projection, ETA estimation from kitchen history                                        | — (reads 14, 20)                                | Order lifecycle, KDS          | —                                                                      |
| 16  | Reviews & feedback    | Ratings, reviews, responses, complaint categories, verified-purchase rules                                 | `reviews`, `review_responses`                   | Order lifecycle               | `review.submitted`                                                     |

### 2.4 Operations

| #   | Module                     | Responsibility                                                        | Owns                                                                                                   | Depends on         | Publishes                                                |
| --- | -------------------------- | --------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------ | ------------------ | -------------------------------------------------------- |
| 17  | Table & session management | Floor state, occupancy, dining sessions, transfers, bill association  | `tables`, `dining_sessions`                                                                            | Branch             | `table.occupied`, `table.released`                       |
| 18  | Kitchen display (KDS)      | Ticket generation, station routing, preparation state, timers, delays | `kitchen_tickets`, `kitchen_ticket_items`, `kitchen_stations`                                          | Order lifecycle    | `ticket.ready`, `ticket.delayed`                         |
| 19  | POS & cashiering           | Counter order entry, bills, split/merge, cash handling, shift reports | `pos_shifts`, `bills`, `bill_items`, `cash_drawer_events`                                              | Ordering, Payments | `bill.closed`, `shift.closed`                            |
| 20  | Payment management         | Payment intents, capture, refunds, provider webhooks, reconciliation  | `payment_methods`, `payments`, `payment_transactions`, `refunds`, `payment_webhook_events`, `receipts` | Order lifecycle    | `payment.captured`, `payment.failed`, `payment.refunded` |
| 21  | Employee management        | Staff records, station assignment, shift coverage, labour hours       | `employees`, `employee_assignments`, `shift_schedules`                                                 | Branch, RBAC       | `shift.scheduled`                                        |

### 2.5 Supply chain

| #   | Module        | Responsibility                                                                        | Owns                                                                                                                                                                                                                                                                 | Depends on           | Publishes                                      |
| --- | ------------- | ------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------- | ---------------------------------------------- |
| 22  | Inventory     | Ingredients, units, balances, append-only movement ledger, counts, transfers, wastage | `units_of_measure`, `measurement_conversions`, `ingredient_categories`, `ingredients`, `inventory_locations`, `inventory_balances`, `inventory_movements`, `inventory_counts`, `inventory_count_items`, `stock_transfers`, `stock_transfer_items`, `wastage_records` | Branch, Orders       | `stock.low`, `stock.depleted`, `stock.counted` |
| 23  | Recipes & BOM | Versioned recipes, ingredient quantities, yield, cost snapshots                       | `recipes`, `recipe_versions`, `recipe_ingredients`                                                                                                                                                                                                                   | Inventory, Catalogue | `recipe.versioned`                             |
| 24  | Procurement   | Suppliers, catalogues, purchase orders, goods receipts, supplier invoices             | `suppliers`, `supplier_products`, `purchase_orders`, `purchase_order_items`, `goods_receipts`, `goods_receipt_items`, `supplier_invoices`                                                                                                                            | Inventory, Branch    | `purchase_order.approved`, `goods_received`    |

### 2.6 Intelligence, insight and integration

| #   | Module                | Responsibility                                                                         | Owns                                                                                                                                                                       | Depends on                               | Publishes                                                 |
| --- | --------------------- | -------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------- | --------------------------------------------------------- |
| 25  | Analytics & reporting | Derived tables, daily summaries, profitability, branch comparison, snapshots           | `daily_summaries`, `reporting_snapshots`, `expense_records`, `financial_adjustments`                                                                                       | Orders, Payments, Inventory, Procurement | `summary.ready`                                           |
| 26  | AI intelligence       | Provider gateway, tool registry, grounded retrieval, conversations, approvals, budgets | `ai_conversations`, `ai_messages`, `ai_tool_definitions`, `ai_tool_executions`, `ai_approvals`, `ai_action_logs`, `ai_usage_records`, `ai_recommendations`, `ai_forecasts` | Analytics, all read services             | `ai.action_proposed`, `ai.action_approved`                |
| 27  | Notifications         | In-app, email, SMS/push dispatch, preferences, retries                                 | `notifications`, `notification_preferences`                                                                                                                                | Identity, Branch                         | `notification.delivered`                                  |
| 28  | Integrations & events | Outbox, webhook endpoints/deliveries, external connection state, sync logs             | `outbox_events`, `webhook_endpoints`, `webhook_deliveries`, `integration_connections`, `integration_sync_logs`                                                             | —                                        | `integration.failed`                                      |
| 29  | Customer & CRM        | Customer profiles, consent history, loyalty ledger, segmentation, campaigns            | `customers`, `customer_consents`, `customer_addresses`, `customer_preferences`, `loyalty_accounts`, `loyalty_transactions`, `campaigns`, `campaign_redemptions`            | Identity, Orders, Analytics              | `customer.registered`, `loyalty.accrued`, `campaign.sent` |

### 2.7 Cross-cutting behaviour (all modules)

**Validation.** Every input is validated at the edge against a TypeBox schema; services re-validate
business invariants (price, availability, state). The edge schema is not a trust boundary for money.

**Authorisation.** Each request carries a resolved context: `{ userId?, organizationId, branchIds[],
permissions[], sessionId, tableToken? }`. Modules never read tenant or role from the request body.
Authorisation failures are `FORBIDDEN` or, when the resource belongs to another tenant, `NOT_FOUND`.

**Failure handling (uniform policy).**

| Failure                                   | Behaviour                                                                                        |
| ----------------------------------------- | ------------------------------------------------------------------------------------------------ |
| Validation                                | `422` with field details; nothing written                                                        |
| Permission                                | `403`; audit log entry                                                                           |
| Conflict (state race)                     | `409`; client re-reads; optimistic `version` column on mutable aggregates                        |
| Downstream provider (payment, email, LLM) | `503` if in the request path; otherwise retry in the worker with backoff, then dead-letter       |
| Database unavailable                      | `503` from readiness; in-flight requests fail closed; no partial writes (transactions)           |
| Realtime disconnection                    | Clients reconnect with a cursor; KDS shows last known state with a visible "disconnected" banner |

**Idempotency.** Order creation, payment capture, refunds and webhook handling all accept an
idempotency key and store the result, so a retry returns the original outcome rather than duplicating
a money movement.

---

## 3. Module boundaries and communication contracts

### 3.1 Rules

1. **Synchronous calls** are allowed only in the direction _client → API edge → module → (at most one
   other module's) service interface_. Chains of three or more synchronous hops are a design smell.
2. **Events** are required when the receiver must not block the sender (inventory deduction after an
   order, notifications, analytics refresh, AI recommendations).
3. **Data access** is always through the owning module. Cross-module SQL joins are prohibited outside
   the analytics module, which reads via published views/queries, never by owning tables.
4. **Cycles** are broken with events or by inverting ownership. Two modules that must call each other
   synchronously are one module.
5. **Contracts are versioned** with the API (`/api/v1`) and with event `version` fields; consumers
   ignore unknown fields and reject unknown _major_ versions.

### 3.2 Dependency matrix (key edges)

`S` = synchronous service call · `E` = event consumption · `—` = no dependency.

| Caller ↓ / Callee → | Identity | Access | Org/Branch | Catalogue | Menu/Pricing | Tables | Ordering | Lifecycle | KDS     | Payments | POS | Inventory | Recipes | Procurement | Analytics | AI  | Notify | Integrations |
| ------------------- | -------- | ------ | ---------- | --------- | ------------ | ------ | -------- | --------- | ------- | -------- | --- | --------- | ------- | ----------- | --------- | --- | ------ | ------------ |
| Cart & checkout     | —        | S      | S          | S         | S            | S      | S        | —         | —       | —        | —   | —         | —       | —           | —         | —   | —      | —            |
| Customer ordering   | S        | S      | S          | S         | S            | S      | —        | S         | —       | —        | —   | —         | —       | —           | —         | —   | —      | —            |
| Order lifecycle     | —        | —      | —          | —         | —            | S      | S        | —         | E       | E        | S   | E         | —       | —           | E         | —   | E      | E            |
| KDS                 | —        | —      | S          | —         | —            | S      | —        | S         | —       | —        | —   | —         | —       | —           | —         | —   | —      | —            |
| Payment management  | —        | —      | S          | —         | —            | —      | —        | S         | —       | —        | S   | —         | —       | —           | E         | —   | E      | E            |
| POS                 | S        | S      | S          | S         | S            | S      | S        | S         | —       | S        | —   | —         | —       | —           | —         | —   | —      | —            |
| Inventory           | —        | —      | S          | —         | —            | —      | E        | E         | —       | —        | —   | —         | E       | S           | E         | —   | E      | —            |
| Recipes             | —        | —      | —          | S         | —            | —      | —        | —         | —       | —        | —   | S         | —       | —           | E         | —   | —      | —            |
| Procurement         | —        | —      | S          | —         | —            | —      | —        | —         | —       | —        | —   | S         | —       | —           | E         | —   | E      | —            |
| Analytics           | —        | —      | S          | S         | S            | —      | E        | E         | E       | E        | E   | E         | E       | E           | —         | —   | —      | —            |
| AI intelligence     | S        | S      | S          | S         | S            | S      | S(read)  | S(read)   | S(read) | S(read)  | —   | S(read)   | S(read) | S(read)     | S         | —   | —      | —            |
| Notifications       | S        | —      | S          | —         | —            | —      | —        | —         | —       | —        | —   | —         | —       | —           | —         | —   | —      | —            |

Reads by the AI module are **tool-mediated** and permission-checked (§7); they are not table access.

Modules without their own row depend only on Identity, Access and Org/Branch, plus the edges declared in
their §2 row. Two worth stating explicitly: **Customer & CRM** (29) consumes `order.completed` and
`payment.captured` to maintain profiles and loyalty, calls Notifications for campaign delivery, and
publishes `customer.*` / `loyalty.*` for Analytics; **Reviews & feedback** (16) consumes
`order.completed`, calls Ordering to verify the purchase, and publishes `review.received` for Analytics.

### 3.3 Shared data: how to read without owning

| Need                        | Allowed mechanism                                                                        |
| --------------------------- | ---------------------------------------------------------------------------------------- |
| Order status in the kitchen | `order` service interface + `order.*` events                                             |
| Product name on an order    | Snapshot at order time (`order_items.product_name`) — the catalogue is not queried later |
| Stock effect of a sale      | `order.completed` event consumed by inventory                                            |
| Branch metrics for an owner | Analytics derived tables, refreshed from events                                          |
| Guest menu                  | Menu module's published read model, cached in Redis with explicit invalidation           |

---

## 4. End-to-end data flows

### 4.1 QR scan → completed guest order

1. Guest scans `GET /t/{tableToken}` → QR module verifies the signed token, resolves
   organization/branch/table, checks the table is active.
2. Session module creates or resumes a `dining_session` (idempotent per device + table, expiring).
3. Guest web fetches the published menu (Redis-cached, invalidated on menu/price/availability events).
4. Guest adds items; the cart is stored server-side against the session, with a price snapshot.
5. Checkout recalculates totals **server-side** (price, tax, service charge, discounts, availability).
6. `POST /orders` with an idempotency key → ordering module opens a transaction: order + items +
   modifiers + status history + outbox row.
7. Outbox dispatches `order.placed` → order lifecycle emits `order.confirmed`; KDS generates tickets
   per station; guest tracking subscribes to `session:{id}`.
8. Kitchen transitions tickets per item; order status follows the aggregate rule (all items ready →
   order ready), publishing `order.ready` / `order.completed`.
9. On completion: inventory consumes `order.completed` and writes ledger movements from recipe
   versions; analytics updates summaries; notification offers the feedback link.

```mermaid
sequenceDiagram
    participant G as Guest phone
    participant API as API edge
    participant Ord as Ordering
    participant Out as Outbox/Worker
    participant KDS as Kitchen
    participant Inv as Inventory
    G->>API: POST /api/v1/orders (Idempotency-Key)
    API->>Ord: createOrder(cartId, context)
    Ord->>Ord: validate prices, availability, session
    Ord->>Out: outbox: order.placed (same transaction)
    Ord-->>API: orderId + status received
    API-->>G: 201 Created
    Out->>KDS: order.placed → tickets per station
    Out->>Inv: order.confirmed → reserve/deduct per policy
    KDS-->>API: ticket transitions
    API-->>G: realtime status (preparing/ready/served)
```

### 4.2 Order → kitchen preparation

Order lifecycle emits `order.confirmed`; KDS expands items by `preparation_station`, groups into
tickets per station, and starts a timer against the item's expected preparation time. Station-level
transitions roll up to order-level state. Delays publish `ticket.delayed`, which notifies the floor and
marks the order degraded for ETA purposes. Cancellation before preparation cancels tickets; after
preparation it requires manager permission and is recorded as waste in inventory.

### 4.3 Order completion → inventory deduction

`order.completed` → inventory resolves the recipe **version in force at that moment** for each product,
multiplies by quantity, and writes one `inventory_movements` row per ingredient with
`movement_type='sale_consumption'`, `reference_type='order'`. Deduction is idempotent per
`(order_id, ingredient_id)`; a replay of the event writes nothing twice. Negative balances are
prevented by policy: either block the sale (configured) or record `shortfall` and alert.

### 4.4 Sale → financial analytics

Every money-bearing row keeps its own facts: `order_items` (gross, discount, tax), `payments`
(captured, refunded), `inventory_movements` (cost), `expense_records`. A nightly job computes
`daily_summaries` per organization/branch/day; report queries read summaries, not transactions.
`reporting_snapshots` freeze a period for comparison. AI reads the same derived tables, so its numbers
and the dashboards cannot disagree.

### 4.5 Stockout → purchasing

A threshold breach (`stock.low`) creates a reorder suggestion from consumption history and supplier
lead time. A manager approves a purchase order (`purchase_order.approved` → sent to the supplier
according to the configured channel). Goods receipt writes `inventory_movements` and updates the
supplier price history used for costing.

### 4.6 Review → feedback analytics

A completed order unlocks a review token. `POST /reviews` verifies eligibility (order completed,
window not expired, one review per order), stores rating/dimensions/text, publishes `review.submitted`.
Analytics aggregates by category and branch; recurring complaint categories raise an operational alert.
Restaurant responses are separate rows and cannot alter the original text.

### 4.7 Multi-branch reporting

Branch-scoped roles see one branch; organization roles request `branchIds[]`. Analytics resolves the
authorised branch set from the session context, never from the query string. Cross-branch comparisons
use a shared date range and identical metric definitions.

### 4.8 AI question → verified answer

1. Owner asks a question in the assistant.
2. AI module classifies intent, extracts entities/time range, and builds a **candidate tool plan**.
3. Authorisation check: the owner's permissions and branch scope filter the tool plan.
4. Tools run deterministic parameterised SQL against published read models; results return as typed
   data, never free text.
5. The model composes an explanation from the returned figures only, carrying `dataSource`,
   `timeRange`, `branchScope`, `generatedAt` and known limitations.
6. The answer is stored with its tool executions (`ai_tool_executions`) so it can be reproduced.
7. If the answer suggests an action, it becomes an `ai_approvals` proposal — never an execution.

### 4.9 AI recommendation → human-approved action

Proposal captures: actor (AI, with model/prompt version), target entity, proposed change, reason,
expected effect, approval requirement. A human with the right permission approves or rejects. Execution
happens through the owning module's service with the **human's** identity as actor; the AI identity
appears only as the proposer. Everything lands in `ai_action_logs` + `audit_logs`.

### 4.10 Payment failure and recovery

Payment intent is created with an idempotency key; the provider may confirm synchronously or by
webhook. Failures are recorded as `payment_transactions` with a reason code; the order remains
`placed` but unpayable-by-that-method and the guest is offered alternate methods. Duplicate webhooks are
deduplicated by provider event id. Reconciliation compares provider settlements against
`payment_transactions` and flags mismatches for review rather than silently correcting them.

---

## 5. API architecture

Conventions are specified in [`docs/engineering/API_CONVENTIONS.md`](engineering/API_CONVENTIONS.md);
this section fixes the architectural shape.

| Concern      | Decision                                                                                                                                                |
| ------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Versioning   | Path version `/api/v1`; additive changes stay in v1; breaking changes require v2 + deprecation window                                                   |
| Authn        | `Authorization: Bearer` (staff JWT, 15 min) + rotating refresh token (httpOnly cookie); guest access via signed table token scoped to one table/session |
| Authz        | Permission checks per route + tenant/branch scope resolution + RLS at the database                                                                      |
| Validation   | TypeBox schemas on the route; unknown fields rejected; money as decimal strings or integer minor units                                                  |
| Errors       | Single `ErrorEnvelope`; stable codes; `requestId` on every response                                                                                     |
| Pagination   | Cursor-based, `limit` 1–100                                                                                                                             |
| Idempotency  | `Idempotency-Key` required on order creation, payment capture, refunds; stored 24 h minimum                                                             |
| Rate limits  | Per IP on public guest endpoints, per session on staff endpoints, per tenant on AI tools                                                                |
| Webhooks in  | Signature verification, replay protection, idempotent by provider event id                                                                              |
| Webhooks out | Signed payloads, retries with backoff, dead-letter after N failures, delivery log                                                                       |
| Realtime     | WebSocket, JWT-authenticated at connect, channel subscription authorised per branch                                                                     |
| Docs         | OpenAPI generated from route schemas; committed artefact; diff reviewed                                                                                 |

### 5.1 Representative contracts

| Domain          | Endpoint                                     | Method            | Notes                                                    |
| --------------- | -------------------------------------------- | ----------------- | -------------------------------------------------------- |
| Guest entry     | `/api/v1/guest/session`                      | POST              | `{tableToken}` → scoped session, restaurant/branch/table |
| Guest menu      | `/api/v1/guest/menu?branchId=`               | GET               | Public, cached, ETag; never exposes cost or margin       |
| Cart            | `/api/v1/guest/cart/items`                   | POST/PATCH/DELETE | Server recalculates totals                               |
| Order           | `/api/v1/guest/orders`                       | POST              | Idempotency key; returns order + status                  |
| Order tracking  | `/api/v1/guest/orders/{id}`                  | GET               | Scoped to the session token                              |
| Feedback        | `/api/v1/guest/reviews`                      | POST              | Verified purchase only                                   |
| Menu admin      | `/api/v1/menu/products`                      | GET/POST/PATCH    | Branch-scoped permissions                                |
| Availability    | `/api/v1/menu/availability`                  | PATCH             | "86" an item for the shift                               |
| Orders ops      | `/api/v1/orders/{id}/status`                 | PATCH             | Legal transitions only                                   |
| Kitchen         | `/api/v1/kitchen/tickets/{id}`               | PATCH             | Item-level transitions                                   |
| Payments        | `/api/v1/payments/intents`                   | POST              | Idempotent; provider abstraction                         |
| Refunds         | `/api/v1/payments/{id}/refunds`              | POST              | Permission-gated, reason required                        |
| Inventory       | `/api/v1/inventory/movements`                | GET               | Ledger view; append-only writes via services             |
| Purchase orders | `/api/v1/procurement/orders/{id}/approve`    | POST              | Approval workflow                                        |
| Reporting       | `/api/v1/reports/sales?from=&to=&branchIds=` | GET               | Reads derived tables                                     |
| AI              | `/api/v1/ai/conversations/{id}/messages`     | POST              | Streamed response, tool trace attached                   |
| AI approvals    | `/api/v1/ai/approvals/{id}`                  | POST              | `{decision:'approve'\|'reject', note}`                   |
| Admin           | `/api/v1/admin/organizations`                | GET               | Platform role; no financial detail without consent       |

---

## 6. Multi-tenancy and security

### 6.1 Tenant identification

1. Staff session → `organizationId` from the access-token claim, re-validated against `memberships`
   on every request (a revoked membership takes effect on the next call, not when the token expires).
2. Guest table token → `organizationId`, `branchId`, `tableId`, `sessionId` embedded and signed;
   short TTL; not accepted for any staff route.
3. Platform admins → explicit organization selection recorded in the audit log; no implicit access to
   financial or customer data.

The tenant is **never** taken from a path parameter or body. `branchId` from the client is checked
against the caller's authorised branch set.

The tenancy hierarchy is **organization → restaurant (brand) → branch** (ADR-0008). `organization_id`
is the isolation boundary; a restaurant groups the sites of one brand; a branch is the physical
location. Every tenant table carries `organization_id`, so isolation never depends on walking the
hierarchy.

### 6.2 Isolation layers

| Layer       | Control                                                                                                                                                                            |
| ----------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Application | Every repository method requires a tenant-scoped context; queries are built with the scope baked in                                                                                |
| Database    | `organization_id` on every tenant table; composite FKs `(organization_id, id)` where feasible; RLS policies using `app.current_organization_id()`; the app role is not table owner |
| Transport   | Guest tokens cannot address staff endpoints; branch mismatch → `404`                                                                                                               |
| Testing     | A suite that attempts cross-tenant reads/writes on every new table and must fail                                                                                                   |

### 6.3 RBAC

Permissions are `resource:action` (`order:create`, `payment:refund`, `inventory:adjust`). Roles are
named bundles; assignments are scoped to organization (optionally narrowed to one branch). Resolution
produces an effective permission set on every request — M1 keeps no cross-request permission cache, so
revoking a role is effective immediately. Deny by default. Permission changes are audited, and
password changes/resets revoke the user's other sessions.

### 6.4 Sensitive data

| Data              | Handling                                                                                                                  |
| ----------------- | ------------------------------------------------------------------------------------------------------------------------- |
| Credentials       | scrypt (N=16384, r=8, p=1, 64-byte key) with a per-password salt; never logged; reset tokens single-use and stored hashed |
| Payment data      | Provider tokens only; no PAN/CVV ever stored or logged                                                                    |
| Customer PII      | Minimal collection, consent recorded, retention-limited, excluded from logs                                               |
| Financial history | Immutable rows; corrections are new records                                                                               |
| Secrets           | Environment/secret manager; never in images or the repository                                                             |

### 6.5 Audit

`audit_logs` records actor (human or AI), action, target type/id, before/after for mutable business
objects, request id, IP, and timestamp. Written in the same transaction as the change for critical
operations. Append-only: no update/delete role grants.

---

## 7. AI architecture

### 7.1 Principles (confirmed)

1. **No direct writes.** The AI layer has read-only credentials for analytics and calls business
   services for any change — and only after human approval.
2. **Grounded answers.** Numeric claims come from tool results. The model explains; it does not compute
   financial truth.
3. **Tenant and permission parity.** A tool never returns data the asking user could not see in the UI.
4. **Reproducibility.** Every answer stores its tool calls, parameters, result hashes and model version.
5. **Provider independence.** A gateway abstracts the LLM provider; prompts, tools and evals are ours.

### 7.2 Components

```
Owner UI ──► AI orchestration ──► Planner (intent + entity/time extraction)
                    │                      │
                    │                      ▼
                    │             Tool registry (typed, permission-scoped)
                    │                      │
                    │        ┌─────────────┼──────────────┐
                    │        ▼             ▼              ▼
                    │   Analytics queries  Order/Payment   Inventory/Catalogue
                    │   (read models)      read services   read services
                    │                      │
                    ▼                      ▼
            Conversation store        Deterministic results
            (messages, tool traces)         │
                    │                       ▼
                    └────────────► Composer (explanation + citations + limits)
                                            │
                                  Proposal? ──► ai_approvals ──► human decision ──► owning module service
```

### 7.3 Tool contract

Each tool declares: name, description, JSON-Schema input, required permissions, tenant scope
requirements, timeout, cost class, and whether it is read-only. The registry rejects a tool call whose
inputs or scope exceed the caller's permissions. Tools are the only path to data; there is no
free-form SQL from the model, and no raw table access.

| Tool class       | Examples                                                                      | Write?        |
| ---------------- | ----------------------------------------------------------------------------- | ------------- |
| Metrics          | `sales_summary`, `product_profitability`, `branch_comparison`, `peak_hours`   | No            |
| Operations       | `orders_in_state`, `kitchen_delays`, `stock_levels`, `reorder_candidates`     | No            |
| Customer insight | `repeat_rate`, `feedback_themes`, `churn_risk`                                | No            |
| Proposals        | `propose_purchase_order`, `propose_menu_availability`, `propose_price_change` | Proposal only |

### 7.4 Guardrails

- **Prompt injection:** retrieved content (reviews, notes) is treated as untrusted data with explicit
  delimiting; instructions found inside data never become tool authorisations.
- **Budget:** per-tenant monthly token budget and per-request ceilings; exceeding it degrades to
  non-AI reporting with a clear message.
- **Rate/cost telemetry:** `ai_usage_records` per request, aggregated per tenant and model.
- **Evaluation:** a fixed question set per milestone with expected figures, run in CI on prompt or model
  changes; regressions block release.
- **Failure:** timeout or provider error returns a deterministic fallback (charts + "assistant
  unavailable"), never a fabricated answer.

---

## 8. Realtime and event infrastructure

### 8.1 Event envelope

```json
{
  "eventId": "uuid",
  "name": "order.confirmed",
  "version": 1,
  "occurredAt": "2026-12-01T09:30:00.000Z",
  "organizationId": "uuid",
  "branchId": "uuid",
  "aggregateType": "order",
  "aggregateId": "uuid",
  "actor": { "type": "user|system|ai", "id": "uuid" },
  "correlationId": "uuid",
  "payload": {}
}
```

Naming: `domain.past_tense_verb` (`order.placed`, `payment.captured`, `stock.depleted`). Version bumps
only for breaking payload changes; consumers ignore unknown fields.

### 8.2 Delivery

| Concern      | Decision                                                                                                                 |
| ------------ | ------------------------------------------------------------------------------------------------------------------------ |
| Publication  | Transactional outbox: the event row is written in the same transaction as the state change                               |
| Transport    | Worker polls/streams the outbox, dispatches to in-process handlers and external webhooks                                 |
| Guarantee    | At-least-once; consumers must be idempotent keyed by `eventId` (a `processed_events` table per consumer)                 |
| Ordering     | Per aggregate: events for one `aggregateId` are processed in insertion order; cross-aggregate ordering is not guaranteed |
| Retry        | Exponential backoff with jitter, max 10 attempts, then dead-letter with the payload retained                             |
| Dead letters | Visible to operators; replayable after a fix; never silently dropped                                                     |
| Retention    | Outbox pruned after successful delivery + 30 days (audit-relevant events retained in `audit_logs`)                       |

### 8.3 Realtime channels

```
branch:{branchId}:orders     order created / status changed
branch:{branchId}:kitchen    ticket lifecycle (station-scoped filtering on the server)
session:{diningSessionId}    guest tracking
org:{organizationId}:alerts  operational alerts, approvals
```

Connections authenticate at upgrade; subscription authorises the channel against the session's branch
scope. Server sends a `snapshot` then deltas with monotonically increasing sequence numbers; on
reconnect the client sends its last sequence and receives either the delta or a fresh snapshot. Heartbeat
every 30 s; disconnected clients surface a visible state, never a silent stale screen.

---

## 9. Offline and reliability

| Operation         | Offline behaviour                                                                                    | Rationale                                      |
| ----------------- | ---------------------------------------------------------------------------------------------------- | ---------------------------------------------- |
| View menu (guest) | Cached last menu renders; ordering disabled                                                          | Stale price is worse than no order             |
| Place guest order | Blocked with clear messaging                                                                         | Money and kitchen load must be authoritative   |
| KDS view          | Last known tickets remain visible with a "disconnected" banner                                       | Kitchens must keep cooking                     |
| KDS transitions   | Queued locally, replayed with original timestamps and idempotency keys                               | Physical work already happened                 |
| POS sale          | Queued if the local terminal retains state; payment capture blocked unless the provider is reachable | Never record a payment that was not authorised |
| Payment capture   | Always online                                                                                        | Irreversible money movement                    |
| Inventory writes  | Derived from order events, so they replay with the order                                             | Keeps ledger consistent                        |

Additional guarantees: duplicate order submission is prevented by idempotency keys; provider webhooks
are deduplicated; background jobs are idempotent and retryable; database outages fail closed with
`503` from readiness; every write path is transactional.

---

## 10. Infrastructure and deployment

| Concern      | Decision                                                                                                                                |
| ------------ | --------------------------------------------------------------------------------------------------------------------------------------- |
| Environments | local, CI, staging, production — same images, config only differs                                                                       |
| Containers   | Multi-stage build per app; non-root; read-only filesystem where possible                                                                |
| Migrations   | Run as a release step with a backup checkpoint; never automatically on API boot                                                         |
| CI/CD        | Lint → types → tests → build → OpenAPI drift → migration replay (real Postgres) → deploy staging → smoke → manual approval → production |
| Rollback     | Previous image + forward-only migrations; destructive migrations require a written plan                                                 |
| Backups      | PostgreSQL PITR + nightly logical dump; object storage versioning; restore drill each milestone                                         |
| Monitoring   | Health/readiness, request latency and error rate, DB pool saturation, outbox lag, payment failure rate, AI cost per tenant              |
| Logging      | Structured JSON, request-correlated, redacted; centralised with 30-day hot retention                                                    |
| Tracing      | Correlation ids end-to-end; distributed tracing when a second service exists                                                            |
| Secrets      | Platform secret store; rotation supported; never in images, logs or the repository                                                      |
| Scaling      | Vertical first; read replicas for reporting; partition high-volume tables; extract the worker or realtime tier if metrics justify it    |

---

## 11. Architectural evolution

| Stage          | Trigger                                    | Change                                                                                      |
| -------------- | ------------------------------------------ | ------------------------------------------------------------------------------------------- |
| Now            | —                                          | One modular monolith + worker + PostgreSQL + Redis                                          |
| Growth         | Reporting load affects checkout latency    | Read replica for analytics; move summary jobs to the worker                                 |
| Volume         | `orders`/`inventory_movements` > ~50M rows | Range partition by month; archival to cold storage                                          |
| Realtime scale | > ~5k concurrent kitchen/POS sockets       | Dedicated realtime tier with Redis pub/sub fan-out                                          |
| Team scale     | Independent deploy cadence per domain      | Extract Inventory and Payments first (cleanest event boundaries), never the catalogue first |
| Enterprise     | Royalty/franchise accounting demanded      | New module, not a fork of existing tables                                                   |

Extraction candidates ranked by boundary cleanliness: **Inventory**, **Payments**, **AI tool
execution**, **Notifications**. The catalogue, ordering and tables stay together — their invariants
are too entangled to split without cost.

---

## 12. Risks

| Risk                                  | Impact                         | Mitigation                                                              |
| ------------------------------------- | ------------------------------ | ----------------------------------------------------------------------- |
| Cross-tenant leakage                  | Severe (trust, legal)          | RLS + scoped repositories + negative tests per table                    |
| Duplicate orders on retry             | Money, kitchen chaos           | Idempotency keys, unique constraints, integration tests                 |
| Payment state divergence              | Financial loss                 | Provider webhooks as truth, ledger separation, reconciliation job       |
| Incorrect inventory deduction         | Cost and stock drift           | Versioned recipes, idempotent movement keys, reconciliation reports     |
| Module boundary erosion               | Becomes a monolith ball of mud | Owned data rule, dependency matrix, review checklist                    |
| AI hallucination in financial answers | Decision risk                  | Tool-only data, deterministic figures, "estimated" labelling, evals     |
| Offline/POS data loss                 | Lost sales                     | Queued transitions with idempotent replay; no offline payment capture   |
| Migration incidents                   | Outage, data loss              | Backwards-compatible steps, replayable migrations, restore drills       |
| Schema drift from the specification   | Rework                         | Schema changes require an update to `DATABASE_SCHEMA.md` in the same PR |
| Cost blowout on AI                    | Margin                         | Per-tenant budgets, caching of identical questions, model routing       |

---

## 13. Open decisions and conflicts

| #   | Item                                                          | Status                                                        | Owner     |
| --- | ------------------------------------------------------------- | ------------------------------------------------------------- | --------- |
| O-1 | Read replica timing and reporting SLA                         | Open — decide with M5 load data                               | Architect |
| O-2 | Guest session identity: device cookie vs anonymous token only | Recommended: signed anonymous token, cookie optional          | Product   |
| O-3 | Reservation/booking module (absent from the PRD)              | Out of scope until requested                                  | Product   |
| O-4 | Delivery integration vs in-house dispatch                     | Out of scope (PRD excludes building a fleet)                  | Product   |
| O-5 | Native mobile apps                                            | Out of scope; PWA first                                       | Product   |
| O-6 | Signature of BOM cost snapshots per order item                | Recommended: cost per ingredient movement, aggregated nightly | Finance   |

**Recorded conflicts resolved here**

1. The PRD lists both "Restaurant OS" and "ServeMind" as names. Resolution: ServeMind is the product
   name; "Restaurant OS" is used as the category descriptor.
2. The PRD mentions group ordering as a future extension while dining sessions are modelled per device.
   Resolution: sessions are shared per table; group ordering remains out of scope for M2.
3. The architecture brief suggests Redis for "job coordination"; this document narrows Redis to cache,
   rate limits and short-lived locks, with the outbox table as the job source of truth, so a Redis loss
   cannot lose work.

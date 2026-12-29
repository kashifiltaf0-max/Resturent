# DATABASE_SCHEMA.md

> **Location note (2026-12-29):** this is one of the Task-2 audit documents. They were moved from `docs/` to `docs/audit/` when the sibling implementation branch was merged and its own specs took the plain names (`docs/SYSTEM_ARCHITECTURE.md`, `docs/DATABASE_SCHEMA.md` are the v1.0/v1.5 specifications; the audit's files are these). Sibling links inside this set (`SYSTEM_ARCHITECTURE.md`, `DATABASE_SCHEMA.md`) refer to the files in this folder.

**Date:** 2026-12-29 · **Scope:** the final table list for ServeMind, reconciled against the target
schema in `docs/DATABASE_SCHEMA.md` (the v1.5 specification, 114 tables) and against the
**54 tables actually created by the 9 migrations** on `arena/8c28ad4c-resturent`, plus the brief's
non-negotiable storage rules (money = BIGINT minor units, timestamptz, `organization_id`/`branch_id`,
RLS on every tenant table, append-only history).

> **About "Spec 5.2".** The prompt says "reconciled against Spec 5.2". No document reachable from
> here has a §5.2 table list: the target schema document's sections are lettered **A–L** (§B is its
> entity inventory, 114 tables). Recorded as **D-006** in `DECISIONS.md`. The reconciliation below is
> against that §B inventory. If the real Spec 5.2 exists it is a re-keying exercise, not new facts.

**How to read the verdict column:** `Built` — exists in a migration today · `Build next` — in the
target and scheduled (roadmap milestone named) · `Add (new)` — **proposed here, not in the v1.5
target** · `Merge` — two target tables collapsed into one · `Rename` — built under a different name ·
`Drop` — target table superseded.

---

## 1. The 54 tables that exist today (verified from migrations)

Schema `app` (all in schema `app`; `public` is empty). Created in this order:

| Migration                           | Tables created (verified with a script over the SQL)                                                                                                                                                                                                                                                                                            |
| ----------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `0000_foundation` (0)               | schema `app`, roles (`app_api`, owner), `current_organization_id()`, grants                                                                                                                                                                                                                                                                     |
| `0001_platform_foundation` (16)     | `audit_logs`, `branches`, `invitations`, `memberships`, `organization_settings`, `organizations`, `outbox_events`, `password_reset_tokens`, `permissions`, `restaurants`, `role_permissions`, `roles`, `sessions`, `user_profiles`, `user_role_assignments`, `users`                                                                            |
| `0002_auth_lookup_functions` (0)    | functions only: `auth_memberships_for_user`, `invitation_by_token`                                                                                                                                                                                                                                                                              |
| `0003_catalog_menus_and_floor` (19) | `assets`, `branch_operating_hours`, `branch_product_overrides`, `branch_settings`, `categories`, `dining_tables`, `menu_categories`, `menu_items`, `menu_versions`, `menus`, `modifier_groups`, `modifiers`, `product_modifier_groups`, `product_price_history`, `product_variants`, `products`, `seating_areas`, `table_qr_codes`, `tax_rates` |
| `0004_public_menu_lookups` (0)      | functions only: `table_qr_by_token`, `published_menu_for_branch`, `guest_table_context`                                                                                                                                                                                                                                                         |
| `0005_restaurant_profile` (0)       | restaurant profile columns / settings (no new table)                                                                                                                                                                                                                                                                                            |
| `0006_ordering_and_sessions` (6)    | `dining_sessions`, `order_item_modifiers`, `order_items`, `order_status_history`, `orders`, `reviews`                                                                                                                                                                                                                                           |
| `0007_operations` (5)               | `kitchen_stations`, `kitchen_ticket_items`, `kitchen_tickets`, `order_edits`, `order_refunds`                                                                                                                                                                                                                                                   |
| `0008_payments` (8)                 | `bill_items`, `bills`, `payment_methods`, `payment_transactions`, `payment_webhook_events`, `payments`, `pos_shifts`, `receipts`                                                                                                                                                                                                                |

**Total: 16 + 19 + 6 + 5 + 8 = 54 tables.** (There are no `bill_payments`, `shift_events`,
`shift_reconciliations` or `cash_movements` tables — an earlier draft of this document guessed them
from the module's endpoint names; they do not exist. Cash movements and shift reconciliation live as
columns/rows on `pos_shifts` and `payments` — check `0008_payments.sql` before relying on any
"ledger" claim.)

**Authoritative 54-name list** (counted with `grep -hoE 'CREATE TABLE …' packages/database/migrations/*.sql | sort -u`):

```
assets, audit_logs, bill_items, bills, branch_operating_hours, branch_product_overrides,
branch_settings, branches, categories, dining_sessions, dining_tables, invitations,
kitchen_stations, kitchen_ticket_items, kitchen_tickets, memberships,
menu_categories, menu_items, menu_versions, menus, modifier_groups, modifiers,
order_edits, order_item_modifiers, order_items, order_refunds, order_status_history,
orders, organization_settings, organizations, outbox_events, password_reset_tokens,
payment_methods, payment_transactions, payment_webhook_events, payments, permissions,
pos_shifts, product_modifier_groups, product_price_history, product_variants, products,
receipts, restaurants, reviews, role_permissions, roles, seating_areas, sessions,
table_qr_codes, tax_rates, user_profiles, user_role_assignments, users
```

**Properties of the existing schema (verified):**

| Property                                                    | Value                                                                                                                                                                                                                                                                        |
| ----------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Tables                                                      | 54                                                                                                                                                                                                                                                                           |
| RLS `ENABLE` / `FORCE`                                      | 48 / 48 (the 6 global tables without RLS: `users`, `user_profiles`, `sessions`, `password_reset_tokens`, `permissions`, `role_permissions`)                                                                                                                                  |
| RLS policies                                                | 48                                                                                                                                                                                                                                                                           |
| `SECURITY DEFINER` functions with pinned `search_path`      | 9                                                                                                                                                                                                                                                                            |
| Append-only tables — `REVOKE UPDATE, DELETE` from `app_api` | 11: `audit_logs`, `outbox_events`, `menu_versions`, `product_price_history`, `order_status_history`, `order_item_modifiers`, `kitchen_ticket_items`, `order_edits`, `payment_transactions`, `bill_items`, `receipts`; plus `payment_webhook_events` with DELETE revoked only |
| Runtime role                                                | `app_api` — non-owner; every tenant request runs `set local role app_api` inside a transaction (`withTenant`), otherwise the table owner would bypass RLS                                                                                                                    |
| Money columns                                               | `numeric(14,4)` in **16 tables / 34 money columns** (plus `tax_rate numeric(9,6)` in `orders` and `order_items` — a rate, not money), read as decimal strings and scaled to BigInt in `platform/money.ts`. **Conflict with brief, D-008**                                    |
| Quantities / rates                                          | `numeric(14,6)` / `numeric(9,6)`                                                                                                                                                                                                                                             |
| Timestamps                                                  | `timestamptz` everywhere; `set_updated_at()` trigger on mutable tables                                                                                                                                                                                                       |
| `organization_id` coverage                                  | every tenant table (checked by the database tests); `branch_id` on branch-scoped tables; composite uniqueness where relevant                                                                                                                                                 |

---

## 2. Reconciliation — target v1.5 (114) vs built (54)

Computed programmatically from `docs/DATABASE_SCHEMA.md` §B and the migration SQL:

- **47** target tables exist under the same name
- **4** target tables exist under a different name (`tables`←`dining_tables`,
  `menu_products`←`menu_items`, `refunds`←`order_refunds`,
  `branch_product_settings`←`branch_product_overrides`)
- **7** built tables are **not** in the target inventory (see §4 — all kept, four of them should be
  adopted into the target list)
- **67** target tables are **not built** — the missing domains

```
114 target = 47 same-name + 4 renamed + 67 not built − 4 proposed retirements (see §4) + 9 proposed additions (§3)
```

### 2.1 Missing target tables by domain (67) and the milestone that owns them

| Domain               | Count | Tables                                                                                                                                                                                                                                                               | Roadmap         |
| -------------------- | ----- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------- |
| Platform billing     | 3     | `subscription_plans`, `subscriptions`, `subscription_invoices`                                                                                                                                                                                                       | M6 (D-013)      |
| Employees            | 3     | `employees`, `employee_assignments`, `shift_schedules`                                                                                                                                                                                                               | M5              |
| Cart (server-side)   | 2     | `carts`, `cart_items`                                                                                                                                                                                                                                                | M2.5 (optional) |
| Menu/catalogue joins | 2     | `product_images`, `branch_product_settings` is built; `product_images` missing (images live in `assets` today)                                                                                                                                                       | M2.5            |
| Pricing & promotions | 5     | `price_lists`, `product_prices`, `promotions`, `promotion_targets`, `coupons`                                                                                                                                                                                        | M4 (promotions) |
| Ordering             | 1     | `order_assignments`                                                                                                                                                                                                                                                  | M5              |
| POS                  | 1     | `cash_drawer_events`                                                                                                                                                                                                                                                 | M3.5            |
| Inventory            | 12    | `units_of_measure`, `measurement_conversions`, `ingredient_categories`, `ingredients`, `inventory_locations`, `inventory_balances`, `inventory_movements`, `inventory_counts`, `inventory_count_items`, `stock_transfers`, `stock_transfer_items`, `wastage_records` | **M4**          |
| Recipes              | 3     | `recipes`, `recipe_versions`, `recipe_ingredients`                                                                                                                                                                                                                   | **M4**          |
| Procurement          | 7     | `suppliers`, `supplier_products`, `purchase_orders`, `purchase_order_items`, `goods_receipts`, `goods_receipt_items`, `supplier_invoices`                                                                                                                            | **M4**          |
| Customers & loyalty  | 6     | `customers`, `customer_consents`, `customer_addresses`, `customer_preferences`, `loyalty_accounts`, `loyalty_transactions`                                                                                                                                           | **M4** (CRM)    |
| Reviews & marketing  | 3     | `review_responses`, `campaigns`, `campaign_redemptions`                                                                                                                                                                                                              | M4              |
| Analytics            | 4     | `daily_summaries`, `reporting_snapshots`, `expense_records`, `financial_adjustments`                                                                                                                                                                                 | **M5**          |
| AI                   | 9     | `ai_conversations`, `ai_messages`, `ai_tool_definitions`, `ai_tool_executions`, `ai_approvals`, `ai_action_logs`, `ai_usage_records`, `ai_recommendations`, `ai_forecasts`                                                                                           | **M6**          |
| Platform infra       | 7     | `notifications`, `notification_preferences`, `processed_events`, `webhook_endpoints`, `webhook_deliveries`, `integration_connections`, `integration_sync_logs`                                                                                                       | M2.5 (worker)   |

`processed_events` is the idempotency ledger for the outbox consumer — add it **with** the worker
(the outbox table alone cannot deduplicate at-least-once delivery).

### 2.2 Built tables not in the target inventory (7) — kept, with a disposition

| Built table              | What it holds                                                                          | Disposition                                                                                                                                         |
| ------------------------ | -------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| `assets`                 | content-addressed uploaded image metadata (sha256, mime, bytes)                        | **Keep + adopt into target** (the v1.5 `product_images` row references an asset). Generic asset store is better than image-only.                    |
| `tax_rates`              | named rates (decimal rate, jurisdiction, inclusive/exclusive flag, effective dates)    | **Keep + adopt into target.** The PRD mentions tax; v1.5 had no tax table — a real gap.                                                             |
| `product_price_history`  | append-only price change log                                                           | **Keep + adopt into target.** It is the audit trail for C3 pricing; v1.5 had no equivalent (it had `product_prices` as current state + no history). |
| `menu_versions`          | append-only published menu snapshots (version number, payload, published_at/by)        | **Keep + adopt.** C5 publish/rollback depends on it.                                                                                                |
| `order_edits`            | append-only record of every staff edit to a placed order (before/after, actor, reason) | **Keep + adopt.** PRD §8.1 order integrity and I3 activity log; v1.5 missed it.                                                                     |
| `branch_operating_hours` | per-branch opening hours rows                                                          | **Keep + adopt** (v1.5's `branch_settings` is sparse key/value; hours are rows).                                                                    |
| `seating_areas`          | named areas/zones inside a branch (patio, bar, hall)                                   | **Keep + adopt** (or fold into `tables.area text` — small; keeping the table is cleaner for QR/floor grouping).                                     |

⇒ Proposed change to the target inventory: **+7 adopted tables** (the above), so the target becomes
**121 tables** before the deductions below (and the brief allows listing what we add — this is that
list).

### 2.3 Fusion / retirement candidates (proposed, needs approval — D-014)

| Target table(s)                                | Proposal                                                                                     | Why                                                                                                                                                                                                                                                                                                                | Reversible?                                               |
| ---------------------------------------------- | -------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------- |
| `carts`, `cart_items`                          | **Do not build** — cart stays client-side                                                    | The guest cart is a device-local list of `{product_id, qty, modifier_ids}`; the server prices it via `POST /public/tables/{token}/quote` (stateless) and only an order is persisted. A server cart adds a write path for data that has no legal meaning until the order is placed, and creates stale-cart problems | Yes — add later if abandoned-cart marketing (H3) needs it |
| `menu_products` vs built `menu_items`          | **Rename built → `menu_products`** to match target nouns                                     | naming only; no data change (rename migration)                                                                                                                                                                                                                                                                     | Yes (rename back)                                         |
| `tables`, `refunds`, `branch_product_settings` | rename built `dining_tables`, `order_refunds`, `branch_product_overrides`                    | naming only                                                                                                                                                                                                                                                                                                        | Yes                                                       |
| `order_assignments`                            | **Defer** — today the waiter/assignee is the `dining_sessions` actor and `orders.created_by` | 1:1 with orders at this stage; add with waiter-app milestone                                                                                                                                                                                                                                                       | Yes                                                       |
| `employee_assignments`                         | **Keep separate** (do not fold into `memberships`/`user_role_assignments.branch_id`)         | employees are not users (§2.2 rationale in target); a person can work shifts at a branch without having a login or a role there                                                                                                                                                                                    | —                                                         |

Net target after proposals: **121 adopted − 2 (carts) = 119 tables**; of those 54 exist today.
The exact net number is a bookkeeping outcome, not a decision to defend — the two decisions that
matter are **adopt the 7** and **skip the cart unless/until it earns its keep**.

---

## 3. Proposed additions beyond the v1.5 target (each with why)

| #   | Table                        | Domain           | Why it is needed                                                                                                                                                                                                                                                                                                                            | Milestone |
| --- | ---------------------------- | ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------- |
| A1  | `idempotency_keys`           | Platform infra   | Orders/webhooks implement idempotency in code today; a durable table (`key`, `scope`, `request_hash`, `response_status`, `response_body`, `expires_at`) makes replay safe across API instances and puts an expiry on stored responses. Without it, two API instances cannot share idempotency state (D-015)                                 | M2.5      |
| A2  | `permission_audit_snapshots` | Access control   | When permissions change, a frozen copy of the effective set for a user/membership lets an investigation answer "what could this person do on 3 March?" without replaying role assignments. Alternative: rely on `audit_logs` before/after JSON — **recommended alternative, do not build this table**; listed here as the option considered | —         |
| A3  | `number_sequences`           | Platform infra   | Human-facing document numbers (receipt no., bill no., PO no., invoice no.) per branch per period, gap-free. Today receipt numbers come from a per-branch counter; a table makes the rule explicit and lets procurement reuse it                                                                                                             | M4        |
| A4  | `guest_feedback_tokens`      | Guest experience | One-time tokens so a guest can review the correct order after leaving the table (today review is session-bound)                                                                                                                                                                                                                             | M3.5      |
| A5  | `password_history`           | Identity         | Block reuse of the last N passwords at reset (NIST SP 800-63B recommends against — **do not build** unless a compliance asks for it)                                                                                                                                                                                                        | —         |
| A6  | `webhook_outbox_deliveries`  | Platform infra   | Alias for `webhook_deliveries`; **not needed — use the target table**                                                                                                                                                                                                                                                                       | —         |
| A7  | `ai_prompt_templates`        | AI               | Versioned prompt templates per capability so an AI answer can be reproduced (`ai_messages` stores rendered prompt hash referencing a template version); target v1.5 stores `ai_conversations/messages/tool_*` but not the template version                                                                                                  | M6        |
| A8  | `ai_feedback`                | AI               | Thumbs-up/down + correction note on an AI answer, to measure G6 reliability                                                                                                                                                                                                                                                                 | M6        |
| A9  | `menu_item_availability`     | Menus            | Per-branch per-day-part availability ("breakfast only", "86'd until 15:00") — the PRD's A2 time-based menus. The target v1.5 has `branch_product_settings` (boolean availability) but no time windows                                                                                                                                       | M4        |

**What I deliberately do not add** (anticipating the question): no table for "settings" beyond
`organization_settings`/`branch_settings`; no table for cart (§2.3); no table for "reports" (derived
in `daily_summaries`/`reporting_snapshots`); no soft-delete columns (use status/flags — no
`deleted_at` convention was found, and soft-delete on tenant tables interacts badly with unique
constraints); no separate event store (`outbox_events` is it).

---

## 4. Redundancy flags in the target inventory (to resolve before building it)

| Flag    | Tables                                                                                                                              | Issue                                                                                                                                                                                                                                                                                   | Suggested resolution                                                                                                                                                                                                                                                                                            |
| ------- | ----------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **R1**  | `modifiers` (target) vs built `modifiers`                                                                                           | target has `modifier_groups` + `modifiers`; built has the same two plus `product_modifier_groups` (which links a group to a product). No name conflict — `modifiers` = the options inside a group in both. Close as "no issue"; open question is only whether v1.5 meant an extra level | Keep names as built                                                                                                                                                                                                                                                                                             |
| **R2**  | `payment_transactions` and `payments`                                                                                               | both exist in target _and_ built — two payment row types: `payments` = the logical tender (method, amount, status), `payment_transactions` = the gateway attempts (request/response refs, idempotency, raw status). Fine if that's the contract; document it in the table header        | Document; consider renaming `payments`→`tenders` if it confuses                                                                                                                                                                                                                                                 |
| **R3**  | `bills` / `bill_items` vs `orders` / `order_items`                                                                                  | a bill can reference many orders (a dining session's orders); `bill_items` duplicates order lines at bill time to freeze them                                                                                                                                                           | Intentional (immutability). Keep; note that `bill_items` is a **snapshot**, not a second source of truth                                                                                                                                                                                                        |
| **R4**  | `refunds` vs `order_refunds`                                                                                                        | built name differs                                                                                                                                                                                                                                                                      | Rename (§2.3)                                                                                                                                                                                                                                                                                                   |
| **R5**  | `daily_summaries` vs `reporting_snapshots`                                                                                          | both aggregate; summaries = one day/branch; snapshots = a frozen report at a point in time (e.g. month-end)                                                                                                                                                                             | Keep both; define which reports read which                                                                                                                                                                                                                                                                      |
| **R6**  | `outbox_events` vs `processed_events` + `notification…`                                                                             | five "event-ish" tables across target infra                                                                                                                                                                                                                                             | Rule: `outbox_events` = what happened (write-only); `processed_events` = consumer dedupe; `notifications` = delivery record. No overlap once the rule is written in each table header                                                                                                                           |
| **R7**  | `loyalty_accounts` vs `loyalty_transactions`                                                                                        | account = balance, transactions = ledger                                                                                                                                                                                                                                                | Keep; ledger is append-only; balance is a cached projection (never the truth)                                                                                                                                                                                                                                   |
| **R8**  | `customer_preferences`                                                                                                              | may overlap `customer_consents` (marketing opt-in)                                                                                                                                                                                                                                      | Rule: consents = legally binding, audited; preferences = UX defaults. Keep separate                                                                                                                                                                                                                             |
| **R9**  | `inventory_balances` vs `inventory_movements`                                                                                       | balance is a projection of movements                                                                                                                                                                                                                                                    | **Keep both, with a rule:** `inventory_movements` is append-only truth; `inventory_balances` is a materialised per-location balance updated in the same transaction and must be rebuildable from movements (a test must do exactly that)                                                                        |
| **R10** | `branch_product_settings` (target) vs `branch_product_overrides` (built)                                                            | same table, different name; the built one is price override                                                                                                                                                                                                                             | Align name + columns — decide whether "settings" = availability + price override (likely)                                                                                                                                                                                                                       |
| **R11** | `product_prices` (target) vs `product_price_history` (built) + `product_variants.price`                                             | three places a price can live                                                                                                                                                                                                                                                           | Rule: `product_variants.price_minor` is the current base; `product_price_history` is every change; drop `product_prices`/`price_lists` unless tiered lists (C3) are required. **Decide in M4**                                                                                                                  |
| **R12** | `supplier_invoices` vs `purchase_orders` + `goods_receipts`                                                                         | invoice is a 3rd procurement document                                                                                                                                                                                                                                                   | Keep — invoice matching is a real accounting need; flag for M4                                                                                                                                                                                                                                                  |
| **R13** | `assets` (built) vs `product_images` (target)                                                                                       | two image stores if both built                                                                                                                                                                                                                                                          | Rule: `assets` = bytes + metadata; `product_images` = which asset is which product's photo, in what order. `product_images.asset_id → assets.id`. Both needed, no redundancy                                                                                                                                    |
| **R14** | `users` vs `employees`                                                                                                              | a person with a login vs a person on the roster                                                                                                                                                                                                                                         | Intentional (target §2.2 rationale: employees may have no login); link via `employees.user_id nullable`                                                                                                                                                                                                         |
| **R15** | `organization_settings` vs `branch_settings` vs `restaurant_settings` (built has all three settings columns plus `restaurants` row) | settings spreading                                                                                                                                                                                                                                                                      | Rule: org-level policy → `organization_settings`; branch policy → `branch_settings`; restaurant brand profile → `restaurants` row. `restaurant_settings` was in the schema file list but no separate table exists in migrations — verify in 0005; if absent, brand-level settings live on `restaurants` columns |

Also flagged — **candidate drift**, now checked: `packages/database/src/schema/identity.ts`
declares `sessions.ipAddress: inet('ip_address')`, and migration `0001_platform_foundation.sql` line 173
does create `"ip_address" "inet"` on `sessions`. **No drift** — withdrawn.

---

## 5. Storage conventions for the final schema (enforced by tests)

1. Every tenant-owned table has `organization_id uuid NOT NULL REFERENCES app.organizations(id)`;
   branch-scoped tables also have `branch_id uuid NOT NULL REFERENCES app.branches(id)`; composite
   FKs `(organization_id, id)` where a child can only point at a parent in the same tenant.
2. Every tenant table has **RLS enabled and forced**; policies read
   `app.current_organization_id()` (set per transaction by `withTenant`) and never accept an
   organization id from a request body.
3. Runtime privileges go to `app_api` only; the owner role is used only for migrations. No
   `GRANT` to `PUBLIC`; `REVOKE ALL` first.
4. Append-only tables: `audit_logs`, `outbox_events`, `menu_versions`, `product_price_history`,
   `order_status_history`, `order_item_modifiers`, `kitchen_ticket_items`, `order_edits`,
   `payment_transactions`, `bill_items`, `receipts`, and (new) `loyalty_transactions`,
   `inventory_movements`, `ai_action_logs`, `ai_tool_executions`, `processed_events`. Correction is a
   new row.
5. **Money** — `*_minor BIGINT NOT NULL` plus `currency CHAR(3) NOT NULL` (ISO 4217), never
   `float`/`double`. Rate/percent columns `numeric(9,6)`; quantities `numeric(14,6)` or integer
   milli-units (decide in M4 for ingredients — **D-016**). Migration of the 12 existing
   `numeric(14,4)` money columns (34 across 16 tables) is a separate, forward-only migration
   (M0.5, **D-008**).
6. Timestamps `timestamptz` default `now()`, UTC; `updated_at` trigger; day boundaries in reports use
   the branch's `timezone` column, never the server's.
7. Every mutation of a business object that a human or AI performed gets an `audit_logs` row in the
   same transaction; the row stores `actor_type` (`user`/`guest`/`system`/`ai`), `actor_id`,
   `action`, `target_type`, `target_id`, `before`, `after`, `request_id`, `ip`, `created_at`.
8. Idempotency for externally-triggered writes: order placement (`idempotency_key` on the request →
   unique per session), payment webhooks (`payment_webhook_events` unique on provider event id),
   refunds, and (new) all outbound webhook deliveries.
9. Migrations are forward-only, numbered `NNNN_name.sql`, each header carries a rollback note; no
   destructive change in the same migration as an additive one (two migrations).
10. `search_path` pinned on every `SECURITY DEFINER` function; new helper functions follow
    `app.*` schema qualification and are listed in the migration test.

---

## 6. ERD — the final schema, by domain

Read this in two passes: §6.1–§6.2 are the tables that **exist today** (extracted from the Drizzle
schema files); §6.3 is the **proposed** domain set (M4–M6). Keys are abbreviated (`PK`, `FK`, `U`
unique) and non-key columns are not shown. Relationships are the real foreign keys — extracted
programmatically from `packages/database/src/schema/*.ts` (`references(() => X.id)`) — except where
marked "soft link". Every tenant table also has `organization_id → organizations.id` (omitted from
the diagram for legibility, present on the table).

### 6.1 Identity, tenancy and access (built — 18 of the 54 tables)

```mermaid
erDiagram
    organizations ||--|| organization_settings : "has 1:1"
    organizations ||--o{ branches : "owns"
    organizations ||--o{ restaurants : "operates brand"
    restaurants ||--o{ branches : "sites of"
    organizations ||--o{ memberships : "has"
    users ||--o{ memberships : "belongs via"
    users ||--o{ user_profiles : "profile"
    users ||--o{ sessions : "signs in"
    memberships ||--o{ user_role_assignments : "holds"
    roles ||--o{ user_role_assignments : "granted as (branch_id nullable)"
    roles ||--o{ role_permissions : "bundles"
    permissions ||--o{ role_permissions : "in"
    branches ||--o{ branch_settings : "1:1"
    branches ||--o{ branch_operating_hours : "hours"
    menus ||--o{ branch_settings : "published menu"
    organizations ||--o{ invitations : "invites"
    roles ||--o{ invitations : "role to grant"
    users ||--o{ invitations : "invited by"
    organizations ||--o{ audit_logs : "audited in"
    organizations ||--o{ outbox_events : "emits"
    users ||--o{ password_reset_tokens : "resets"

    organizations { uuid id PK }
    organization_settings { uuid organization_id PK }
    restaurants { uuid id PK }
    branches { uuid id PK }
    branch_settings { uuid branch_id PK }
    branch_operating_hours { uuid id PK }
    users { uuid id PK }
    user_profiles { uuid user_id PK }
    sessions { uuid id PK }
    password_reset_tokens { uuid id PK }
    memberships { uuid id PK }
    roles { uuid id PK }
    permissions { uuid id PK }
    role_permissions { uuid role_id PK }
    user_role_assignments { uuid id PK }
    invitations { uuid id PK }
    audit_logs { uuid id PK }
    outbox_events { uuid id PK }
```

### 6.2 Catalogue, menus, floor, ordering, kitchen, payments (built — 37 tables)

```mermaid
erDiagram
    organizations ||--o{ categories : "owns"
    categories ||--o{ products : "groups"
    products ||--o{ product_variants : "sold as"
    products ||--o{ product_modifier_groups : "allows"
    modifier_groups ||--o{ product_modifier_groups : "reused by"
    modifier_groups ||--o{ modifiers : "options"
    products ||--o{ product_price_history : "price log"
    assets ||..o{ products : "image_asset_id (soft link, no FK)"
    tax_rates ||--o{ products : "taxed by"

    menus ||--o{ menu_categories : "sections"
    categories ||--o{ menu_categories : "in"
    menu_categories ||--o{ menu_items : "lists"
    products ||--o{ menu_items : "listed as"
    menus ||--o{ menu_versions : "published snapshots"
    branches ||--o{ branch_product_overrides : "price override"

    branches ||--o{ seating_areas : "zones"
    seating_areas ||--o{ dining_tables : "holds"
    dining_tables ||--o{ table_qr_codes : "QR (1 active)"
    dining_tables ||--o{ dining_sessions : "visits"
    dining_sessions ||--o{ orders : "places"
    orders ||--o{ order_items : "lines"
    order_items ||--o{ order_item_modifiers : "chosen"
    orders ||--o{ order_status_history : "status walk"
    orders ||--o{ order_edits : "staff edits"
    orders ||--o{ reviews : "reviewed by"

    branches ||--o{ kitchen_stations : "stations"
    orders ||--o{ kitchen_tickets : "routed to"
    kitchen_stations ||--o{ kitchen_tickets : "works"
    kitchen_tickets ||--o{ kitchen_ticket_items : "items"

    branches ||--o{ payment_methods : "accepted"
    branches ||--o{ pos_shifts : "shifts"
    dining_sessions ||--o{ bills : "settled as"
    bills ||--o{ bill_items : "frozen lines"
    orders ||--o{ bill_items : "line source (snapshot)"
    bills ||--o{ payments : "tender"
    payments ||--o{ payment_transactions : "gateway attempts"
    orders ||--o{ order_refunds : "refunded by"
    bills ||--o{ receipts : "receipt"
    payments ||--o{ receipts : "receipt"
    payment_methods ||--o{ payments : "via"
    organizations ||--o{ payment_webhook_events : "notified by"

    organizations { uuid id PK }
    categories { uuid id PK }
    products { uuid id PK }
    product_variants { uuid id PK }
    modifier_groups { uuid id PK }
    modifiers { uuid id PK }
    product_modifier_groups { uuid product_id PK }
    product_price_history { uuid id PK }
    assets { uuid id PK }
    tax_rates { uuid id PK }
    menus { uuid id PK }
    menu_categories { uuid id PK }
    menu_items { uuid id PK }
    menu_versions { uuid id PK }
    branch_product_overrides { uuid id PK }
    seating_areas { uuid id PK }
    dining_tables { uuid id PK }
    table_qr_codes { uuid id PK }
    dining_sessions { uuid id PK }
    orders { uuid id PK }
    order_items { uuid id PK }
    order_item_modifiers { uuid id PK }
    order_status_history { uuid id PK }
    order_edits { uuid id PK }
    reviews { uuid id PK }
    kitchen_stations { uuid id PK }
    kitchen_tickets { uuid id PK }
    kitchen_ticket_items { uuid id PK }
    payment_methods { uuid id PK }
    pos_shifts { uuid id PK }
    bills { uuid id PK }
    bill_items { uuid id PK }
    payments { uuid id PK }
    payment_transactions { uuid id PK }
    order_refunds { uuid id PK }
    receipts { uuid id PK }
    payment_webhook_events { uuid id PK }
```

_(§6.1 + §6.2 together contain exactly the **54 tables that exist today** — verified programmatically: the set of boxes equals the set of `CREATE TABLE` names in the migrations, no more, no less. `organizations` appears in both panels for readability.)_

### 6.3 Inventory, recipes, procurement, CRM, analytics, AI (proposed — M4–M6)

```mermaid
erDiagram
    organizations ||--o{ units_of_measure : "defines"
    units_of_measure ||--o{ measurement_conversions : "converts"
    ingredient_categories ||--o{ ingredients : "classifies"
    units_of_measure ||--o{ ingredients : "measured in"
    organizations ||--o{ inventory_locations : "rooms/coolers/branches"
    inventory_locations ||--o{ inventory_balances : "holds"
    ingredients ||--o{ inventory_balances : "stock of"
    ingredients ||--o{ inventory_movements : "moved"
    inventory_locations ||--o{ inventory_movements : "at"
    inventory_locations ||--o{ inventory_counts : "counted"
    inventory_counts ||--o{ inventory_count_items : "lines"
    inventory_locations ||--o{ stock_transfers : "from/to"
    stock_transfers ||--o{ stock_transfer_items : "lines"
    ingredients ||--o{ wastage_records : "wasted"

    products ||--o{ recipes : "made by"
    recipes ||--o{ recipe_versions : "versions"
    recipe_versions ||--o{ recipe_ingredients : "components"
    ingredients ||--o{ recipe_ingredients : "used in"

    organizations ||--o{ suppliers : "buys from"
    suppliers ||--o{ supplier_products : "sells"
    ingredients ||--o{ supplier_products : "as"
    suppliers ||--o{ purchase_orders : "receives"
    purchase_orders ||--o{ purchase_order_items : "lines"
    ingredients ||--o{ purchase_order_items : "ordered"
    purchase_orders ||--o{ goods_receipts : "received by"
    goods_receipts ||--o{ goods_receipt_items : "lines"
    suppliers ||--o{ supplier_invoices : "bills"

    organizations ||--o{ customers : "has"
    customers ||--o{ customer_consents : "consents"
    customers ||--o{ customer_addresses : "addresses"
    customers ||--o{ customer_preferences : "prefers"
    customers ||--o{ loyalty_accounts : "member"
    loyalty_accounts ||--o{ loyalty_transactions : "ledger"
    customers ||--o{ orders : "places (later)"

    reviews ||--o{ review_responses : "owner replies"
    organizations ||--o{ campaigns : "runs"
    campaigns ||--o{ campaign_redemptions : "redemptions"
    customers ||--o{ campaign_redemptions : "received"

    organizations ||--o{ daily_summaries : "per day/branch"
    organizations ||--o{ reporting_snapshots : "frozen reports"
    organizations ||--o{ expense_records : "spend"
    organizations ||--o{ financial_adjustments : "corrections"

    organizations ||--o{ ai_conversations : "asks"
    ai_conversations ||--o{ ai_messages : "turns"
    organizations ||--o{ ai_tool_definitions : "registers"
    ai_messages ||--o{ ai_tool_executions : "calls"
    ai_tool_definitions ||--o{ ai_tool_executions : "defines"
    ai_tool_executions ||--o{ ai_approvals : "may need"
    users ||--o{ ai_approvals : "approves"
    organizations ||--o{ ai_action_logs : "acted on"
    organizations ||--o{ ai_usage_records : "metered"
    organizations ||--o{ ai_recommendations : "suggested"
    organizations ||--o{ ai_forecasts : "forecast"

    organizations ||--o{ notifications : "sent to"
    users ||--o{ notification_preferences : "prefers"
    organizations ||--o{ webhook_endpoints : "configured"
    webhook_endpoints ||--o{ webhook_deliveries : "attempts"
    organizations ||--o{ integration_connections : "connects"
    integration_connections ||--o{ integration_sync_logs : "logs"
    organizations ||--o{ processed_events : "dedupe"
    organizations ||--o{ idempotency_keys : "replay-safe"
    organizations ||--o{ number_sequences : "doc numbers"

    organizations { uuid id PK }
    units_of_measure { uuid id PK }
    measurement_conversions { uuid id PK }
    ingredient_categories { uuid id PK }
    ingredients { uuid id PK }
    inventory_locations { uuid id PK }
    inventory_balances { uuid id PK }
    inventory_movements { uuid id PK }
    inventory_counts { uuid id PK }
    inventory_count_items { uuid id PK }
    stock_transfers { uuid id PK }
    stock_transfer_items { uuid id PK }
    wastage_records { uuid id PK }
    recipes { uuid id PK }
    recipe_versions { uuid id PK }
    recipe_ingredients { uuid id PK }
    suppliers { uuid id PK }
    supplier_products { uuid id PK }
    purchase_orders { uuid id PK }
    purchase_order_items { uuid id PK }
    goods_receipts { uuid id PK }
    goods_receipt_items { uuid id PK }
    supplier_invoices { uuid id PK }
    customers { uuid id PK }
    customer_consents { uuid id PK }
    customer_addresses { uuid id PK }
    customer_preferences { uuid id PK }
    loyalty_accounts { uuid id PK }
    loyalty_transactions { uuid id PK }
    review_responses { uuid id PK }
    campaigns { uuid id PK }
    campaign_redemptions { uuid id PK }
    daily_summaries { uuid id PK }
    reporting_snapshots { uuid id PK }
    expense_records { uuid id PK }
    financial_adjustments { uuid id PK }
    ai_conversations { uuid id PK }
    ai_messages { uuid id PK }
    ai_tool_definitions { uuid id PK }
    ai_tool_executions { uuid id PK }
    ai_approvals { uuid id PK }
    ai_action_logs { uuid id PK }
    ai_usage_records { uuid id PK }
    ai_recommendations { uuid id PK }
    ai_forecasts { uuid id PK }
    notifications { uuid id PK }
    notification_preferences { uuid id PK }
    webhook_endpoints { uuid id PK }
    webhook_deliveries { uuid id PK }
    integration_connections { uuid id PK }
    integration_sync_logs { uuid id PK }
    processed_events { uuid id PK }
    idempotency_keys { uuid id PK }
    number_sequences { uuid id PK }
```

---

## 7. What changes in the schema as a result of this audit

| Change                                                                                                                                                  | Type                          | Migration sketch                                                                                                               | Milestone    |
| ------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------- | ------------------------------------------------------------------------------------------------------------------------------ | ------------ |
| Fix `/health/ready` (BUG-01) — **no schema change**, code only — ✅ applied 2026-12-29 (migration 0009 instead goes to `payments.is_simulated`, BUG-06) | code                          | `client.ts` ping uses `db` in the postgres branch                                                                              | M0 (fix)     |
| Money → `BIGINT` minor units + currency on the 16 money-carrying tables (34 columns)                                                                    | data migration (forward-only) | 0009: add `*_minor` columns + backfill ×10⁴ → verify totals → drop old columns in a separate migration 0010; update `money.ts` | M0.5 (D-008) |
| Rename `dining_tables`→`tables`, `menu_items`→`menu_products`, `order_refunds`→`refunds`, `branch_product_overrides`→`branch_product_settings`          | rename                        | 0011 (one `ALTER TABLE … RENAME` each; views/grants follow)                                                                    | M0.5         |
| `idempotency_keys`, `processed_events`, `notifications`, `notification_preferences`, `webhook_endpoints`, `webhook_deliveries` + worker                 | new domain                    | 0012_platform_events.sql                                                                                                       | M2.5         |
| Inventory + recipes + procurement (22 tables)                                                                                                           | new domain                    | 0013_inventory.sql, 0014_recipes.sql, 0015_procurement.sql                                                                     | M4           |
| Customers, loyalty, promotions (15 tables)                                                                                                              | new domain                    | 0016_crm.sql, 0017_promotions.sql                                                                                              | M4           |
| `cash_drawer_events`, `guest_feedback_tokens`, `menu_item_availability`, `number_sequences`                                                             | additive                      | 0018_pos_ledger.sql …                                                                                                          | M3.5 / M4    |
| Analytics (4 tables)                                                                                                                                    | new domain                    | 0019_analytics.sql                                                                                                             | M5           |
| AI (9 + `ai_prompt_templates`, `ai_feedback`)                                                                                                           | new domain                    | 0020_ai.sql                                                                                                                    | M6           |
| Platform billing (3 tables)                                                                                                                             | new domain                    | 0021_billing.sql                                                                                                               | M6 (D-013)   |
| Employees (3 tables) + `shift_schedules`                                                                                                                | new domain                    | 0022_workforce.sql                                                                                                             | M5           |

---

## 8. Open database decisions (see `DECISIONS.md`)

| Ref   | Question                                                          | Working default                                                     |
| ----- | ----------------------------------------------------------------- | ------------------------------------------------------------------- |
| D-008 | BIGINT minor units vs existing `numeric(14,4)`                    | New tables BIGINT; migrate existing in M0.5                         |
| D-014 | Adopt the 7 built-but-untargetted tables; skip `carts`            | Adopt 7; skip carts until H3                                        |
| D-015 | Where idempotency lives                                           | `idempotency_keys` table (A1)                                       |
| D-016 | Ingredient quantities: `numeric` with unit or integer milli-units | `numeric(18,6)` base unit + per-ingredient precision, decided in M4 |
| D-013 | Plan/subscription/entitlement tables                              | Hold until plan limits are approved                                 |
| D-004 | Which Supabase project will host the schema                       | Pending — owner decision                                            |

---

_End of DATABASE_SCHEMA.md. Related: `PROJECT_AUDIT.md` · `SYSTEM_ARCHITECTURE.md` ·
`GAP_ANALYSIS.md` · `SECURITY_PLAN.md` · `FEATURE_STATUS_MATRIX.md` · `DEVELOPMENT_ROADMAP.md` ·
`DECISIONS.md`._

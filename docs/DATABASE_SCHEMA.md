# DATABASE_SCHEMA.md

**Document type:** database specification (PostgreSQL)
**Product:** ServeMind — Restaurant OS
**Version:** 1.5 — M3 implemented (payments, bills, receipts, shifts, ledger) alongside the target model
**Status:** Approved for implementation
**Inputs:** [`PRD.md`](PRD.md), [`SYSTEM_ARCHITECTURE.md`](SYSTEM_ARCHITECTURE.md)

Scope: the complete persistent model — platform, identity, catalogue, ordering, kitchen, payments,
inventory, procurement, customers, analytics and AI. Conventions are enforced by
[`docs/engineering/DATABASE_CONVENTIONS.md`](engineering/DATABASE_CONVENTIONS.md).

---

## A. Design principles

| Principle                | Decision                                                                                                                                                                                                  |
| ------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Schema                   | One database per environment; product tables in schema `app`; migration bookkeeping in `drizzle`                                                                                                          |
| Normalisation            | Third normal form for transactional data. Denormalise **only** as deliberate snapshots (e.g. `order_items.product_name`) or derived reporting tables, each with a stated consistency strategy             |
| Tenant isolation         | `organization_id` `not null` on every tenant-owned table, including tables reachable through a parent. Branch-scoped tables also carry `branch_id`. Enforced twice: repository scope + Row-Level Security |
| Identity of rows         | `uuid` surrogate keys, `gen_random_uuid()`; no sequential ids exposed over HTTP. Natural keys exist where the domain needs them (`sku` per organization, `code` per branch)                               |
| Timestamps               | `timestamptz`, UTC at rest. Business-local time is derived from the branch timezone for reports only                                                                                                      |
| Money                    | `numeric(14,4)`. Never float. Currency code stored on the organization and snapshotted where it can change                                                                                                |
| Percentages              | `numeric(9,6)` (`0.160000` = 16%), applied to a base and rounded once, half-up, at the line/order boundary defined in §E                                                                                  |
| Quantities               | `numeric(14,6)` — grams, millilitres and units share one type; the unit is a FK to `units_of_measure`                                                                                                     |
| Soft delete              | `deleted_at timestamptz` only on mutable catalogue/identity tables. Financial, inventory and audit rows are never deleted                                                                                 |
| Immutability             | Orders snapshots, inventory movements, payment transactions, audit logs and AI executions are append-only                                                                                                 |
| Identifiers in documents | Every FK is explicit with an `on delete` policy: `restrict` for business records, `cascade` only for owned child rows (e.g. `order_items`)                                                                |
| Auditability             | `audit_logs` for who-did-what; `outbox_events` for what the system announced; both append-only                                                                                                            |
| Extensibility            | `jsonb` only for genuinely open shapes (provider payloads, AI tool parameters, modifier selections). No "everything table"                                                                                |
| Naming                   | plural `snake_case` tables, singular columns, `_id` suffix for FKs, `_at` for timestamps, `is_`/`has_` for booleans                                                                                       |

### A.1 Standard columns (omitted from the table listings below)

Unless stated otherwise, every table has:

```sql
id          uuid primary key default gen_random_uuid(),
created_at  timestamptz not null default now(),
updated_at  timestamptz not null default now()   -- maintained by app.set_updated_at()
```

Mutable business aggregates additionally carry `version integer not null default 1` for optimistic
concurrency (orders, bills, purchase orders, inventory counts).

`updated_at` is maintained by the database, not by application code — one trigger per table, created
immediately after the table:

```sql
create trigger orders_set_updated_at
  before update on app.orders
  for each row execute function app.set_updated_at();
```

The same pattern applies to every table that exposes `updated_at`; append-only tables (`inventory_movements`,
`payment_transactions`, `audit_logs`, `order_status_history`, `loyalty_transactions`) omit both the
column and the trigger.

---

## B. Entity inventory

`T` = tenant-owned (has `organization_id`) · `B` = branch-scoped (also has `branch_id`) · `G` = global.

| Domain                  | Entities                                                                                                                                                                                                                                                             | Scope |
| ----------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----- |
| Platform & tenancy      | `organizations`, `organization_settings`, `subscription_plans`, `subscriptions`, `subscription_invoices`                                                                                                                                                             | G / T |
| Identity                | `users`, `user_profiles`, `sessions`, `password_reset_tokens`                                                                                                                                                                                                        | G     |
| Access control          | `memberships`, `roles`, `permissions`, `role_permissions`, `user_role_assignments`, `invitations`                                                                                                                                                                    | T     |
| Restaurants             | `restaurants` (brand operated by an organization; parent of branches)                                                                                                                                                                                                | T     |
| Branches                | `branches`, `branch_settings`                                                                                                                                                                                                                                        | T     |
| Employees               | `employees`, `employee_assignments`, `shift_schedules`                                                                                                                                                                                                               | T/B   |
| Operations              | `tables`, `table_qr_codes`, `dining_sessions`, `kitchen_stations`                                                                                                                                                                                                    | B     |
| Catalogue               | `categories`, `products`, `product_variants`, `product_images`, `modifier_groups`, `modifiers`, `product_modifier_groups`                                                                                                                                            | T     |
| Menus                   | `menus`, `menu_categories`, `menu_products`, `branch_product_settings`                                                                                                                                                                                               | T/B   |
| Pricing                 | `price_lists`, `product_prices`, `promotions`, `promotion_targets`, `coupons`                                                                                                                                                                                        | T/B   |
| Cart                    | `carts`, `cart_items`                                                                                                                                                                                                                                                | B     |
| Ordering                | `orders`, `order_items`, `order_item_modifiers`, `order_status_history`, `order_assignments`                                                                                                                                                                         | B     |
| Kitchen                 | `kitchen_tickets`, `kitchen_ticket_items`                                                                                                                                                                                                                            | B     |
| Payments                | `payment_methods`, `payments`, `payment_transactions`, `refunds`, `payment_webhook_events`, `receipts`                                                                                                                                                               | T/B   |
| POS                     | `pos_shifts`, `bills`, `bill_items`, `cash_drawer_events`                                                                                                                                                                                                            | B     |
| Inventory               | `units_of_measure`, `measurement_conversions`, `ingredient_categories`, `ingredients`, `inventory_locations`, `inventory_balances`, `inventory_movements`, `inventory_counts`, `inventory_count_items`, `stock_transfers`, `stock_transfer_items`, `wastage_records` | T/B   |
| Recipes                 | `recipes`, `recipe_versions`, `recipe_ingredients`                                                                                                                                                                                                                   | T     |
| Procurement             | `suppliers`, `supplier_products`, `purchase_orders`, `purchase_order_items`, `goods_receipts`, `goods_receipt_items`, `supplier_invoices`                                                                                                                            | T/B   |
| Customers               | `customers`, `customer_consents`, `customer_addresses`, `customer_preferences`, `loyalty_accounts`, `loyalty_transactions`                                                                                                                                           | T     |
| Reviews & marketing     | `reviews`, `review_responses`, `campaigns`, `campaign_redemptions`                                                                                                                                                                                                   | T/B   |
| Analytics               | `daily_summaries`, `reporting_snapshots`, `expense_records`, `financial_adjustments`                                                                                                                                                                                 | T/B   |
| AI                      | `ai_conversations`, `ai_messages`, `ai_tool_definitions`, `ai_tool_executions`, `ai_approvals`, `ai_action_logs`, `ai_usage_records`, `ai_recommendations`, `ai_forecasts`                                                                                           | T     |
| Platform infrastructure | `notifications`, `notification_preferences`, `audit_logs`, `outbox_events`, `processed_events`, `webhook_endpoints`, `webhook_deliveries`, `integration_connections`, `integration_sync_logs`                                                                        | G/T   |

**114 tables.** Merges made against the brief's starting inventory:

- `organization_settings` / `branch_settings` kept as separate 1:1 tables (frequent, sparse, policy-shaped).
- `menus` + `menu_categories` + `menu_products` replace a generic "menu_items" join: menu composition
  needs ordering, section-level availability and per-branch overrides.
- `kitchen_tickets` merges the brief's `kitchen_tickets` and `kitchen_ticket_items` (kept, both needed).
- `sales_records` is replaced by derived `daily_summaries` + `reporting_snapshots`; transactional sales
  live in `orders`/`order_items`/`payments` so there is one source of truth.
- `cost_records` is replaced by `inventory_movements.unit_cost` snapshots + `recipe_versions` costing.
- `domain_events` and `outbox_events` collapse into `outbox_events` (one mechanism, not two).
- `ai_recommendations` + `ai_forecasts` kept separate: forecasts are time-series output, recommendations
  are suggestions with lifecycle state.
- `employees` is separated from `users`: not every employee has a login, and employment data must
  outlive account deletion.

---

## C. Table specifications

### C.0 Implementation status

**54 of the 114 tables exist today**, counted from `information_schema` against a freshly migrated
database: 16 from M1 (`0001_platform_foundation`), 19 from M2 (`0003_catalog_menus_and_floor`), 6 from
M2b (`0006_ordering_and_sessions`), 5 from M2c (`0007_operations`) and 8 from M3 (`0008_payments`). This
document remains the target model for the full product; where the two differ, the difference is
deliberate and recorded here so the doc never drifts into fiction.

Row-Level Security is enabled **and forced** on 48 of those 54 tables; the six without it are the global
reference tables (`permissions`) and the lookup-only tables whose rows are not tenant-owned. Tenant
transactions drop to the unprivileged `app_api` role, which is what makes the policies binding — see
§C.0.5.

#### C.0.1 M1 — platform foundation (`0001`, `0002`, `0005`)

| Table                                                                                             | M1  | Notes                                                                                  |
| ------------------------------------------------------------------------------------------------- | --- | -------------------------------------------------------------------------------------- |
| `organizations`                                                                                   | ✅  | `legal_name`, `owner_user_id`, `trial_ends_at` deferred to billing; `created_by` added |
| `organization_settings`                                                                           | ✅  | Contact/branding/regional fields shipped; tax and stock-policy columns deferred to M2+ |
| `restaurants`                                                                                     | ✅  | **Added in M1**: the brand layer between organization and branch                       |
| `branches`                                                                                        | ✅  | Gained `restaurant_id`; `currency` deferred (inherits organization)                    |
| `users`, `user_profiles`, `sessions`, `password_reset_tokens`                                     | ✅  | Identity                                                                               |
| `memberships`, `roles`, `permissions`, `role_permissions`, `user_role_assignments`, `invitations` | ✅  | Access control, global `permissions` catalogue seeded with 21 M1 rows                  |
| `audit_logs`, `outbox_events`                                                                     | ✅  | Audit rows are append-only; `outbox_events` written but not yet consumed               |

`0005_restaurant_profile` adds the profile columns the setup screen edits (`cuisine`, `description`,
`phone`, `email`, `website`, `address`, `logo_asset_id`, `cover_asset_id`, `timezone`, `currency`).

#### C.0.2 M2 — catalogue, menus, floor and assets (`0003`)

| Table                      | Purpose                                                                 | Deferred                                        |
| -------------------------- | ----------------------------------------------------------------------- | ----------------------------------------------- |
| `categories`               | Menu sections, restaurant-scoped                                        | —                                               |
| `products`                 | Menu items with `base_price`, availability, image, prep station         | Costing fields wait for recipes (`C.16`)        |
| `product_variants`         | Size/serve options; the price **replaces** the base price               | —                                               |
| `modifier_groups`          | Choose-N groups with min/max and required flag                          | —                                               |
| `modifiers`                | Options with a signed `price_delta` and availability                    | —                                               |
| `product_modifier_groups`  | Which groups attach to which product, ordered                           | —                                               |
| `tax_rates`                | Named rates per organization, inclusive/exclusive, one default          | Jurisdiction tables wait for compliance         |
| `branch_settings`          | Channels, service charge, taxable flag, default menu, receipt footer    | Fiscal device settings wait for payments        |
| `branch_operating_hours`   | Seven rows per branch, evaluated in the branch timezone                 | Holiday calendar waits for scheduling           |
| `seating_areas`            | Named zones inside a branch                                             | Geometry (x/y) waits for the floor-editor UI    |
| `dining_tables`            | Table identity (`code` unique per branch), seats, live status           | —                                               |
| `table_qr_codes`           | Token **hash** per table, revocable, one active code per table          | —                                               |
| `assets`                   | Content-addressed uploads (sha256, org-scoped, kind-tagged)             | Variants/thumbnails wait for the image pipeline |
| `menus`                    | Named menus per restaurant with `status` and `published_version`        | Scheduling waits for availability calendars     |
| `menu_categories`          | Ordered sections of a menu                                              | —                                               |
| `menu_items`               | Product placed in a menu, with `price_override` and per-menu visibility | —                                               |
| `branch_product_overrides` | The only sanctioned way one branch sells differently                    | Time-boxed availability waits for calendars     |
| `menu_versions`            | Append-only published snapshots (`snapshot`, `version`, `published_at`) | —                                               |
| `product_price_history`    | Append-only price trail, written whenever a price changes               | —                                               |

**Row-level security** is enabled _and forced_ on every tenant-owned table — 10 from M1
(`organizations`, `organization_settings`, `restaurants`, `branches`, `memberships`,
`user_role_assignments`, `invitations`, `roles`, `audit_logs`, `outbox_events`), all 19 from M2, 6 from
M2b, 5 from M2c and all 8 from M3 (48 in total, asserted table-by-table in `apps/api/test/rls.test.ts`). A guest request is no
exception: the table token resolves to exactly one organization, and that organization is bound with
`set_config` before any query runs.
The policy reads `app.current_organization_id()` from the session variable `app.organization_id`, so a
query that forgets a `where organization_id = ...` clause returns zero rows instead of another
tenant's rows. `users`, `user_profiles`, `sessions`, `password_reset_tokens`, `permissions` and
`role_permissions` are intentionally global: they are either platform-wide catalogues or belong to a
person rather than a tenant, and are only ever reached through a membership check.

**Eleven tables are append-only for the application role.** `audit_logs`, `outbox_events`,
`menu_versions`, `product_price_history`, `order_status_history`, `order_item_modifiers`,
`kitchen_ticket_items`, `order_edits`, `payment_transactions`, `bill_items` and `receipts` are granted
`select`/`insert` only: no `update`, no `delete`. `payment_webhook_events` is the one payments table that
keeps `update` — it carries delivery and processing state — and loses `delete`. History that can be rewritten is not history. Because migrations
`GRANT ... ON ALL TABLES` as they add tables, **every new migration must re-apply the revoke** — see
`test/rls.test.ts`, which asserts the grants through `information_schema.role_table_grants` so a
missing revoke fails the build rather than the audit.

**Nine functions** live in schema `app`:

| Function                              | Added | Why it must cross tenants                                     |
| ------------------------------------- | ----- | ------------------------------------------------------------- |
| `app.current_organization_id()`       | 0001  | Reads the bound tenant for every RLS policy                   |
| `app.set_updated_at()`                | 0001  | Trigger helper for `updated_at`                               |
| `app.auth_memberships_for_user(uuid)` | 0002  | Sign-in lists your organizations **before** a tenant is bound |
| `app.invitation_by_token(text)`       | 0002  | An invitation link is opened by someone not signed in yet     |
| `app.table_qr_by_token(text)`         | 0004  | A guest scans a table code with no session, in any tenant     |
| `app.published_menu_for_branch(uuid)` | 0004  | A guest reads the published snapshot with no session          |
| `app.guest_table_context(text,int)`   | 0006  | A scan resolves restaurant, branch, table and open session    |
| `app.ensure_guest_session(text,int)`  | 0006  | Opens or joins the dining session for a scanned table         |
| `app.guest_order_lookup(text)`        | 0006  | A tracking token resolves to its order before a tenant exists |

The four `security definer` lookups pin `search_path`, return only the columns the caller needs, and
never accept an `organization_id` from the caller — the tenant is derived from the token or the
membership row itself.

**Seeded access control.** `seeds/0001_access_control.sql` seeds 21 M1 permissions;
`seeds/0002_catalog_permissions.sql` adds 11 catalogue/menu/floor permissions;
`seeds/0003_order_permissions.sql` adds 4 ordering permissions (`order.read`, `order.update_status`,
`order.cancel`, `review.read`); `seeds/0004_operations_permissions.sql` adds 6 operations permissions;
`seeds/0005_payments_permissions.sql` adds 9 payments permissions for **51 total**. System role grants:
**owner 51, administrator 48, manager 40, staff 21** — asserted in `packages/database/test/seeds.test.ts`,
because a role that quietly gains a permission changes who can edit prices, cancel a ticket or hand money
back. Staff may move an order along its path but **not** cancel it, and may take a payment but **not**
void a bill or refund one: both are money decisions with their own permissions.

#### C.0.3 M3 — guest ordering and dining sessions (`0006`)

| Table                  | Purpose                                                                                         | Deliberate difference from the target model                                            |
| ---------------------- | ----------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------- |
| `dining_sessions`      | One sitting at one table: opened by the first scan, joined by every later scan, idle-expired    | Target model keys sessions to a customer; M3 does not know who the guest is            |
| `orders`               | The ticket: totals, status, channel, session, table, per-branch `order_number`, idempotency key | `tracking_token_hash` added — the guest's handle on the order is a hashed opaque token |
| `order_items`          | Line snapshots (`product_name`, `variant_name`, `unit_price`, tax) captured at order time       | —                                                                                      |
| `order_item_modifiers` | Chosen options with their `price_delta` snapshot                                                | Append-only                                                                            |
| `order_status_history` | Every transition, who made it, from→to, and the reason                                          | Append-only; `actor_type` records `guest`/`staff`/`system`                             |
| `reviews`              | One review per order: overall, food, service, comment, complaint category                       | `is_public` defaults to false — publishing reviews waits for the guest-site milestone  |

**What M3 deliberately did not build.** The target model has `carts` and `cart_items` (§C.10). They are
not implemented: the basket is client state bound to the dining session, re-priced by the server at
quote and at checkout. A cart row that expires is a row that needs a sweeper and can still disagree
with the menu; a quote cannot. If a server-side cart is ever needed (multi-device basket hand-off), it
gets built then, with its own expiry policy.

**Constraints the schema carries instead of the application:**

- `orders (organization_id, idempotency_key)` is unique, so a retried submit cannot create a second
  order. The duplicate is resolved by returning the original row, not by inserting again.
- `orders (branch_id, order_number)` is unique and the number is allocated under
  `select … for update` on the branch row, so two waiters ringing up at once cannot collide.
- `order_status_history` has a foreign key to `orders` with `on delete cascade` but the table itself is
  append-only for `app_api`, so a cancelled order keeps its trail.
- Money is `numeric(14,4)`, rates `numeric(9,6)`, and every total stored on the order is the one the
  server computed — the API has no field for a client-supplied price.

**Duplicate-organization guard.** `organizations.slug` is unique; the API checks before inserting and
answers `409` with the offending address rather than letting the unique index surface as a `500`.

#### C.0.3b M2c and M3 — operations and money (`0007`, `0008`)

M2c added kitchen stations, tickets, ticket items, order edits and refund requests; M3 added the eight
tables that hold money. The M3 tables are worth reading together, because what is _not_ in them is the
design:

| Table                    | Purpose                                                                                      | Deliberate difference from the target model                                                                 |
| ------------------------ | -------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| `bills`                  | What a table or a counter sale owes: totals, `status`, `version`, void trail                 | No `invoice` table — a bill _is_ the invoice; a fiscal-document adapter belongs to a tax regime, not here   |
| `bill_items`             | Frozen lines copied from the order at the moment the bill opened (append-only)               | Order edits after billing add lines; they never rewrite a billed line                                       |
| `payments`               | One attempt to take money: method, amount, tip, status, `provider_reference`, `is_simulated` | Card data stops at `card_brand`/`card_last4`; there is no column for a PAN, CVV or expiry anywhere          |
| `payment_transactions`   | The append-only ledger: `authorise`, `capture`, `refund`, `void`, `chargeback`, `fee`        | Target model had a single `transactions` table; splitting the ledger from the attempt made status cacheable |
| `payment_methods`        | Per-branch enabled methods with a provider hint and a `config` blob                          | Provider credentials live in the environment, never in `config`                                             |
| `payment_webhook_events` | Raw provider callbacks, one row per `(provider, provider_event_id)`                          | Keeps `update` for processing state; loses `delete`                                                         |
| `receipts`               | One per payment, numbered `R-0001` per branch, with a frozen `snapshot` (append-only)        | Not a PDF store: the snapshot is the printable content, so a reprint can never disagree with the original   |
| `pos_shifts`             | Float, cash and refund totals, counted cash, variance, one open shift per branch             | No employee FK (M3-04 attribution is the opening user); no cash-drawer event table                          |

**Constraints the schema carries instead of the application:**

- `pos_shifts (branch_id) where status = 'open'` is unique, so two drawers cannot be open at once no
  matter what the UI does.
- `payments (organization_id, idempotency_key)` and `payments (provider, provider_reference)` are unique,
  so a retried tap or a redelivered callback cannot become a second payment.
- `payment_webhook_events (provider, provider_event_id)` is unique; `payment_transactions.provider_event_id`
  is unique where present, so a replayed capture cannot write a second ledger row.
- `payments.refunded_amount <= payments.amount` and `payments.amount > 0` are check constraints, so a
  refund over the captured amount is refused by the database as well as the service.
- `receipts (payment_id)` is unique: one receipt per payment, and issuing is idempotent because the row
  already exists.
- `bills (dining_session_id) where status <> 'void'` is unique, so a table cannot accidentally hold two
  live bills for the same sitting.
- Bill and receipt numbers are allocated as `max(number) + 1` per branch inside the same transaction that
  inserts the row, with the `(branch_id, number)` unique index as the backstop.

**What M3 deliberately did not build.** `employees`, `employee_assignments` and the schedules that would
attribute a shift to a person are WS-18; the till records the user, which is honest for a single-branch
demo and wrong for a real roster, so it is named rather than faked. `refund_approvals` as a separate
table was not needed: an approved refund is a `payment_transactions` row with an actor, and M2c's
`order_refunds` remains what it always was — a _request_ that moves no money until a payment is refunded.
Provider credentials, webhook signing secrets and the cash-drawer hardware are outside the database by
design (ADR-0010).

### C.0.4 Creation order and deferred foreign keys

Tables below are declared in dependency order so the file can be applied top to bottom, with four
deliberate exceptions where a child references a table defined later in the document. Those constraints
are added immediately after the parent table exists:

```sql
-- after C.9 (kitchen_stations)
alter table app.employee_assignments
  add constraint employee_assignments_station_fk
  foreign key (station_id) references app.kitchen_stations(id) on delete set null;
alter table app.products
  add constraint products_prep_station_fk
  foreign key (preparation_station_id) references app.kitchen_stations(id) on delete set null;

-- after C.14 (bills)
alter table app.payments
  add constraint payments_bill_fk
  foreign key (bill_id) references app.bills(id) on delete set null;
alter table app.receipts
  add constraint receipts_bill_fk
  foreign key (bill_id) references app.bills(id) on delete set null;
```

Everything else is inline.

Type shorthand: `T` = `timestamptz not null default now()`. All `*_id` columns are `uuid`.

### C.1 Platform and tenancy

```sql
create table app.organizations (                     -- the tenant and billing boundary
  id               uuid primary key default gen_random_uuid(),
  name             text not null,
  slug             text not null,                    -- lower-case, unique, used in URLs
  status           text not null default 'active'
                   check (status in ('active','suspended','closed')),
  base_currency    char(3) not null default 'USD',   -- ISO 4217
  default_timezone text not null default 'UTC',      -- IANA name
  created_by       uuid references app.users(id) on delete set null,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  deleted_at       timestamptz
);
create unique index organizations_slug_key on app.organizations (lower(slug)) where deleted_at is null;
```

```sql
create table app.organization_settings (          -- 1:1 with organizations
  id               uuid primary key default gen_random_uuid(),
  organization_id  uuid not null unique references app.organizations(id) on delete cascade,
  brand_name       text,                          -- shown to guests when it differs from the legal name
  support_email    text,
  support_phone    text,
  website_url      text,
  currency         char(3) not null default 'USD',
  timezone         text not null default 'UTC',
  locale           text not null default 'en',
  week_starts_on   smallint not null default 1 check (week_starts_on between 0 and 6),
  require_mfa      boolean not null default false,  -- enforced once MFA ships; stored now so policy is visible
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);
```

Tax, service-charge and stock-policy columns (`default_tax_rate`, `prices_include_tax`,
`stock_consumption_policy`, …) belong to this table but are deferred until the modules that read
them exist — adding a policy column nobody enforces invites divergent behaviour.

```sql
create table app.restaurants (                     -- a brand an organization operates
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references app.organizations(id) on delete cascade,
  name            text not null,
  slug            text not null,                   -- unique per organization
  cuisine         text,
  description     text,
  status          text not null default 'active'
                  check (status in ('active','paused','closed')),
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  deleted_at      timestamptz
);
create unique index restaurants_org_slug_key on app.restaurants (organization_id, lower(slug))
  where deleted_at is null;
create index restaurants_org_idx on app.restaurants (organization_id);
```

Why a restaurant layer at all: one owner commonly runs two brands ("Ember Grill" and "Ember Bakery")
under one company. Without this table, branches of both brands share one menu namespace, one report
and one set of settings, and the only fix later is a data migration that has to guess which branch
belonged to which brand. `branches.restaurant_id` is `not null` for the same reason — a branch with
no brand is meaningless.

```sql
create table app.subscription_plans (
  id            uuid primary key default gen_random_uuid(),
  code          text not null unique,              -- 'starter','growth','multi'
  name          text not null,
  price_monthly numeric(14,4) not null default 0,
  price_yearly  numeric(14,4) not null default 0,
  currency      char(3) not null default 'USD',
  limits        jsonb not null default '{}'::jsonb, -- {branches:3, users:20, aiQueries:500}
  features      jsonb not null default '{}'::jsonb,
  is_active     boolean not null default true,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);

create table app.subscriptions (
  id                     uuid primary key default gen_random_uuid(),
  organization_id        uuid not null references app.organizations(id) on delete cascade,
  plan_id                uuid not null references app.subscription_plans(id),
  status                 text not null default 'trialing'
                         check (status in ('trialing','active','past_due','cancelled')),
  current_period_start   date not null,
  current_period_end     date not null,
  cancel_at_period_end   boolean not null default false,
  provider_reference     text,
  created_at             timestamptz not null default now(),
  updated_at             timestamptz not null default now()
);
create unique index subscriptions_one_active_per_org
  on app.subscriptions (organization_id) where status in ('trialing','active','past_due');

create table app.subscription_invoices (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references app.organizations(id),
  subscription_id uuid not null references app.subscriptions(id),
  number          text not null,
  amount          numeric(14,4) not null,
  currency        char(3) not null,
  status          text not null check (status in ('draft','open','paid','void','uncollectible')),
  issued_at       timestamptz not null,
  paid_at         timestamptz,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);
create unique index subscription_invoices_org_number_key on app.subscription_invoices (organization_id, number);
```

### C.2 Identity

```sql
create table app.users (
  id             uuid primary key default gen_random_uuid(),
  email          text not null,
  email_verified boolean not null default false,
  password_hash  text,                             -- argon2id; null for invited-but-not-activated
  status         text not null default 'active' check (status in ('active','invited','disabled')),
  last_login_at  timestamptz,
  mfa_secret     text,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  deleted_at     timestamptz
);
create unique index users_email_key on app.users (lower(email)) where deleted_at is null;

create table app.user_profiles (                     -- 1:1, optional detail
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null unique references app.users(id) on delete cascade,
  full_name     text,
  phone         text,
  locale        text not null default 'en',
  timezone      text,
  avatar_url    text,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);

create table app.sessions (
  id                 uuid primary key default gen_random_uuid(),
  user_id            uuid not null references app.users(id) on delete cascade,
  refresh_token_hash text not null,
  user_agent         text,
  ip_address         inet,
  expires_at         timestamptz not null,
  revoked_at         timestamptz,
  rotated_from_id    uuid references app.sessions(id),
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now()
);
create index sessions_user_active_idx on app.sessions (user_id, expires_at desc) where revoked_at is null;

create table app.password_reset_tokens (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references app.users(id) on delete cascade,
  token_hash  text not null unique,
  expires_at  timestamptz not null,
  used_at     timestamptz,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
```

### C.3 Access control

```sql
create table app.permissions (                       -- global catalogue: 'order:create'
  id          uuid primary key default gen_random_uuid(),
  code        text not null unique,
  resource    text not null,
  action      text not null,
  description text,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create table app.roles (                             -- system roles (organization_id null) + custom
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid references app.organizations(id) on delete cascade,
  code            text not null,                     -- 'owner','branch_manager','cashier','kitchen'…
  name            text not null,
  is_system       boolean not null default false,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);
create unique index roles_org_code_key on app.roles (coalesce(organization_id, '00000000-0000-0000-0000-000000000000'::uuid), code);

create table app.role_permissions (
  id            uuid primary key default gen_random_uuid(),
  role_id       uuid not null references app.roles(id) on delete cascade,
  permission_id uuid not null references app.permissions(id) on delete cascade,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);
create unique index role_permissions_key on app.role_permissions (role_id, permission_id);

create table app.memberships (                       -- a user's belonging to an organization
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references app.organizations(id) on delete cascade,
  user_id         uuid not null references app.users(id) on delete cascade,
  status          text not null default 'active' check (status in ('invited','active','suspended','removed')),
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);
create unique index memberships_org_user_key on app.memberships (organization_id, user_id);

create table app.user_role_assignments (             -- role granted at org level or branch level
  id             uuid primary key default gen_random_uuid(),
  membership_id  uuid not null references app.memberships(id) on delete cascade,
  role_id        uuid not null references app.roles(id),
  organization_id uuid not null references app.organizations(id),   -- denormalised for RLS
  branch_id      uuid references app.branches(id) on delete cascade, -- null = all branches
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);
create unique index user_role_assignments_key
  on app.user_role_assignments (membership_id, role_id, coalesce(branch_id, '00000000-0000-0000-0000-000000000000'::uuid));

create table app.invitations (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references app.organizations(id) on delete cascade,
  email           text not null,
  role_id         uuid not null references app.roles(id),
  branch_id       uuid references app.branches(id) on delete cascade,
  token_hash      text not null unique,
  invited_by      uuid references app.users(id),
  expires_at      timestamptz not null,
  accepted_at     timestamptz,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);
```

### C.4 Branches and employees

```sql
create table app.branches (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references app.organizations(id) on delete cascade,
  restaurant_id   uuid not null references app.restaurants(id) on delete restrict,
  name            text not null,
  code            text not null,                    -- short code used on receipts/tickets; unique per organization
  address_line1   text,
  address_line2   text,
  city            text,
  country_code    char(2),
  timezone        text not null default 'UTC',
  currency        char(3),                          -- null = inherit organization
  phone           text,
  status          text not null default 'active' check (status in ('active','temporarily_closed','closed')),
  opened_on       date,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  deleted_at      timestamptz
);
create unique index branches_org_code_key on app.branches (organization_id, code) where deleted_at is null;
create index branches_restaurant_idx on app.branches (restaurant_id);

create table app.branch_settings (
  id                      uuid primary key default gen_random_uuid(),
  organization_id         uuid not null references app.organizations(id) on delete cascade,
  branch_id               uuid not null unique references app.branches(id) on delete cascade,
  tax_rate_override       numeric(9,6),
  service_charge_override numeric(9,6),
  accepts_dine_in         boolean not null default true,
  accepts_takeaway        boolean not null default true,
  accepts_delivery        boolean not null default false,
  qr_ordering_enabled     boolean not null default true,
  require_table_session   boolean not null default true,
  auto_accept_orders      boolean not null default false,
  daily_cutoff_time       time,
  created_at              timestamptz not null default now(),
  updated_at              timestamptz not null default now()
);

create table app.employees (                          -- employment record; may have no login
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references app.organizations(id) on delete restrict,
  branch_id       uuid not null references app.branches(id) on delete restrict,
  user_id         uuid references app.users(id) on delete set null,
  full_name       text not null,
  staff_code      text,
  role_title      text,
  phone           text,
  hourly_rate     numeric(14,4),
  hired_on        date,
  status          text not null default 'active' check (status in ('active','on_leave','terminated')),
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);
create unique index employees_branch_staff_code_key
  on app.employees (branch_id, staff_code) where staff_code is not null;

create table app.employee_assignments (               -- station/shift assignment
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references app.organizations(id) on delete cascade,
  branch_id       uuid not null references app.branches(id) on delete cascade,
  employee_id     uuid not null references app.employees(id) on delete cascade,
  station_id      uuid,                                -- FK to kitchen_stations, added after C.9
  assigned_from   timestamptz not null,
  assigned_to     timestamptz,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);
create index employee_assignments_lookup on app.employee_assignments (branch_id, assigned_from desc);

create table app.shift_schedules (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references app.organizations(id) on delete cascade,
  branch_id       uuid not null references app.branches(id) on delete cascade,
  employee_id     uuid not null references app.employees(id) on delete cascade,
  starts_at       timestamptz not null,
  ends_at         timestamptz not null,
  published       boolean not null default false,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  check (ends_at > starts_at)
);
create index shift_schedules_branch_time on app.shift_schedules (branch_id, starts_at);
```

### C.5 Units and ingredients

```sql
create table app.units_of_measure (                   -- global reference data (seeded)
  id           uuid primary key default gen_random_uuid(),
  code         text not null unique,                 -- 'g','kg','ml','l','piece'
  name         text not null,
  dimension    text not null check (dimension in ('mass','volume','count')),
  base_unit_id uuid references app.units_of_measure(id),  -- null for base units
  factor       numeric(18,8) not null default 1,     -- 1 code = factor * base
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);

create table app.ingredient_categories (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references app.organizations(id) on delete cascade,
  name            text not null,
  parent_id       uuid references app.ingredient_categories(id) on delete set null,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);

create table app.ingredients (
  id                  uuid primary key default gen_random_uuid(),
  organization_id     uuid not null references app.organizations(id) on delete cascade,
  category_id         uuid references app.ingredient_categories(id) on delete set null,
  name                text not null,
  sku                 text,
  base_unit_id        uuid not null references app.units_of_measure(id),
  current_unit_cost   numeric(14,6) not null default 0,  -- latest known cost per base unit
  allergen_flags      text[] not null default '{}',      -- 'gluten','nuts','dairy'…
  shelf_life_days     integer,
  reorder_point       numeric(14,6),
  reorder_quantity    numeric(14,6),
  is_active           boolean not null default true,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now(),
  deleted_at          timestamptz
);
create unique index ingredients_org_sku_key on app.ingredients (organization_id, sku) where sku is not null;
create index ingredients_org_name_idx on app.ingredients (organization_id, lower(name));

create table app.measurement_conversions (            -- cross-dimension (1 cup flour = 120 g)
  id               uuid primary key default gen_random_uuid(),
  organization_id  uuid not null references app.organizations(id) on delete cascade,
  ingredient_id    uuid references app.ingredients(id) on delete cascade,
  from_unit_id     uuid not null references app.units_of_measure(id),
  to_unit_id       uuid not null references app.units_of_measure(id),
  factor           numeric(18,8) not null,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);
create unique index measurement_conversions_key
  on app.measurement_conversions (organization_id, coalesce(ingredient_id, '00000000-0000-0000-0000-000000000000'::uuid), from_unit_id);

```

### C.6 Catalogue

```sql
create table app.categories (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references app.organizations(id) on delete cascade,
  parent_id       uuid references app.categories(id) on delete set null,
  name            text not null,
  slug            text not null,
  description     text,
  image_url       text,
  sort_order      integer not null default 0,
  is_active       boolean not null default true,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  deleted_at      timestamptz
);
create unique index categories_org_slug_key on app.categories (organization_id, slug) where deleted_at is null;

create table app.products (
  id                 uuid primary key default gen_random_uuid(),
  organization_id    uuid not null references app.organizations(id) on delete cascade,
  category_id        uuid references app.categories(id) on delete set null,
  name               text not null,
  description        text,
  sku                text,
  base_price         numeric(14,4) not null check (base_price >= 0),
  tax_rate           numeric(9,6),                    -- null = inherit organization/branch
  preparation_station_id uuid,                        -- FK to kitchen_stations, added after C.9
  prep_time_seconds  integer check (prep_time_seconds >= 0),
  allergens          text[] not null default '{}',
  dietary_flags      text[] not null default '{}',    -- 'vegetarian','vegan','gluten_free'
  is_featured        boolean not null default false,
  is_active          boolean not null default true,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  deleted_at         timestamptz
);
create unique index products_org_sku_key on app.products (organization_id, sku) where sku is not null;
create index products_org_category_idx on app.products (organization_id, category_id) where deleted_at is null;

create table app.product_variants (                   -- size/portion; own price, own recipe
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references app.organizations(id) on delete cascade,
  product_id      uuid not null references app.products(id) on delete cascade,
  name            text not null,                      -- 'Regular','Large'
  sku             text,
  price_delta     numeric(14,4) not null default 0,   -- relative to product base price
  is_default      boolean not null default false,
  is_active       boolean not null default true,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);
create unique index product_variants_key on app.product_variants (product_id, name);

create table app.product_images (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references app.organizations(id) on delete cascade,
  product_id      uuid not null references app.products(id) on delete cascade,
  storage_key     text not null,                      -- object storage path, never a hot-linked URL
  alt_text        text,
  sort_order      integer not null default 0,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);

create table app.modifier_groups (
  id                uuid primary key default gen_random_uuid(),
  organization_id   uuid not null references app.organizations(id) on delete cascade,
  name              text not null,                    -- 'Choose a side'
  selection_type    text not null default 'single' check (selection_type in ('single','multiple')),
  min_selections    integer not null default 0,
  max_selections    integer,
  is_required       boolean not null default false,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  check (max_selections is null or max_selections >= min_selections)
);

create table app.modifiers (
  id                  uuid primary key default gen_random_uuid(),
  organization_id     uuid not null references app.organizations(id) on delete cascade,
  modifier_group_id   uuid not null references app.modifier_groups(id) on delete cascade,
  name                text not null,                  -- 'Extra cheese'
  price_delta         numeric(14,4) not null default 0,
  ingredient_id       uuid references app.ingredients(id) on delete set null,   -- for stock effect
  ingredient_quantity numeric(14,6),
  is_active           boolean not null default true,
  sort_order          integer not null default 0,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now()
);

create table app.product_modifier_groups (
  id                uuid primary key default gen_random_uuid(),
  organization_id   uuid not null references app.organizations(id) on delete cascade,
  product_id        uuid not null references app.products(id) on delete cascade,
  modifier_group_id uuid not null references app.modifier_groups(id) on delete cascade,
  sort_order        integer not null default 0,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now()
);
create unique index product_modifier_groups_key on app.product_modifier_groups (product_id, modifier_group_id);
```

### C.7 Menus and availability

```sql
create table app.menus (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references app.organizations(id) on delete cascade,
  name            text not null,                      -- 'Dinner','Breakfast','Weekend'
  available_from  time,
  available_to    time,
  available_days  smallint[] not null default '{1,2,3,4,5,6,7}',  -- ISO weekday
  valid_from      date,
  valid_to        date,
  is_published    boolean not null default false,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  deleted_at      timestamptz
);

create table app.menu_categories (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references app.organizations(id) on delete cascade,
  menu_id         uuid not null references app.menus(id) on delete cascade,
  category_id     uuid not null references app.categories(id) on delete cascade,
  sort_order      integer not null default 0,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);
create unique index menu_categories_key on app.menu_categories (menu_id, category_id);

create table app.menu_products (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references app.organizations(id) on delete cascade,
  menu_id         uuid not null references app.menus(id) on delete cascade,
  product_id      uuid not null references app.products(id) on delete cascade,
  sort_order      integer not null default 0,
  is_visible      boolean not null default true,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);
create unique index menu_products_key on app.menu_products (menu_id, product_id);

create table app.branch_product_settings (            -- per-branch price/availability ("86")
  id                 uuid primary key default gen_random_uuid(),
  organization_id    uuid not null references app.organizations(id) on delete cascade,
  branch_id          uuid not null references app.branches(id) on delete cascade,
  product_id         uuid not null references app.products(id) on delete cascade,
  price_override     numeric(14,4) check (price_override is null or price_override >= 0),
  is_available       boolean not null default true,
  unavailable_reason text,
  unavailable_until  timestamptz,
  updated_by         uuid references app.users(id),
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now()
);
create unique index branch_product_settings_key on app.branch_product_settings (branch_id, product_id);
```

### C.8 Pricing and promotions

```sql
create table app.price_lists (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references app.organizations(id) on delete cascade,
  name            text not null,
  branch_id       uuid references app.branches(id) on delete cascade,   -- null = organization-wide
  is_default      boolean not null default false,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);

create table app.product_prices (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references app.organizations(id) on delete cascade,
  price_list_id   uuid not null references app.price_lists(id) on delete cascade,
  product_id      uuid not null references app.products(id) on delete cascade,
  variant_id      uuid references app.product_variants(id) on delete cascade,
  price           numeric(14,4) not null check (price >= 0),
  valid_from      timestamptz not null default now(),
  valid_to        timestamptz,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  check (valid_to is null or valid_to > valid_from)
);
create index product_prices_lookup on app.product_prices (price_list_id, product_id, valid_from desc);

create table app.promotions (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references app.organizations(id) on delete cascade,
  name            text not null,
  type            text not null check (type in ('percent_off','amount_off','bundle','buy_x_get_y','free_item')),
  value           numeric(14,4) not null default 0,   -- percent (0.10) or amount
  starts_at       timestamptz not null,
  ends_at         timestamptz,
  is_active       boolean not null default true,
  min_order_total numeric(14,4),
  max_redemptions integer,
  redemption_count integer not null default 0,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  check (ends_at is null or ends_at > starts_at)
);

create table app.promotion_targets (                  -- what a promotion applies to
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references app.organizations(id) on delete cascade,
  promotion_id    uuid not null references app.promotions(id) on delete cascade,
  target_type     text not null check (target_type in ('product','variant','category','order')),
  target_id       uuid,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);

create table app.coupons (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references app.organizations(id) on delete cascade,
  promotion_id    uuid not null references app.promotions(id) on delete cascade,
  code            text not null,
  max_uses        integer,
  used_count      integer not null default 0,
  expires_at      timestamptz,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);
create unique index coupons_org_code_key on app.coupons (organization_id, upper(code));
```

### C.9 Tables, QR codes and dining sessions

```sql
create table app.tables (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references app.organizations(id) on delete cascade,
  branch_id       uuid not null references app.branches(id) on delete cascade,
  name            text not null,                      -- '7','Patio 3'
  seats           integer check (seats > 0),
  zone            text,
  status          text not null default 'available'
                  check (status in ('available','occupied','reserved','out_of_service')),
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  deleted_at      timestamptz
);
create unique index tables_branch_name_key on app.tables (branch_id, name) where deleted_at is null;

create table app.table_qr_codes (                     -- permanent per table; rotatable
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references app.organizations(id) on delete cascade,
  branch_id       uuid not null references app.branches(id) on delete cascade,
  table_id        uuid not null references app.tables(id) on delete cascade,
  token           text not null unique,               -- signed, opaque, contains no PII
  version         integer not null default 1,
  is_active       boolean not null default true,
  rotated_at      timestamptz,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);
create index table_qr_codes_active on app.table_qr_codes (table_id) where is_active;

create table app.dining_sessions (
  id                 uuid primary key default gen_random_uuid(),
  organization_id    uuid not null references app.organizations(id) on delete cascade,
  branch_id          uuid not null references app.branches(id) on delete cascade,
  table_id           uuid not null references app.tables(id) on delete restrict,
  qr_code_id         uuid references app.table_qr_codes(id) on delete set null,
  status             text not null default 'open' check (status in ('open','billed','closed','abandoned')),
  guest_count        integer check (guest_count > 0),
  device_fingerprint text,                             -- pseudonymous; used for session recovery
  opened_at          timestamptz not null default now(),
  last_activity_at   timestamptz not null default now(),
  closed_at          timestamptz,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now()
);
-- One open session per table is the invariant the floor plan depends on.
create unique index dining_sessions_one_open_per_table
  on app.dining_sessions (table_id) where status in ('open','billed');

create table app.kitchen_stations (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references app.organizations(id) on delete cascade,
  branch_id       uuid not null references app.branches(id) on delete cascade,
  name            text not null,                      -- 'Grill','Fryer','Bar'
  display_order   integer not null default 0,
  is_active       boolean not null default true,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);
create unique index kitchen_stations_branch_name_key on app.kitchen_stations (branch_id, name);
```

### C.10 Cart

```sql
create table app.carts (
  id                  uuid primary key default gen_random_uuid(),
  organization_id     uuid not null references app.organizations(id) on delete cascade,
  branch_id           uuid not null references app.branches(id) on delete cascade,
  dining_session_id   uuid references app.dining_sessions(id) on delete cascade,
  created_by_user_id  uuid references app.users(id) on delete set null,
  order_type          text not null default 'dine_in'
                      check (order_type in ('dine_in','takeaway','counter','delivery')),
  status              text not null default 'active' check (status in ('active','converted','abandoned')),
  currency            char(3) not null,
  subtotal            numeric(14,4) not null default 0,
  discount_total      numeric(14,4) not null default 0,
  tax_total           numeric(14,4) not null default 0,
  service_charge      numeric(14,4) not null default 0,
  grand_total         numeric(14,4) not null default 0,
  expires_at          timestamptz not null default now() + interval '4 hours',
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now()
);
create index carts_active on app.carts (dining_session_id) where status = 'active';

create table app.cart_items (
  id                 uuid primary key default gen_random_uuid(),
  organization_id    uuid not null references app.organizations(id) on delete cascade,
  cart_id            uuid not null references app.carts(id) on delete cascade,
  product_id         uuid not null references app.products(id) on delete restrict,
  variant_id         uuid references app.product_variants(id) on delete set null,
  quantity           numeric(14,6) not null default 1 check (quantity > 0),
  unit_price         numeric(14,4) not null,           -- server-resolved, never client-supplied
  notes              text,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now()
);
```

### C.11 Orders

```sql
create table app.orders (
  id                  uuid primary key default gen_random_uuid(),
  organization_id     uuid not null references app.organizations(id) on delete restrict,
  branch_id           uuid not null references app.branches(id) on delete restrict,
  order_number        integer not null,                -- per branch, human-facing
  dining_session_id   uuid references app.dining_sessions(id) on delete set null,
  table_id            uuid references app.tables(id) on delete set null,
  cart_id             uuid references app.carts(id) on delete set null,
  order_type          text not null check (order_type in ('dine_in','takeaway','counter','delivery')),
  channel             text not null default 'qr' check (channel in ('qr','pos','waiter','api')),
  status              text not null default 'placed'
                      check (status in ('placed','confirmed','preparing','ready','served','completed','cancelled')),
  payment_status      text not null default 'unpaid'
                      check (payment_status in ('unpaid','partially_paid','paid','refunded','failed')),
  currency            char(3) not null,
  subtotal            numeric(14,4) not null default 0,
  discount_total      numeric(14,4) not null default 0,
  tax_total           numeric(14,4) not null default 0,
  service_charge      numeric(14,4) not null default 0,
  grand_total         numeric(14,4) not null default 0,
  guest_notes         text,
  placed_by_user_id   uuid references app.users(id) on delete set null,
  idempotency_key     text,
  version             integer not null default 1,
  placed_at           timestamptz not null default now(),
  confirmed_at        timestamptz,
  ready_at            timestamptz,
  completed_at        timestamptz,
  cancelled_at        timestamptz,
  cancellation_reason text,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now()
);
create unique index orders_branch_number_key on app.orders (branch_id, order_number);
-- The idempotency key is what makes a double-tapped "Place order" harmless.
create unique index orders_idempotency_key on app.orders (organization_id, idempotency_key)
  where idempotency_key is not null;
create index orders_branch_status_idx on app.orders (branch_id, status, placed_at desc);
create index orders_branch_day_idx on app.orders (branch_id, placed_at desc);

create table app.order_items (
  id                uuid primary key default gen_random_uuid(),
  organization_id   uuid not null references app.organizations(id) on delete restrict,
  branch_id         uuid not null references app.branches(id) on delete restrict,
  order_id          uuid not null references app.orders(id) on delete cascade,
  product_id        uuid references app.products(id) on delete set null,   -- history survives deletion
  variant_id        uuid references app.product_variants(id) on delete set null,
  -- Snapshots: what was sold, at what price, under what tax, on what date.
  product_name      text not null,
  variant_name      text,
  sku               text,
  quantity          numeric(14,6) not null check (quantity > 0),
  unit_price        numeric(14,4) not null,
  unit_discount     numeric(14,4) not null default 0,
  tax_rate          numeric(9,6) not null default 0,
  tax_amount        numeric(14,4) not null default 0,
  line_subtotal     numeric(14,4) not null,            -- qty*unit_price - discount, before tax
  line_total        numeric(14,4) not null,            -- subtotal + tax
  unit_cost_snapshot numeric(14,6),                     -- filled at completion from recipe cost
  preparation_station_id uuid references app.kitchen_stations(id) on delete set null,
  status            text not null default 'pending'
                    check (status in ('pending','preparing','ready','served','cancelled')),
  notes             text,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now()
);
create index order_items_order_idx on app.order_items (order_id);
create index order_items_branch_product_idx on app.order_items (branch_id, product_id, created_at desc);

create table app.order_item_modifiers (
  id                  uuid primary key default gen_random_uuid(),
  organization_id     uuid not null references app.organizations(id) on delete cascade,
  order_item_id       uuid not null references app.order_items(id) on delete cascade,
  modifier_id         uuid references app.modifiers(id) on delete set null,
  modifier_name       text not null,                   -- snapshot
  price_delta         numeric(14,4) not null default 0,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now()
);

create table app.order_status_history (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references app.organizations(id) on delete cascade,
  branch_id       uuid not null references app.branches(id) on delete cascade,
  order_id        uuid not null references app.orders(id) on delete cascade,
  from_status     text,
  to_status       text not null,
  changed_by_user_id uuid references app.users(id) on delete set null,
  actor_type      text not null default 'user' check (actor_type in ('user','system','ai')),
  reason          text,
  created_at      timestamptz not null default now()
);
create index order_status_history_order_idx on app.order_status_history (order_id, created_at);

create table app.order_assignments (                  -- who is responsible for an order
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references app.organizations(id) on delete cascade,
  branch_id       uuid not null references app.branches(id) on delete cascade,
  order_id        uuid not null references app.orders(id) on delete cascade,
  employee_id     uuid references app.employees(id) on delete set null,
  role            text not null check (role in ('waiter','cashier','runner')),
  assigned_at     timestamptz not null default now(),
  released_at     timestamptz,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);
```

### C.12 Kitchen

```sql
create table app.kitchen_tickets (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references app.organizations(id) on delete cascade,
  branch_id       uuid not null references app.branches(id) on delete cascade,
  order_id        uuid not null references app.orders(id) on delete cascade,
  station_id      uuid not null references app.kitchen_stations(id) on delete restrict,
  ticket_number   integer not null,
  status          text not null default 'queued'
                  check (status in ('queued','in_progress','ready','served','cancelled')),
  priority        smallint not null default 0,
  expected_ready_at timestamptz,
  started_at      timestamptz,
  ready_at        timestamptz,
  bumped_at       timestamptz,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);
create index kitchen_tickets_board on app.kitchen_tickets (branch_id, station_id, status, created_at);

create table app.kitchen_ticket_items (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references app.organizations(id) on delete cascade,
  ticket_id       uuid not null references app.kitchen_tickets(id) on delete cascade,
  order_item_id   uuid not null references app.order_items(id) on delete cascade,
  status          text not null default 'queued'
                  check (status in ('queued','in_progress','ready','cancelled')),
  started_at      timestamptz,
  ready_at        timestamptz,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);
create unique index kitchen_ticket_items_key on app.kitchen_ticket_items (ticket_id, order_item_id);
```

### C.13 Payments

```sql
create table app.payment_methods (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references app.organizations(id) on delete cascade,
  branch_id       uuid references app.branches(id) on delete cascade,
  code            text not null check (code in ('cash','card_terminal','card_online','wallet','bank_transfer','counter')),
  label           text not null,
  provider        text,                                -- 'stripe','local_gateway', null for cash
  is_enabled      boolean not null default true,
  config          jsonb not null default '{}'::jsonb,  -- non-secret provider settings only
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);
create unique index payment_methods_key on app.payment_methods (organization_id, coalesce(branch_id, '00000000-0000-0000-0000-000000000000'::uuid), code);

create table app.payments (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references app.organizations(id) on delete restrict,
  branch_id       uuid not null references app.branches(id) on delete restrict,
  order_id        uuid references app.orders(id) on delete restrict,
  bill_id         uuid,                                -- set for POS bills (FK added in C.14)
  method_id       uuid not null references app.payment_methods(id),
  status          text not null default 'pending'
                  check (status in ('pending','authorised','captured','partially_refunded','refunded','failed','cancelled')),
  amount          numeric(14,4) not null check (amount >= 0),
  refunded_amount numeric(14,4) not null default 0,
  currency        char(3) not null,
  provider        text,
  provider_reference text,
  idempotency_key text,
  captured_at     timestamptz,
  failed_at       timestamptz,
  failure_code    text,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  check (refunded_amount <= amount)
);
create index payments_order_idx on app.payments (order_id);
create unique index payments_idempotency_key on app.payments (organization_id, idempotency_key)
  where idempotency_key is not null;
create index payments_branch_day_idx on app.payments (branch_id, created_at desc);

create table app.payment_transactions (               -- append-only provider-level ledger
  id                uuid primary key default gen_random_uuid(),
  organization_id   uuid not null references app.organizations(id) on delete restrict,
  payment_id        uuid not null references app.payments(id) on delete restrict,
  type              text not null check (type in ('authorise','capture','refund','void','chargeback','fee')),
  status            text not null check (status in ('pending','succeeded','failed')),
  amount            numeric(14,4) not null,
  currency          char(3) not null,
  provider_event_id text,
  provider_payload  jsonb,                             -- sanitised: no PAN, no CVV
  occurred_at       timestamptz not null default now(),
  created_at        timestamptz not null default now()
);
create unique index payment_transactions_provider_event
  on app.payment_transactions (provider_event_id) where provider_event_id is not null;

create table app.refunds (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references app.organizations(id) on delete restrict,
  branch_id       uuid not null references app.branches(id) on delete restrict,
  payment_id      uuid not null references app.payments(id) on delete restrict,
  amount          numeric(14,4) not null check (amount > 0),
  reason          text not null,
  status          text not null default 'pending' check (status in ('pending','succeeded','failed')),
  requested_by    uuid references app.users(id) on delete set null,
  approved_by     uuid references app.users(id) on delete set null,
  provider_reference text,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);

create table app.payment_webhook_events (             -- inbound, deduplicated by provider event id
  id                uuid primary key default gen_random_uuid(),
  organization_id   uuid references app.organizations(id) on delete set null,
  provider          text not null,
  provider_event_id text not null,
  event_type        text not null,
  signature_valid   boolean not null,
  processed_at      timestamptz,
  processing_error  text,
  payload           jsonb not null,
  created_at        timestamptz not null default now()
);
create unique index payment_webhook_events_key on app.payment_webhook_events (provider, provider_event_id);

create table app.receipts (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references app.organizations(id) on delete cascade,
  branch_id       uuid not null references app.branches(id) on delete cascade,
  order_id        uuid references app.orders(id) on delete set null,
  bill_id         uuid,                                -- FK to bills, added after C.14
  number          text not null,
  storage_key     text,                                -- PDF in object storage
  total           numeric(14,4) not null,
  currency        char(3) not null,
  issued_at       timestamptz not null default now(),
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);
create unique index receipts_branch_number_key on app.receipts (branch_id, number);
```

### C.14 POS

```sql
create table app.pos_shifts (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references app.organizations(id) on delete cascade,
  branch_id       uuid not null references app.branches(id) on delete cascade,
  opened_by       uuid not null references app.users(id),
  closed_by       uuid references app.users(id),
  opening_float   numeric(14,4) not null default 0,
  counted_cash    numeric(14,4),
  expected_cash   numeric(14,4),
  status          text not null default 'open' check (status in ('open','closed')),
  opened_at       timestamptz not null default now(),
  closed_at       timestamptz,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);
create unique index pos_shifts_one_open_per_branch on app.pos_shifts (branch_id) where status = 'open';

create table app.bills (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references app.organizations(id) on delete cascade,
  branch_id       uuid not null references app.branches(id) on delete cascade,
  dining_session_id uuid references app.dining_sessions(id) on delete set null,
  number          text not null,
  status          text not null default 'open' check (status in ('open','partially_paid','paid','void')),
  subtotal        numeric(14,4) not null default 0,
  discount_total  numeric(14,4) not null default 0,
  tax_total       numeric(14,4) not null default 0,
  service_charge  numeric(14,4) not null default 0,
  grand_total     numeric(14,4) not null default 0,
  version         integer not null default 1,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);
create unique index bills_branch_number_key on app.bills (branch_id, number);

create table app.bill_items (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references app.organizations(id) on delete cascade,
  bill_id         uuid not null references app.bills(id) on delete cascade,
  order_item_id   uuid references app.order_items(id) on delete set null,
  description     text not null,
  quantity        numeric(14,6) not null,
  unit_price      numeric(14,4) not null,
  line_total      numeric(14,4) not null,
  split_group     text,                                -- seat / split identifier
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);

create table app.cash_drawer_events (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references app.organizations(id) on delete cascade,
  branch_id       uuid not null references app.branches(id) on delete cascade,
  shift_id        uuid not null references app.pos_shifts(id) on delete cascade,
  type            text not null check (type in ('open','close','pay_in','pay_out','no_sale')),
  amount          numeric(14,4) not null default 0,
  reason          text,
  performed_by    uuid not null references app.users(id),
  created_at      timestamptz not null default now()
);
```

---

### C.15 Inventory

```sql
create table app.inventory_locations (                -- store room, bar fridge, kitchen line
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references app.organizations(id) on delete cascade,
  branch_id       uuid not null references app.branches(id) on delete cascade,
  name            text not null,
  type            text not null default 'storage' check (type in ('storage','kitchen','bar','other')),
  is_default      boolean not null default false,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);
create unique index inventory_locations_branch_name_key on app.inventory_locations (branch_id, name);

create table app.inventory_balances (                 -- current on-hand, maintained in the same tx as movements
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references app.organizations(id) on delete cascade,
  branch_id       uuid not null references app.branches(id) on delete cascade,
  location_id     uuid not null references app.inventory_locations(id) on delete cascade,
  ingredient_id   uuid not null references app.ingredients(id) on delete restrict,
  quantity        numeric(14,6) not null default 0,
  updated_at      timestamptz not null default now(),
  created_at      timestamptz not null default now()
);
create unique index inventory_balances_key on app.inventory_balances (location_id, ingredient_id);

create table app.inventory_movements (                -- append-only ledger; the source of truth
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references app.organizations(id) on delete restrict,
  branch_id       uuid not null references app.branches(id) on delete restrict,
  location_id     uuid not null references app.inventory_locations(id) on delete restrict,
  ingredient_id   uuid not null references app.ingredients(id) on delete restrict,
  movement_type   text not null check (movement_type in
                  ('purchase_receipt','sale_consumption','wastage','transfer_out','transfer_in',
                   'adjustment','count_correction','return_to_supplier')),
  quantity_delta  numeric(14,6) not null,             -- signed; negative decreases stock
  unit_cost       numeric(14,6),                      -- snapshot for costing
  reference_type  text check (reference_type in ('order','purchase_order','goods_receipt','count','transfer','manual')),
  reference_id    uuid,
  idempotency_key text,                               -- e.g. 'order:<id>:<ingredient>:<version>'
  reason          text,
  performed_by    uuid references app.users(id) on delete set null,
  occurred_at     timestamptz not null default now(),
  created_at      timestamptz not null default now()
);
create index inventory_movements_ingredient_idx on app.inventory_movements (branch_id, ingredient_id, occurred_at desc);
create index inventory_movements_reference_idx on app.inventory_movements (reference_type, reference_id);
create unique index inventory_movements_idempotency
  on app.inventory_movements (organization_id, idempotency_key) where idempotency_key is not null;

create table app.inventory_counts (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references app.organizations(id) on delete cascade,
  branch_id       uuid not null references app.branches(id) on delete cascade,
  location_id     uuid not null references app.inventory_locations(id) on delete restrict,
  status          text not null default 'draft' check (status in ('draft','submitted','approved','rejected')),
  counted_by      uuid references app.users(id) on delete set null,
  approved_by     uuid references app.users(id) on delete set null,
  counted_at      timestamptz,
  approved_at     timestamptz,
  notes           text,
  version         integer not null default 1,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);

create table app.inventory_count_items (
  id                uuid primary key default gen_random_uuid(),
  organization_id   uuid not null references app.organizations(id) on delete cascade,
  count_id          uuid not null references app.inventory_counts(id) on delete cascade,
  ingredient_id     uuid not null references app.ingredients(id) on delete restrict,
  expected_quantity numeric(14,6) not null,           -- snapshot at count start
  counted_quantity  numeric(14,6) not null,
  variance          numeric(14,6) generated always as (counted_quantity - expected_quantity) stored,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now()
);
create unique index inventory_count_items_key on app.inventory_count_items (count_id, ingredient_id);

create table app.stock_transfers (
  id                  uuid primary key default gen_random_uuid(),
  organization_id     uuid not null references app.organizations(id) on delete cascade,
  from_branch_id      uuid not null references app.branches(id) on delete restrict,
  to_branch_id        uuid not null references app.branches(id) on delete restrict,
  status              text not null default 'draft' check (status in ('draft','dispatched','received','cancelled')),
  dispatched_at       timestamptz,
  received_at         timestamptz,
  requested_by        uuid references app.users(id) on delete set null,
  notes               text,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now(),
  check (from_branch_id <> to_branch_id)
);

create table app.stock_transfer_items (
  id                uuid primary key default gen_random_uuid(),
  organization_id   uuid not null references app.organizations(id) on delete cascade,
  transfer_id       uuid not null references app.stock_transfers(id) on delete cascade,
  ingredient_id     uuid not null references app.ingredients(id) on delete restrict,
  quantity_sent     numeric(14,6) not null check (quantity_sent > 0),
  quantity_received numeric(14,6),
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now()
);

create table app.wastage_records (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references app.organizations(id) on delete cascade,
  branch_id       uuid not null references app.branches(id) on delete cascade,
  location_id     uuid not null references app.inventory_locations(id) on delete restrict,
  ingredient_id   uuid not null references app.ingredients(id) on delete restrict,
  quantity        numeric(14,6) not null check (quantity > 0),
  unit_cost       numeric(14,6),
  reason_code     text not null check (reason_code in ('spoilage','prep_loss','overcooked','returned','staff_meal','other')),
  notes           text,
  recorded_by     uuid references app.users(id) on delete set null,
  occurred_at     timestamptz not null default now(),
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);
create index wastage_records_branch_idx on app.wastage_records (branch_id, occurred_at desc);
```

### C.16 Recipes

```sql
create table app.recipes (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references app.organizations(id) on delete cascade,
  product_id      uuid not null references app.products(id) on delete cascade,
  variant_id      uuid references app.product_variants(id) on delete cascade,
  yield_quantity  numeric(14,6) not null default 1 check (yield_quantity > 0),
  yield_unit_id   uuid references app.units_of_measure(id),
  is_active       boolean not null default true,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);
create unique index recipes_key on app.recipes (product_id, coalesce(variant_id, '00000000-0000-0000-0000-000000000000'::uuid));

create table app.recipe_versions (                    -- immutable once used; new version = new row
  id                  uuid primary key default gen_random_uuid(),
  organization_id     uuid not null references app.organizations(id) on delete cascade,
  recipe_id           uuid not null references app.recipes(id) on delete cascade,
  version_number      integer not null,
  status              text not null default 'draft' check (status in ('draft','active','retired')),
  computed_cost       numeric(14,6),                   -- cost per yield unit at activation
  costed_at           timestamptz,
  effective_from      timestamptz not null default now(),
  effective_to        timestamptz,
  notes               text,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now()
);
create unique index recipe_versions_key on app.recipe_versions (recipe_id, version_number);
-- At most one active version per recipe at any time.
create unique index recipe_versions_one_active on app.recipe_versions (recipe_id) where status = 'active';

create table app.recipe_ingredients (
  id                uuid primary key default gen_random_uuid(),
  organization_id   uuid not null references app.organizations(id) on delete cascade,
  recipe_version_id uuid not null references app.recipe_versions(id) on delete cascade,
  ingredient_id     uuid not null references app.ingredients(id) on delete restrict,
  quantity          numeric(14,6) not null check (quantity > 0),
  unit_id           uuid not null references app.units_of_measure(id),
  is_optional       boolean not null default false,
  waste_factor      numeric(9,6) not null default 1 check (waste_factor >= 1),  -- 1.05 = 5% trim loss
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now()
);
create unique index recipe_ingredients_key on app.recipe_ingredients (recipe_version_id, ingredient_id);
```

### C.17 Procurement

```sql
create table app.suppliers (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references app.organizations(id) on delete cascade,
  name            text not null,
  contact_name    text,
  email           text,
  phone           text,
  address         text,
  payment_terms   text,
  lead_time_days  integer check (lead_time_days >= 0),
  is_active       boolean not null default true,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  deleted_at      timestamptz
);

create table app.supplier_products (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references app.organizations(id) on delete cascade,
  supplier_id     uuid not null references app.suppliers(id) on delete cascade,
  ingredient_id   uuid not null references app.ingredients(id) on delete cascade,
  supplier_sku    text,
  pack_size       numeric(14,6),
  pack_unit_id    uuid references app.units_of_measure(id),
  last_unit_cost  numeric(14,6),
  last_ordered_at timestamptz,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);
create unique index supplier_products_key on app.supplier_products (supplier_id, ingredient_id);

create table app.purchase_orders (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references app.organizations(id) on delete restrict,
  branch_id       uuid not null references app.branches(id) on delete restrict,
  supplier_id     uuid not null references app.suppliers(id) on delete restrict,
  number          text not null,
  status          text not null default 'draft'
                  check (status in ('draft','pending_approval','approved','sent','partially_received','received','cancelled')),
  currency        char(3) not null,
  subtotal        numeric(14,4) not null default 0,
  tax_total       numeric(14,4) not null default 0,
  grand_total     numeric(14,4) not null default 0,
  expected_at     date,
  approved_by     uuid references app.users(id) on delete set null,
  approved_at     timestamptz,
  version         integer not null default 1,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);
create unique index purchase_orders_number_key on app.purchase_orders (organization_id, number);

create table app.purchase_order_items (
  id                uuid primary key default gen_random_uuid(),
  organization_id   uuid not null references app.organizations(id) on delete cascade,
  purchase_order_id uuid not null references app.purchase_orders(id) on delete cascade,
  ingredient_id     uuid not null references app.ingredients(id) on delete restrict,
  quantity_ordered  numeric(14,6) not null check (quantity_ordered > 0),
  unit_id           uuid not null references app.units_of_measure(id),
  unit_cost         numeric(14,6) not null check (unit_cost >= 0),
  line_total        numeric(14,4) not null,
  quantity_received numeric(14,6) not null default 0,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now()
);

create table app.goods_receipts (
  id                uuid primary key default gen_random_uuid(),
  organization_id   uuid not null references app.organizations(id) on delete cascade,
  branch_id         uuid not null references app.branches(id) on delete cascade,
  purchase_order_id uuid not null references app.purchase_orders(id) on delete restrict,
  location_id       uuid not null references app.inventory_locations(id) on delete restrict,
  number            text not null,
  received_by       uuid references app.users(id) on delete set null,
  received_at       timestamptz not null default now(),
  notes             text,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now()
);
create unique index goods_receipts_number_key on app.goods_receipts (organization_id, number);

create table app.goods_receipt_items (
  id                uuid primary key default gen_random_uuid(),
  organization_id   uuid not null references app.organizations(id) on delete cascade,
  goods_receipt_id  uuid not null references app.goods_receipts(id) on delete cascade,
  purchase_order_item_id uuid not null references app.purchase_order_items(id) on delete restrict,
  quantity_received numeric(14,6) not null check (quantity_received >= 0),
  unit_cost         numeric(14,6) not null,
  condition         text not null default 'ok' check (condition in ('ok','short','damaged','substituted')),
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now()
);

create table app.supplier_invoices (
  id                uuid primary key default gen_random_uuid(),
  organization_id   uuid not null references app.organizations(id) on delete restrict,
  branch_id         uuid not null references app.branches(id) on delete restrict,
  supplier_id       uuid not null references app.suppliers(id) on delete restrict,
  purchase_order_id uuid references app.purchase_orders(id) on delete set null,
  number            text not null,
  amount            numeric(14,4) not null,
  currency          char(3) not null,
  status            text not null default 'open' check (status in ('open','scheduled','paid','disputed','void')),
  due_on            date,
  paid_at           timestamptz,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now()
);
create unique index supplier_invoices_key on app.supplier_invoices (organization_id, supplier_id, number);
```

### C.18 Customers, loyalty and marketing

```sql
create table app.customers (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references app.organizations(id) on delete cascade,
  user_id         uuid references app.users(id) on delete set null,   -- optional account link
  email           text,
  phone           text,
  full_name       text,
  first_seen_at   timestamptz not null default now(),
  last_seen_at    timestamptz,
  order_count     integer not null default 0,
  lifetime_value  numeric(14,4) not null default 0,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  deleted_at      timestamptz
);
create index customers_org_email_idx on app.customers (organization_id, lower(email));
create index customers_org_phone_idx on app.customers (organization_id, phone);

create table app.customer_consents (                  -- append-only history of consent decisions
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references app.organizations(id) on delete cascade,
  customer_id     uuid not null references app.customers(id) on delete cascade,
  purpose         text not null check (purpose in ('marketing_email','marketing_sms','analytics','personalisation')),
  granted         boolean not null,
  source          text not null,
  recorded_at     timestamptz not null default now(),
  created_at      timestamptz not null default now()
);
create index customer_consents_latest on app.customer_consents (customer_id, purpose, recorded_at desc);

create table app.customer_addresses (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references app.organizations(id) on delete cascade,
  customer_id     uuid not null references app.customers(id) on delete cascade,
  label           text,
  line1           text not null,
  line2           text,
  city            text,
  postal_code     text,
  country_code    char(2),
  is_default      boolean not null default false,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);

create table app.customer_preferences (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references app.organizations(id) on delete cascade,
  customer_id     uuid not null unique references app.customers(id) on delete cascade,
  dietary_flags   text[] not null default '{}',
  favourite_product_ids uuid[] not null default '{}',
  notes           text,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);

create table app.loyalty_accounts (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references app.organizations(id) on delete cascade,
  customer_id     uuid not null unique references app.customers(id) on delete cascade,
  points_balance  numeric(14,4) not null default 0,
  tier            text,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);

create table app.loyalty_transactions (               -- append-only
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references app.organizations(id) on delete cascade,
  loyalty_account_id uuid not null references app.loyalty_accounts(id) on delete cascade,
  order_id        uuid references app.orders(id) on delete set null,
  points_delta    numeric(14,4) not null,
  reason          text not null,
  created_at      timestamptz not null default now()
);

create table app.campaigns (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references app.organizations(id) on delete cascade,
  name            text not null,
  channel         text not null check (channel in ('email','sms','push','in_app')),
  status          text not null default 'draft' check (status in ('draft','scheduled','running','completed','cancelled')),
  audience_filter jsonb not null default '{}'::jsonb,
  content         jsonb not null default '{}'::jsonb,
  starts_at       timestamptz,
  ends_at         timestamptz,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);

create table app.campaign_redemptions (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references app.organizations(id) on delete cascade,
  campaign_id     uuid not null references app.campaigns(id) on delete cascade,
  customer_id     uuid not null references app.customers(id) on delete cascade,
  order_id        uuid references app.orders(id) on delete set null,
  redeemed_at     timestamptz not null default now(),
  created_at      timestamptz not null default now()
);
create unique index campaign_redemptions_key on app.campaign_redemptions (campaign_id, customer_id);
```

### C.19 Reviews

```sql
create table app.reviews (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references app.organizations(id) on delete cascade,
  branch_id       uuid not null references app.branches(id) on delete cascade,
  order_id        uuid not null references app.orders(id) on delete cascade,
  customer_id     uuid references app.customers(id) on delete set null,
  rating          smallint not null check (rating between 1 and 5),
  food_rating     smallint check (food_rating between 1 and 5),
  service_rating  smallint check (service_rating between 1 and 5),
  comment         text,
  complaint_category text check (complaint_category in
                  ('food_quality','wait_time','service','order_accuracy','cleanliness','pricing','other')),
  is_verified_purchase boolean not null default true,
  is_public       boolean not null default false,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);
create unique index reviews_one_per_order on app.reviews (order_id);
create index reviews_branch_recent on app.reviews (branch_id, created_at desc);

create table app.review_responses (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references app.organizations(id) on delete cascade,
  review_id       uuid not null references app.reviews(id) on delete cascade,
  responded_by    uuid references app.users(id) on delete set null,
  message         text not null,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);
```

### C.20 Analytics and finance

```sql
create table app.daily_summaries (                    -- derived; rebuilt from events, never hand-edited
  id                 uuid primary key default gen_random_uuid(),
  organization_id    uuid not null references app.organizations(id) on delete cascade,
  branch_id          uuid not null references app.branches(id) on delete cascade,
  business_date      date not null,
  order_count        integer not null default 0,
  guest_count        integer not null default 0,
  gross_sales        numeric(14,4) not null default 0,
  discount_total     numeric(14,4) not null default 0,
  refund_total       numeric(14,4) not null default 0,
  tax_total          numeric(14,4) not null default 0,
  service_charge_total numeric(14,4) not null default 0,
  net_sales          numeric(14,4) not null default 0,
  cogs               numeric(14,4) not null default 0,
  wastage_cost       numeric(14,4) not null default 0,
  gross_margin       numeric(14,4) not null default 0,
  average_order_value numeric(14,4) not null default 0,
  computed_at        timestamptz not null default now(),
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now()
);
create unique index daily_summaries_key on app.daily_summaries (branch_id, business_date);
create index daily_summaries_org_date on app.daily_summaries (organization_id, business_date desc);

create table app.reporting_snapshots (                -- frozen period for comparison/audit
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references app.organizations(id) on delete cascade,
  branch_id       uuid references app.branches(id) on delete cascade,
  period_start    date not null,
  period_end      date not null,
  report_type     text not null,                      -- 'sales','profitability','inventory_valuation'
  payload         jsonb not null,                     -- computed figures, immutable once written
  generated_by    uuid references app.users(id) on delete set null,
  generated_at    timestamptz not null default now(),
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  check (period_end >= period_start)
);

create table app.expense_records (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references app.organizations(id) on delete cascade,
  branch_id       uuid references app.branches(id) on delete cascade,
  category        text not null,                      -- 'rent','utilities','labour','marketing'
  amount          numeric(14,4) not null check (amount >= 0),
  currency        char(3) not null,
  incurred_on     date not null,
  supplier_id     uuid references app.suppliers(id) on delete set null,
  notes           text,
  created_by      uuid references app.users(id) on delete set null,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);
create index expense_records_branch_date on app.expense_records (branch_id, incurred_on desc);

create table app.financial_adjustments (              -- corrections to posted figures, never edits
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references app.organizations(id) on delete cascade,
  branch_id       uuid references app.branches(id) on delete cascade,
  target_type     text not null check (target_type in ('order','payment','daily_summary','expense')),
  target_id       uuid not null,
  amount          numeric(14,4) not null,
  reason          text not null,
  approved_by     uuid references app.users(id) on delete set null,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);
```

### C.21 AI infrastructure

```sql
create table app.ai_tool_definitions (                -- registry; code owns the implementation
  id              uuid primary key default gen_random_uuid(),
  name            text not null unique,               -- 'sales_summary'
  description     text not null,
  input_schema    jsonb not null,
  required_permissions text[] not null default '{}',
  is_read_only    boolean not null default true,
  cost_class      text not null default 'low' check (cost_class in ('low','medium','high')),
  timeout_ms      integer not null default 15000,
  is_enabled      boolean not null default true,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);

create table app.ai_conversations (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references app.organizations(id) on delete cascade,
  user_id         uuid not null references app.users(id) on delete cascade,
  title           text,
  branch_scope    uuid[] not null default '{}',        -- branches the conversation was authorised for
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);
create index ai_conversations_user_idx on app.ai_conversations (user_id, updated_at desc);

create table app.ai_messages (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references app.organizations(id) on delete cascade,
  conversation_id uuid not null references app.ai_conversations(id) on delete cascade,
  role            text not null check (role in ('user','assistant','system','tool')),
  content         text not null,
  model           text,
  prompt_version  text,
  token_input     integer,
  token_output    integer,
  latency_ms      integer,
  created_at      timestamptz not null default now()
);
create index ai_messages_conversation_idx on app.ai_messages (conversation_id, created_at);

create table app.ai_tool_executions (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references app.organizations(id) on delete cascade,
  message_id      uuid references app.ai_messages(id) on delete cascade,
  tool_name       text not null,
  arguments       jsonb not null,
  result_summary  jsonb,
  result_hash     text,                                -- proves what the answer was computed from
  row_count       integer,
  duration_ms     integer,
  status          text not null default 'succeeded' check (status in ('succeeded','failed','denied')),
  error_message   text,
  created_at      timestamptz not null default now()
);
create index ai_tool_executions_message_idx on app.ai_tool_executions (message_id);

create table app.ai_approvals (                        -- proposed actions awaiting a human
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references app.organizations(id) on delete cascade,
  branch_id       uuid references app.branches(id) on delete cascade,
  conversation_id uuid references app.ai_conversations(id) on delete set null,
  action_type     text not null,                       -- 'purchase_order','menu_availability','price_change'
  target_type     text not null,
  target_id       uuid,
  proposed_payload jsonb not null,
  rationale       text not null,
  status          text not null default 'pending' check (status in ('pending','approved','rejected','expired','executed','failed')),
  decided_by      uuid references app.users(id) on delete set null,
  decided_at      timestamptz,
  decision_note   text,
  expires_at      timestamptz,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);
create index ai_approvals_pending on app.ai_approvals (organization_id, status) where status = 'pending';

create table app.ai_action_logs (                      -- what actually happened after approval
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references app.organizations(id) on delete cascade,
  approval_id     uuid references app.ai_approvals(id) on delete set null,
  action_type     text not null,
  executed_by     uuid references app.users(id) on delete set null,   -- the human, not the model
  executed_at     timestamptz not null default now(),
  result          jsonb,
  audit_log_id    uuid references app.audit_logs(id) on delete set null,
  created_at      timestamptz not null default now()
);

create table app.ai_usage_records (                     -- cost and quota telemetry
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references app.organizations(id) on delete cascade,
  user_id         uuid references app.users(id) on delete set null,
  provider        text not null,
  model           text not null,
  purpose         text not null check (purpose in ('chat','forecast','recommendation','embedding')),
  token_input     integer not null default 0,
  token_output    integer not null default 0,
  cost_estimate   numeric(14,6) not null default 0,
  request_id      text,
  created_at      timestamptz not null default now()
);
create index ai_usage_records_org_month on app.ai_usage_records (organization_id, created_at desc);

create table app.ai_recommendations (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references app.organizations(id) on delete cascade,
  branch_id       uuid references app.branches(id) on delete cascade,
  type            text not null check (type in ('upsell','menu_engineering','staffing','pricing','waste_reduction')),
  target_type     text,
  target_id       uuid,
  title           text not null,
  detail          jsonb not null,
  confidence      numeric(5,4) check (confidence between 0 and 1),
  status          text not null default 'new' check (status in ('new','seen','accepted','dismissed','expired')),
  valid_until     timestamptz,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);

create table app.ai_forecasts (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references app.organizations(id) on delete cascade,
  branch_id       uuid references app.branches(id) on delete cascade,
  metric          text not null check (metric in ('sales','order_count','ingredient_demand','labour')),
  horizon_start   date not null,
  horizon_end     date not null,
  granularity     text not null default 'day' check (granularity in ('hour','day','week')),
  values          jsonb not null,                      -- [{at, value, lower, upper}]
  model           text not null,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);
create index ai_forecasts_lookup on app.ai_forecasts (branch_id, metric, horizon_start desc);
```

### C.22 Platform infrastructure

```sql
create table app.notifications (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid references app.organizations(id) on delete cascade,
  branch_id       uuid references app.branches(id) on delete cascade,
  user_id         uuid references app.users(id) on delete cascade,
  channel         text not null check (channel in ('in_app','email','sms','push')),
  type            text not null,
  title           text not null,
  body            text not null,
  payload         jsonb not null default '{}'::jsonb,
  status          text not null default 'queued' check (status in ('queued','sent','delivered','failed','read')),
  sent_at         timestamptz,
  read_at         timestamptz,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);
create index notifications_user_idx on app.notifications (user_id, created_at desc);

create table app.notification_preferences (
  id              uuid primary key default gen_random_uuid(),
  user_id         uuid not null references app.users(id) on delete cascade,
  type            text not null,
  channel         text not null check (channel in ('in_app','email','sms','push')),
  enabled         boolean not null default true,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);
create unique index notification_preferences_key on app.notification_preferences (user_id, type, channel);

create table app.audit_logs (                          -- append-only
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid references app.organizations(id) on delete set null,
  branch_id       uuid references app.branches(id) on delete set null,
  actor_type      text not null check (actor_type in ('user','system','ai','platform_admin')),
  actor_id        uuid,
  action          text not null,                       -- 'order.cancelled','payment.refunded'
  target_type     text,
  target_id       uuid,
  before          jsonb,
  after           jsonb,
  request_id      text,
  ip_address      inet,
  user_agent      text,
  created_at      timestamptz not null default now()
);
create index audit_logs_org_time on app.audit_logs (organization_id, created_at desc);
create index audit_logs_target on app.audit_logs (target_type, target_id);

create table app.outbox_events (                        -- transactional outbox
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid references app.organizations(id) on delete cascade,
  branch_id       uuid references app.branches(id) on delete cascade,
  name            text not null,
  version         integer not null default 1,
  aggregate_type  text not null,
  aggregate_id    uuid not null,
  payload         jsonb not null,
  correlation_id  uuid,
  actor_type      text not null default 'system' check (actor_type in ('user','system','ai')),
  actor_id        uuid,
  available_at    timestamptz not null default now(),
  attempts        integer not null default 0,
  processed_at    timestamptz,
  failed_at       timestamptz,
  last_error      text,
  created_at      timestamptz not null default now()
);
create index outbox_events_pending on app.outbox_events (available_at) where processed_at is null and failed_at is null;
create index outbox_events_aggregate on app.outbox_events (aggregate_type, aggregate_id, created_at);

create table app.processed_events (                     -- per-consumer idempotency ledger
  id              uuid primary key default gen_random_uuid(),
  consumer        text not null,
  event_id        uuid not null,
  processed_at    timestamptz not null default now(),
  created_at      timestamptz not null default now()
);
create unique index processed_events_key on app.processed_events (consumer, event_id);

create table app.webhook_endpoints (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references app.organizations(id) on delete cascade,
  url             text not null,
  secret_hash     text not null,
  events          text[] not null default '{}',
  is_active       boolean not null default true,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);

create table app.webhook_deliveries (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references app.organizations(id) on delete cascade,
  endpoint_id     uuid not null references app.webhook_endpoints(id) on delete cascade,
  event_id        uuid not null,
  event_name      text not null,
  status          text not null default 'pending' check (status in ('pending','succeeded','failed')),
  attempts        integer not null default 0,
  response_status integer,
  last_error      text,
  delivered_at    timestamptz,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);
create index webhook_deliveries_pending on app.webhook_deliveries (endpoint_id, status);

create table app.integration_connections (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references app.organizations(id) on delete cascade,
  provider        text not null,                       -- 'pos_vendor','accounting','payment_provider'
  label           text,
  status          text not null default 'disconnected'
                  check (status in ('connected','disconnected','error')),
  credentials_ref text,                                -- pointer to secret store, never the secret
  config          jsonb not null default '{}'::jsonb,
  last_synced_at  timestamptz,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);

create table app.integration_sync_logs (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references app.organizations(id) on delete cascade,
  connection_id   uuid not null references app.integration_connections(id) on delete cascade,
  direction       text not null check (direction in ('inbound','outbound')),
  status          text not null check (status in ('started','succeeded','failed')),
  records_affected integer,
  error_message   text,
  started_at      timestamptz not null default now(),
  finished_at     timestamptz,
  created_at      timestamptz not null default now()
);
```

---

## D. Relationship architecture

### D.1 Relationship kinds

| Kind                               | Examples                                                                                              | Notes                                                   |
| ---------------------------------- | ----------------------------------------------------------------------------------------------------- | ------------------------------------------------------- |
| One-to-one                         | `organizations`↔`organization_settings`, `branches`↔`branch_settings`, `customers`↔`loyalty_accounts` | Enforced by a unique FK on the dependent side           |
| One-to-many (ownership)            | `orders`→`order_items`, `orders`→`order_status_history`, `bills`→`bill_items`                         | `on delete cascade`; children have no independent life  |
| One-to-many (reference)            | `products`→`order_items`, `ingredients`→`inventory_movements`                                         | `on delete restrict`/`set null`; history must survive   |
| Many-to-many (explicit join table) | `products`↔`modifier_groups`, `menus`↔`products`, `roles`↔`permissions`                               | Join tables carry their own ordering/constraints        |
| Historical                         | `recipe_versions`→`recipe_ingredients`, `order_items` snapshots, `payment_transactions`               | Append-only; never updated after posting                |
| Cross-module                       | `orders`→`dining_sessions`→`tables`                                                                   | Reference by id only; the owning module validates state |
| Tenant anchor                      | every table → `organizations`                                                                         | Direct FK, plus `branch_id` where branch-scoped         |

### D.2 Organization, identity and access

```mermaid
erDiagram
  ORGANIZATIONS ||--|| ORGANIZATION_SETTINGS : has
  ORGANIZATIONS ||--o{ BRANCHES : operates
  BRANCHES ||--|| BRANCH_SETTINGS : has
  ORGANIZATIONS ||--o{ MEMBERSHIPS : includes
  USERS ||--o{ MEMBERSHIPS : joins
  ROLES ||--o{ USER_ROLE_ASSIGNMENTS : granted_as
  MEMBERSHIPS ||--o{ USER_ROLE_ASSIGNMENTS : holds
  ROLES ||--o{ ROLE_PERMISSIONS : bundles
  PERMISSIONS ||--o{ ROLE_PERMISSIONS : included_in
  BRANCHES ||--o{ USER_ROLE_ASSIGNMENTS : scoped_to
  ORGANIZATIONS ||--o{ SUBSCRIPTIONS : billed_by
  ORGANIZATIONS ||--o{ INVITATIONS : issues
```

### D.3 Orders and payments

```mermaid
erDiagram
  DINING_SESSIONS ||--o{ ORDERS : groups
  TABLES ||--o{ DINING_SESSIONS : hosts
  TABLES ||--o{ TABLE_QR_CODES : carries
  CARTS ||--o| ORDERS : converts_to
  ORDERS ||--o{ ORDER_ITEMS : contains
  ORDER_ITEMS ||--o{ ORDER_ITEM_MODIFIERS : customised_by
  ORDERS ||--o{ ORDER_STATUS_HISTORY : audited_by
  ORDERS ||--o{ KITCHEN_TICKETS : splits_into
  KITCHEN_TICKETS ||--o{ KITCHEN_TICKET_ITEMS : lists
  ORDERS ||--o{ PAYMENTS : settled_by
  PAYMENTS ||--o{ PAYMENT_TRANSACTIONS : records
  PAYMENTS ||--o{ REFUNDS : reversed_by
  BILLS ||--o{ PAYMENTS : paid_by
  ORDERS ||--o| REVIEWS : reviewed_by
```

### D.4 Inventory, recipes and procurement

```mermaid
erDiagram
  INGREDIENTS ||--o{ RECIPE_INGREDIENTS : used_in
  RECIPES ||--o{ RECIPE_VERSIONS : versions
  RECIPE_VERSIONS ||--o{ RECIPE_INGREDIENTS : specifies
  INGREDIENTS ||--o{ INVENTORY_MOVEMENTS : moves
  INVENTORY_LOCATIONS ||--o{ INVENTORY_BALANCES : holds
  INVENTORY_LOCATIONS ||--o{ INVENTORY_COUNTS : counted_in
  INVENTORY_COUNTS ||--o{ INVENTORY_COUNT_ITEMS : details
  SUPPLIERS ||--o{ SUPPLIER_PRODUCTS : offers
  SUPPLIERS ||--o{ PURCHASE_ORDERS : receives
  PURCHASE_ORDERS ||--o{ PURCHASE_ORDER_ITEMS : lists
  PURCHASE_ORDERS ||--o{ GOODS_RECEIPTS : fulfilled_by
  GOODS_RECEIPTS ||--o{ GOODS_RECEIPT_ITEMS : details
  INGREDIENTS ||--o{ WASTAGE_RECORDS : lost_as
```

Orders and stock meet in exactly one place: `inventory_movements.reference_type='order'` with
`reference_id = orders.id` — no direct FK, because the ledger must survive an order archive and may
reference other sources (counts, transfers, receipts).

---

## E. Critical business data models

### E.1 Order snapshots

`order_items` stores `product_name`, `variant_name`, `sku`, `unit_price`, `unit_discount`, `tax_rate`,
`tax_amount`, `line_subtotal`, `line_total` and (at completion) `unit_cost_snapshot`. Consequences:

- Editing or deleting a product never changes historical receipts, reports or disputes.
- A price change tonight does not alter yesterday's revenue.
- Cost of goods is reproducible without replaying recipe history.

Modifiers are snapshotted the same way (`order_item_modifiers.modifier_name`, `price_delta`).

### E.2 Recipe versioning

- `recipes` is the stable identity; `recipe_versions` holds the immutable cost/quantity definitions.
- At most one `active` version per recipe (partial unique index).
- Activating a version computes and freezes `computed_cost` from the ingredient costs in force.
- Historical deductions always resolve the version that was active at `order.completed`. A new version
  created tomorrow cannot retroactively change last week's cost of goods.

### E.3 Inventory ledger

- `inventory_movements` is append-only and is the source of truth; `inventory_balances` is a maintained
  projection for fast reads (same transaction, locked row).
- Every write carries an `idempotency_key` (`order:<id>:<ingredient>:<version>`,
  `receipt:<id>:<ingredient>`), so replays cannot double-deduct.
- Corrections are new movements (`adjustment`, `count_correction`), never edits.
- Negative stock is prevented by policy (`organization_settings.allow_negative_stock`), otherwise the
  movement is rejected inside the transaction.

### E.4 Payment ledger

Three distinct layers, deliberately not merged:

| Layer           | Table                  | Meaning                                                                                             |
| --------------- | ---------------------- | --------------------------------------------------------------------------------------------------- |
| Business intent | `payments`             | "This order is being paid, this much, this way"                                                     |
| Provider facts  | `payment_transactions` | Every authorise/capture/refund/chargeback as the provider reported it, keyed by `provider_event_id` |
| Adjustment      | `refunds`              | A business decision to give money back, with reason and approver                                    |

`payments.status` is derived from its transactions but stored for fast reads; the reconciliation job
compares the two and reports divergence instead of silently trusting either.

### E.5 Financial separation

| Concept         | Where it lives                                                                           | Rounding                     |
| --------------- | ---------------------------------------------------------------------------------------- | ---------------------------- |
| Gross sales     | Σ `order_items.line_subtotal` before discounts                                           | line                         |
| Discounts       | `order_items.unit_discount`, `orders.discount_total`                                     | line, then order-level       |
| Taxes           | `order_items.tax_amount`, `orders.tax_total`                                             | order                        |
| Service charge  | `orders.service_charge`                                                                  | order                        |
| Refunds         | `refunds.amount`, `payments.refunded_amount`                                             | payment                      |
| Ingredient cost | `inventory_movements.unit_cost` × quantity, rolled into `order_items.unit_cost_snapshot` | 6 dp internal, 4 dp reported |
| Expenses        | `expense_records`                                                                        | row                          |
| Contribution    | `net_sales − cogs` in `daily_summaries`                                                  | summary                      |

Rounding rule: compute at line level with 6-dp precision, round half-up once to 4 dp when persisting
money; totals are the sum of persisted line values, never recomputed from unrounded intermediates.

### E.6 Multi-branch stock

Balances are per `(location, ingredient)`, and `inventory_movements` always carry `branch_id`.
Transfers are two movements (`transfer_out` then `transfer_in`) linked by `reference_id`, executed in
one transaction at dispatch and again at receipt so in-transit stock is visible and countable.

### E.7 AI actions

`ai_approvals` holds the proposal (who proposed, what change, why, expiry). Execution is performed by
the owning business service with the **human** as actor; `ai_action_logs` links approval → execution →
`audit_logs`. `ai_tool_executions` records every read that fed an answer, with a `result_hash`, so an
answer can be reproduced or disproved later.

---

## F. Indexing and performance

| Kind         | Rule                                                                                                                                                 |
| ------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| Primary      | `uuid` PK on every table (B-tree)                                                                                                                    |
| Foreign keys | Every FK column indexed; composite `(organization_id, branch_id, …)` for scoped queries                                                              |
| Composite    | Operationally hot paths lead with scope: `orders (branch_id, status, placed_at desc)`, `kitchen_tickets (branch_id, station_id, status, created_at)` |
| Partial      | `where status in (...)`, `where deleted_at is null`, `where processed_at is null`, `where status='pending'` — keeps hot indexes small                |
| Unique       | Business keys: `orders (branch_id, order_number)`, `ingredients (organization_id, sku)`, idempotency keys                                            |
| Reporting    | `daily_summaries (organization_id, business_date desc)`, `order_items (branch_id, product_id, created_at desc)` for product performance              |
| Full text    | Product/customer search: `pg_trgm` GIN on `products.name` and `ingredients.name` (added when search ships)                                           |
| Not indexed  | Low-cardinality booleans alone, columns never filtered or sorted on                                                                                  |

**High-volume tables and their strategy**

| Table                                             | Growth                  | Strategy                                                          |
| ------------------------------------------------- | ----------------------- | ----------------------------------------------------------------- |
| `orders` / `order_items`                          | Per branch per day      | Index-covered queries; range partition by month once > ~50M rows  |
| `inventory_movements`                             | Per recipe × ingredient | Partition by month; keep only recent months hot                   |
| `audit_logs`, `ai_messages`, `ai_tool_executions` | Continuous              | Partition by month; cold storage after retention window           |
| `outbox_events`                                   | Bursty                  | Pruned 30 days after delivery; partial index only on pending rows |
| `notifications`                                   | Per user                | Retention 90 days; index on `(user_id, created_at desc)`          |

**Query rules:** no `select *` in application code; reporting never scans transactional tables during
service hours (it reads summaries); `explain analyze` required for any query touching > 100k rows;
`statement_timeout` set per role (API 5 s, reporting 60 s).

---

## G. Security and multi-tenant isolation

### G.1 Ownership columns

Every tenant table has `organization_id uuid not null references app.organizations(id)`. Branch-scoped
tables also have `branch_id`. The columns are denormalised deliberately: they make RLS a single-column
predicate instead of a join.

### G.2 Row-Level Security

```sql
-- Applied to every tenant table after creation.
alter table app.orders enable row level security;
alter table app.orders force row level security;

create policy orders_tenant_isolation on app.orders
  using (organization_id = app.current_organization_id())
  with check (organization_id = app.current_organization_id());
```

- The API sets the tenant per transaction: `select set_config('app.organization_id', $1, true)`.
- When the setting is unset, `app.current_organization_id()` returns `NULL` and **every** policy denies
  access — fail closed.
- The application role is not the table owner and has no `bypassrls`.
- Table owners (migrations) run as a separate role.
- Branch filtering is enforced in the application layer; RLS guarantees the tenant boundary. A second
  policy set for branch scope is added only if a single tenant ever needs hard branch partitioning.

### G.3 Roles

| Role               | Rights                                                                |
| ------------------ | --------------------------------------------------------------------- |
| `app_api`          | `select/insert/update` on `app`, no DDL, RLS enforced                 |
| `app_worker`       | Same as API plus `update` on `outbox_events`                          |
| `app_reporting`    | `select` on `app` (summaries and read models), statement timeout 60 s |
| `app_migrations`   | Owner of `app`; DDL; used only by the migration step                  |
| `app_audit_reader` | `select` on `audit_logs` and `payment_webhook_events` only            |

### G.4 Integrity beyond RLS

- Composite FKs `(organization_id, id)` on high-risk references (e.g. `orders.organization_id` must
  match `branches.organization_id`) prevent cross-tenant links even by a privileged bug.
- Secrets never live in the database: `integration_connections.credentials_ref` is a pointer to the
  secret store; `payment_methods.config` excludes credentials.
- PII columns (`customers.email/phone`) are the only place personal data is stored; `users` holds staff
  identity. Both are covered by retention and deletion procedures.

---

## H. Transactions and consistency

| Workflow                 | Transaction boundary                                                  | Isolation                                | Notes                                                                      |
| ------------------------ | --------------------------------------------------------------------- | ---------------------------------------- | -------------------------------------------------------------------------- |
| Order creation           | `orders` + `order_items` + modifiers + status history + outbox row    | `read committed`                         | Idempotency key unique index turns a retry into a lookup                   |
| Stock deduction          | `inventory_movements` insert + `inventory_balances` update (row lock) | `read committed` + `select … for update` | Idempotent key per order/ingredient                                        |
| Payment capture          | `payments` + `payment_transactions` + outbox                          | `read committed`                         | Provider call happens outside the transaction; state reconciled on webhook |
| Refund                   | `refunds` + `payments.refunded_amount` (check constraint holds)       | `read committed`                         | Cannot exceed captured amount                                              |
| Stock transfer           | two movements + two balance updates                                   | `read committed`                         | `select … for update` on both locations in id order to avoid deadlock      |
| Goods receipt            | receipt + items + movements + PO item received quantities             | `read committed`                         | Partial receipt supported                                                  |
| Recipe activation        | new version `active` + previous `retired` + cost snapshot             | `serializable` (rare)                    | Partial unique index enforces one active                                   |
| Inventory count approval | count status + correction movements + balances                        | `serializable`                           | Variance rows are never edited after approval                              |
| Daily summary build      | per branch/day upsert                                                 | `read committed`, idempotent             | Rebuildable from events                                                    |
| AI action execution      | owning module's own transaction + audit + action log                  | inherits module                          | AI never opens its own write transaction                                   |

**When to use asynchronous events instead of a transaction:** when the second step is not required for
the first to be correct (notifications, analytics refresh, AI recommendations, webhook delivery) or
when it talks to an external system that may be slow or unavailable (payment provider confirmation,
email). In those cases the first transaction writes an outbox row and the consumer is idempotent.
**Compensating actions** are used when a downstream step fails irrecoverably (a refund that the
provider rejects after local acceptance is reversed by a new adjustment, never by editing history).

---

## I. Migrations

| Concern                 | Rule                                                                                                                                                       |
| ----------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Naming                  | `NNNN_short_description.sql`, generated by `drizzle-kit`; never renamed after merge                                                                        |
| Ordering                | Strictly by numeric prefix; applied in one transaction each where PostgreSQL allows                                                                        |
| Version control         | Migrations are code; `meta/_journal.json` is committed; applied migrations are immutable                                                                   |
| Rollback                | Forward-only. A bad migration is corrected by a new one; a destructive change requires a written plan and a verified backup                                |
| Backwards compatibility | Add column → backfill → dual-write/read-switch → drop in a later release. No `not null` without a default on a populated table without a backfill step     |
| Seeds                   | Reference data only (`units_of_measure`, `permissions`, `subscription_plans`, system roles) via `seeds/*.sql`, idempotent                                  |
| Test fixtures           | Tests build exactly the rows they need; no global fixtures shared across suites                                                                            |
| Safeguards              | Production migrations run as a release step (not on API boot) with a backup checkpoint; long locks avoided via `create index concurrently` where supported |
| Verification            | CI applies migrations to an empty database, replays them (must be a no-op), then resets and rebuilds                                                       |

---

## J. Analytics data strategy

| Layer              | Tables                                                                 | Freshness                           | Truth                           |
| ------------------ | ---------------------------------------------------------------------- | ----------------------------------- | ------------------------------- |
| Transactional      | `orders`, `order_items`, `payments`, `inventory_movements`, `expenses` | Immediate                           | **Authoritative**               |
| Derived summaries  | `daily_summaries`                                                      | Minutes (event-driven), rebuildable | Derived, never authoritative    |
| Frozen snapshots   | `reporting_snapshots`                                                  | On demand                           | Point-in-time copy, immutable   |
| Cached aggregates  | Redis keys, TTL ≤ 5 min                                                | Seconds                             | Cache only, always re-derivable |
| Materialised views | Post-M5 for heavy cross-branch comparisons                             | Refreshed on schedule               | Performance only                |

Rules: report queries read summaries; summaries are rebuilt from transactional tables (a mismatch is a
bug, fixed by rebuilding); AI answers read the same summaries and expose `dataSource` + `generatedAt`;
no derived table is ever manually edited, and no AI-produced figure is written back as financial truth.

---

## K. Retention and archival

| Data                                           | Hot retention                                     | Then                                                         |
| ---------------------------------------------- | ------------------------------------------------- | ------------------------------------------------------------ |
| `orders`, `order_items`, `payments`, `refunds` | 7 years (financial record)                        | Cold archive, still queryable for audits                     |
| `inventory_movements`                          | 3 years hot                                       | Monthly partitions detached to archive                       |
| `audit_logs`                                   | 2 years hot                                       | Archived, retained 7 years for security investigations       |
| `payment_webhook_events`                       | 1 year                                            | Purged (provider retains the source of truth)                |
| Customers and PII                              | Until deletion request or 24 months of inactivity | Anonymised (`email`/`phone` nulled, aggregate counters kept) |
| `ai_messages` / `ai_tool_executions`           | 12 months                                         | Purged; usage/cost records retained in aggregate             |
| `notifications`                                | 90 days                                           | Purged                                                       |
| `outbox_events` / `processed_events`           | 30 days after processing                          | Purged                                                       |
| Sessions / reset tokens                        | Until expiry                                      | Purged                                                       |

Deletion requests are honoured by anonymisation, not by deleting financial rows: an order must remain
accountable while no longer being attributable to a person.

---

## L. Implementation notes

1. **Order of creation** (the DDL above follows it): tenancy → identity → access → branches/employees →
   units/ingredients → catalogue → menus → pricing → tables/QR/sessions → cart → orders → kitchen →
   payments → POS → inventory → recipes → procurement → customers → reviews → analytics → AI → platform.
2. **Drizzle mapping**: one file per domain in `packages/database/src/schema/`, exporting table objects
   from the shared `app` schema. Custom SQL (RLS policies, generated columns, partial indexes) goes in
   generated-then-edited migrations.
3. **Seeds** to ship with the first migration: `units_of_measure` (mass/volume/count + conversions),
   `permissions` catalogue, system `roles` with their permissions, `subscription_plans`.
4. **First migration after this document** should create tenancy + identity + access only (M1 scope),
   with its RLS policies and isolation tests — not all 104 tables at once.
5. **Every subsequent schema change updates this document in the same pull request**; drift between the
   document and the migrations is a review blocker.

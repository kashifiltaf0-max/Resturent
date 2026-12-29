# Database conventions

Status: **active**. These conventions are the day-to-day rules for writing migrations;
[`../DATABASE_SCHEMA.md`](../DATABASE_SCHEMA.md) v1.0 is the authoritative data model (tables, columns,
indexes, policies, ledgers). This document explains _how_ to implement it consistently; where the two
conflict, the schema document wins and this file is corrected.

## Structure

- One PostgreSQL database per environment; one logical schema, `app`, for product tables.
- `public` stays reserved for extensions and tooling; Drizzle's migration bookkeeping lives in
  `drizzle`.
- Table names are plural `snake_case`; join tables are `<left>_<right>`.
- Every table has a surrogate `uuid` primary key with `DEFAULT gen_random_uuid()`.
- Foreign keys are explicit and indexed — no implicit relationships, no polymorphic columns without
  a check constraint and a lookup table.

## Tenancy

```sql
organization_id uuid not null references app.organizations (id)
branch_id       uuid not null references app.branches (id)   -- branch-scoped tables only
```

- Every tenant-owned table carries `organization_id`, even when it is reachable through a parent —
  it makes isolation enforceable in one place (RLS) instead of by join.
- Branch-scoped tables also carry `branch_id`, never derived at read time.
- Cross-tenant references are prevented by composite foreign keys
  `(organization_id, id)` where feasible.
- `app.current_organization_id()` reads `SET LOCAL app.organization_id`; RLS policies deny access
  when it is unset (fail closed).

## Types

| Data                        | Type                                                  | Why                                                   |
| --------------------------- | ----------------------------------------------------- | ----------------------------------------------------- |
| Money                       | `numeric(14, 4)`                                      | Exact decimal; never `float`/`double`                 |
| Quantity                    | `numeric(14, 6)`                                      | Supports grams and millilitres without rounding drift |
| Percentages (tax, discount) | `numeric(9, 6)`                                       | e.g. `0.160000` for 16%                               |
| Timestamps                  | `timestamptz`                                         | Time-zone aware, stored UTC                           |
| Durations                   | `interval` or integer seconds (documented per column) | Never a formatted string                              |
| Enums                       | Checked `text` or a lookup table                      | Native PG enums are painful to alter                  |
| Free-form attributes        | `jsonb`, sparingly                                    | With a documented shape and a validation path         |
| Soft delete                 | `deleted_at timestamptz`                              | Only where the domain needs restore/history           |

## Standard columns

```sql
id          uuid primary key default gen_random_uuid(),
created_at  timestamptz not null default now(),
updated_at  timestamptz not null default now(),   -- maintained by app.set_updated_at()
created_by  uuid references app.users (id),       -- where an actor matters
```

## History and immutability

- Financial and inventory records are **append-only**: corrections are new rows (adjustments,
  movements, refunds), never updates to posted values.
- Orders snapshot what was sold: product name, unit price, tax rate, modifiers. A later menu edit
  must not rewrite history.
- Recipes are versioned; a cost calculation references the version in force at the time.
- Deleting a posted financial row is forbidden, including "cleanup" scripts.

## Indexing

- Primary key, then every foreign key column.
- Composite indexes lead with the tenant/scope column:
  `(organization_id, branch_id, created_at desc)` for time-ordered operational queries.
- Partial indexes for hot subsets:
  `... where deleted_at is null`, `... where status in ('received','preparing')`.
- No index without a named query. No index on every column.
- High-volume tables (orders, order items, inventory movements, audit logs, AI messages) are
  partitioning candidates once volume justifies it — decided with measurements, not now.

## Migrations

- Append-only; a shipped migration is never edited.
- Name: `NNNN_short_description.sql` (Drizzle assigns the number).
- Every migration must be replayable from an empty database and safe to run twice where possible.
- Schema changes ship backwards-compatible: add → backfill → switch reads → drop later.
- Destructive changes require a written plan in the pull request (backup, verification, rollback).
- Seeds are reference data only (units, permissions, plans); demo records are created through the
  API so they obey the same rules as production data.

## Access

- The API connects with a role that can read/write `app` but cannot alter schema; migrations use a
  separate role. Neither is a superuser.
- Application code never uses `TRUNCATE`, `DROP` or `ALTER` outside migrations.
- Long-running reports run on a read replica or from derived tables, never as ad-hoc queries against
  transactional tables during service hours.

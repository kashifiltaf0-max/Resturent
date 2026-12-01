/**
 * Database schema — PostgreSQL, logical schema `app`.
 *
 * Status: FOUNDATION ONLY. No domain tables exist yet.
 *
 * Domain tables are intentionally absent until `docs/DATABASE_SCHEMA.md` is authored from
 * `docs/DATABASE_SCHEMA.brief.md` and reviewed. Writing tables before that document exists would
 * hard-code an unapproved model into migrations that later have to be rewritten — the exact
 * failure mode the PRD's "one source of truth" principle warns about.
 *
 * Conventions domain tables must follow once they land (docs/engineering/DATABASE_CONVENTIONS.md):
 *  - `organization_id uuid not null` on every tenant-owned table; `branch_id` where branch-scoped.
 *  - surrogate `uuid` primary keys (`gen_random_uuid()`), never sequential ids exposed over HTTP.
 *  - `created_at` / `updated_at` as `timestamptz not null default now()`.
 *  - money as `numeric(14, 4)`; quantities as `numeric(14, 6)`; never floating point.
 *  - soft deletion via `deleted_at timestamptz` on mutable catalogue tables only.
 */
import { pgSchema } from 'drizzle-orm/pg-core';

/** Logical schema holding all product tables. `public` stays free for extensions and tooling. */
export const appSchema = pgSchema('app');

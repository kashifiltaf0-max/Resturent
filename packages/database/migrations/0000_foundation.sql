-- Foundation migration: logical schema and shared database helpers.
--
-- Deliberately contains no product tables. Domain tables are generated from the Drizzle schema
-- after docs/DATABASE_SCHEMA.md is approved and reviewed.
--
-- Everything here is idempotent so the migration can be replayed against an existing database
-- during early development without manual cleanup.

CREATE SCHEMA IF NOT EXISTS app;
--> statement-breakpoint
COMMENT ON SCHEMA app IS
  'ServeMind product schema. Every table is tenant-owned via organization_id; branch-scoped tables also carry branch_id.';
--> statement-breakpoint

-- Keeps `updated_at` honest without relying on application code remembering to set it.
CREATE OR REPLACE FUNCTION app.set_updated_at()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;
--> statement-breakpoint
COMMENT ON FUNCTION app.set_updated_at() IS
  'BEFORE UPDATE trigger function: stamps updated_at with the transaction timestamp.';
--> statement-breakpoint

-- Reads the tenant bound to the current connection/transaction.
-- Row-Level Security policies use it instead of trusting a filter supplied by the caller.
-- The value is set per request with:  SET LOCAL app.organization_id = '<uuid>';
CREATE OR REPLACE FUNCTION app.current_organization_id()
RETURNS uuid
LANGUAGE sql
STABLE
AS $$
  SELECT nullif(current_setting('app.organization_id', true), '')::uuid
$$;
--> statement-breakpoint
COMMENT ON FUNCTION app.current_organization_id() IS
  'Tenant bound to the current session/transaction for Row-Level Security. NULL when unset, which denies access.';

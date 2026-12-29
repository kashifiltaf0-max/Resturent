import { sql } from 'drizzle-orm';

import type { Database, DatabaseHandle } from './client';

/**
 * Runs `fn` inside a transaction with the tenant bound for Row-Level Security.
 *
 * Everything inside the callback sees exactly one tenant: `app.current_organization_id()` returns
 * the bound id, and the RLS policies added in migration 0001 restrict every tenant table to it.
 * Passing `null` binds nothing, so policies deny access — that is the correct default for code that
 * has not established a tenant yet.
 *
 * Both settings are transaction-local, so neither can leak into the next request that reuses the
 * connection.
 *
 * **The role switch is the part that makes the policies real.** The connection authenticates as the
 * database owner, which is a superuser, and superusers bypass row-level security — the policies would
 * be decoration. Dropping to the unprivileged `app_api` role inside the transaction is what turns
 * "the query happens to filter by organization" into "the database refuses anything else". The
 * migrations grant `app_api` exactly the privileges the application is supposed to have, and revoke
 * the ones it is not (append-only history tables), so this is also the only layer that can catch a
 * missing permission.
 */
export async function withTenant<T>(
  handle: DatabaseHandle,
  organizationId: string | null,
  fn: (db: Database) => Promise<T>,
): Promise<T> {
  return handle.db.transaction(async (tx) => {
    await tx.execute(sql`select set_config('app.organization_id', ${organizationId ?? ''}, true)`);
    await tx.execute(sql`set local role app_api`);
    return fn(tx as unknown as Database);
  });
}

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
 * `set_config(..., true)` is transaction-local, so the binding cannot leak into the next request that
 * reuses the connection.
 */
export async function withTenant<T>(
  handle: DatabaseHandle,
  organizationId: string | null,
  fn: (db: Database) => Promise<T>,
): Promise<T> {
  return handle.db.transaction(async (tx) => {
    await tx.execute(sql`select set_config('app.organization_id', ${organizationId ?? ''}, true)`);
    return fn(tx as unknown as Database);
  });
}

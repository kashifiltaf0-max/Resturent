import type { SQL } from 'drizzle-orm';

import type { Database } from './client';

/**
 * Driver-agnostic row access.
 *
 * `postgres-js` resolves to a row *array* while PGlite resolves to `{ rows }`. Application code
 * must not care: always read results through this helper so switching drivers never changes
 * call sites, and so TypeScript sees one shape.
 */
export async function queryRows<TRow>(db: Database, statement: SQL): Promise<TRow[]> {
  const result = (await db.execute(statement)) as unknown;
  if (Array.isArray(result)) return result as TRow[];
  const withRows = result as { rows?: TRow[] };
  return withRows.rows ?? [];
}

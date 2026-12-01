import { sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { createDatabase, type DatabaseHandle } from '../src/client';
import { queryRows } from '../src/query';

describe('database foundation', () => {
  let handle: DatabaseHandle;

  beforeAll(async () => {
    handle = await createDatabase({
      driver: 'pglite',
      url: undefined,
      dataDir: ':memory:',
      maxConnections: 1,
      ssl: false,
    });
    await handle.migrate();
  });

  afterAll(async () => {
    await handle.close();
  });

  it('creates the app schema', async () => {
    const rows = await queryRows<{ schema_name: string }>(
      handle.db,
      sql`select schema_name from information_schema.schemata where schema_name = 'app'`,
    );
    expect(rows).toHaveLength(1);
  });

  it('exposes the shared trigger and tenant helper functions', async () => {
    const rows = await queryRows<{ routine_name: string }>(
      handle.db,
      sql`select routine_name from information_schema.routines
          where routine_schema = 'app' order by routine_name`,
    );
    expect(rows.map((row) => row.routine_name)).toEqual([
      'current_organization_id',
      'set_updated_at',
    ]);
  });

  it('denies tenant access when no organization is bound', async () => {
    const rows = await queryRows<{ organization_id: string | null }>(
      handle.db,
      sql`select app.current_organization_id() as organization_id`,
    );
    expect(rows[0]?.organization_id).toBeNull();
  });

  it('records migrations so replaying them is a no-op', async () => {
    await expect(handle.migrate()).resolves.toBeUndefined();
    const applied = await queryRows<{ count: string }>(
      handle.db,
      sql`select count(*)::text as count from drizzle.__drizzle_migrations`,
    );
    expect(applied[0]?.count).toBe('1');
  });

  it('answers ping for readiness checks', async () => {
    await expect(handle.ping()).resolves.toBeUndefined();
  });
});

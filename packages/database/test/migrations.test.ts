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
    // Foundation helpers (0000), the two cross-tenant lookups authentication needs (0002), and the
    // two guest-facing lookups that must run without a tenant bound (0004).
    expect(rows.map((row) => row.routine_name)).toEqual([
      'auth_memberships_for_user',
      'current_organization_id',
      'ensure_guest_session',
      'guest_order_lookup',
      'guest_table_context',
      'invitation_by_token',
      'published_menu_for_branch',
      'set_updated_at',
      'table_qr_by_token',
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
    // 0000 foundation, 0001 platform tables, 0002 auth lookups, 0003 catalogue/menu/floor,
    // 0004 public menu lookups, 0005 restaurant profile fields, 0006 guest ordering,
    // 0007 kitchen operations.
    expect(applied[0]?.count).toBe('9');
  });

  it('answers ping for readiness checks', async () => {
    await expect(handle.ping()).resolves.toBeUndefined();
  });
});

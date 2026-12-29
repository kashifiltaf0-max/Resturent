import { sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { createDatabase, type DatabaseHandle } from '../src/client';
import { queryRows } from '../src/query';
import { runSeeds } from '../src/seed';

/**
 * Pins the seeded access-control matrix.
 *
 * Permission grants are the whole of authorization: a role that quietly gains or loses a permission
 * changes who can edit prices. Counting them per role turns that into a failing test rather than a
 * discovery in production.
 */
describe('seeded access control', () => {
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
    await runSeeds(handle.db);
  }, 60_000);

  afterAll(async () => {
    await handle.close();
  });

  it('seeds the full permission catalogue once, idempotently', async () => {
    const before = await queryRows<{ count: string }>(
      handle.db,
      sql`select count(*)::text as count from app.permissions`,
    );
    expect(before[0]?.count).toBe('51');

    // Replaying seeds must not duplicate rows: they run on every deploy.
    await runSeeds(handle.db);
    const after = await queryRows<{ count: string }>(
      handle.db,
      sql`select count(*)::text as count from app.permissions`,
    );
    expect(after[0]?.count).toBe(before[0]?.count);
  });

  it('grants each system role exactly the permissions it is meant to have', async () => {
    const rows = await queryRows<{ code: string; granted: string }>(
      handle.db,
      sql`select r.code,
                 count(rp.id)::text as granted
            from app.roles r
            left join app.role_permissions rp on rp.role_id = r.id
           where r.is_system
           group by r.code
           order by r.code`,
    );

    expect(Object.fromEntries(rows.map((row) => [row.code, Number(row.granted)]))).toEqual({
      administrator: 48,
      manager: 40,
      owner: 51,
      staff: 21,
    });
  });

  it('keeps catalogue write permissions away from staff', async () => {
    const rows = await queryRows<{ code: string }>(
      handle.db,
      sql`select p.code
            from app.roles r
            join app.role_permissions rp on rp.role_id = r.id
            join app.permissions p on p.id = rp.permission_id
           where r.code = 'staff'
           order by p.code`,
    );
    const codes = rows.map((row) => row.code);

    // Staff take orders and read menus; they must not change what a dish costs.
    expect(codes).not.toContain('product.update');
    expect(codes).not.toContain('menu.publish');
    // Staff bump tickets; cancelling an order is a manager decision because money hangs off it.
    expect(codes).toContain('order.update_status');
    expect(codes).not.toContain('order.cancel');
    expect(codes).toContain('menu.read');

    // The kitchen is theirs to run; the refund decision is not.
    expect(codes).toContain('kitchen.read');
    expect(codes).toContain('kitchen.manage');
    expect(codes).toContain('order.modify');
    expect(codes).toContain('refund.request');
    expect(codes).not.toContain('refund.approve');
  });
});

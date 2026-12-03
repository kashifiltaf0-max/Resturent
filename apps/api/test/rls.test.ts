import { sql } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';

import { buildTestApp } from './helpers';
import { seedTenant } from './fixtures';

const TENANT_TABLES = [
  'organizations',
  'organization_settings',
  'restaurants',
  'branches',
  'memberships',
  'user_role_assignments',
  'invitations',
  'roles',
  'audit_logs',
  'outbox_events',
  // M2: catalogue, menus and the floor. Same policy, same expectation: a forgotten scope returns
  // zero rows rather than another tenant's data.
  'categories',
  'tax_rates',
  'products',
  'product_variants',
  'modifier_groups',
  'modifiers',
  'product_modifier_groups',
  'menus',
  'menu_categories',
  'menu_items',
  'menu_versions',
  'branch_product_overrides',
  'product_price_history',
  'branch_settings',
  'branch_operating_hours',
  'seating_areas',
  'dining_tables',
  'table_qr_codes',
  'assets',
  // M3: guest ordering. A guest has no account, but they are still bound to exactly one tenant for
  // the duration of their request — the table token decides which one.
  'dining_sessions',
  'orders',
  'order_items',
  'order_item_modifiers',
  'order_status_history',
  'reviews',
];

/**
 * These tests exercise Row-Level Security itself, not the API's filters: they switch to the
 * unprivileged `app_api` role that migration 0001 creates, which is the role production connects
 * with. The API's own scoping is covered by `tenancy.test.ts`.
 */
describe('row-level security', () => {
  it('enables and forces a policy on every tenant table', async () => {
    const { close, database } = await buildTestApp();
    try {
      const result = await database!.db.execute(sql`
        select c.relname as table_name, c.relrowsecurity as enabled, c.relforcerowsecurity as forced,
               (select count(*) from pg_policies p where p.schemaname = 'app' and p.tablename = c.relname) as policies
        from pg_class c
        join pg_namespace n on n.oid = c.relnamespace
        where n.nspname = 'app' and c.relkind = 'r'
      `);
      const rows = (
        Array.isArray(result) ? result : (result as { rows: unknown[] }).rows
      ) as Array<{
        table_name: string;
        enabled: boolean;
        forced: boolean;
        policies: string | number;
      }>;

      for (const table of TENANT_TABLES) {
        const row = rows.find((entry) => entry.table_name === table);
        expect(row, `${table} should exist`).toBeTruthy();
        expect(row!.enabled, `${table} should have RLS enabled`).toBe(true);
        expect(row!.forced, `${table} should force RLS`).toBe(true);
        expect(Number(row!.policies), `${table} should have a policy`).toBeGreaterThan(0);
      }

      // History tables must be append-only for the application role: a published menu, a price and
      // the trail of who moved an order are all evidence, and evidence that can be edited is not.
      const appendOnly = await database!.db.execute(sql`
        select table_name, privilege_type
        from information_schema.role_table_grants
        where grantee = 'app_api'
          and table_name in (
            'menu_versions', 'product_price_history', 'order_status_history', 'order_item_modifiers'
          )
          and privilege_type in ('UPDATE', 'DELETE')
      `);
      const forbidden = (
        Array.isArray(appendOnly) ? appendOnly : (appendOnly as { rows: unknown[] }).rows
      ) as unknown[];
      expect(forbidden, 'history tables must not be updatable by the app role').toHaveLength(0);

      // Identity tables are intentionally global: access to them is mediated by membership.
      for (const table of ['users', 'sessions', 'permissions']) {
        const row = rows.find((entry) => entry.table_name === table);
        expect(row!.enabled, `${table} should not be RLS-scoped`).toBe(false);
      }
    } finally {
      await close();
    }
  });

  it('shows a tenant only its own rows, and nothing when no tenant is bound', async () => {
    const { app, close, database } = await buildTestApp();
    try {
      const alpha = await seedTenant(app, 'Rls Alpha');
      const beta = await seedTenant(app, 'Rls Beta');
      void beta;

      await database!.db.execute(sql`set role app_api`);

      // Bound to Alpha: exactly one organization, and its branches only.
      await database!.db.execute(
        sql`select set_config('app.organization_id', ${alpha.organizationId}, false)`,
      );

      const bound = await database!.db.execute(sql`select name from app.organizations`);
      const boundRows = (
        Array.isArray(bound) ? bound : (bound as { rows: unknown[] }).rows
      ) as Array<{
        name: string;
      }>;
      expect(boundRows).toHaveLength(1);
      expect(boundRows[0]?.name).toBe('Rls Alpha');

      const branches = await database!.db.execute(sql`select code from app.branches order by code`);
      const branchRows = (
        Array.isArray(branches) ? branches : (branches as { rows: unknown[] }).rows
      ) as Array<{ code: string }>;
      expect(branchRows.map((row) => row.code)).toEqual(['MAIN', 'SECOND']);

      // No tenant bound: fail closed.
      await database!.db.execute(sql`select set_config('app.organization_id', '', false)`);
      const unbound = await database!.db.execute(sql`select name from app.organizations`);
      const unboundRows = (
        Array.isArray(unbound) ? unbound : (unbound as { rows: unknown[] }).rows
      ) as unknown[];
      expect(unboundRows).toHaveLength(0);

      // A write into another tenant is rejected by the policy's WITH CHECK clause.
      await database!.db.execute(
        sql`select set_config('app.organization_id', ${alpha.organizationId}, false)`,
      );
      await expect(
        database!.db.execute(
          sql`insert into app.restaurants (organization_id, name, slug) values (${'00000000-0000-0000-0000-0000000000ff'}::uuid, 'Smuggled', 'smuggled')`,
        ),
      ).rejects.toThrow();
    } finally {
      await database!.db.execute(sql`reset role`).catch(() => undefined);
      await close();
    }
  });

  it('makes the audit trail append-only for the application role', async () => {
    const { app, close, database } = await buildTestApp();
    try {
      const tenant = await seedTenant(app, 'Rls Audit');
      await database!.db.execute(sql`set role app_api`);
      await database!.db.execute(
        sql`select set_config('app.organization_id', ${tenant.organizationId}, false)`,
      );

      // 42501 = insufficient_privilege. Drizzle wraps driver errors, so the code is read from the
      // cause rather than from a message string.
      const expectDenied = async (statement: Promise<unknown>) => {
        const outcome = await statement.then(
          () => ({ failed: false, code: undefined as string | undefined }),
          (error: { code?: string; cause?: { code?: string } }) => ({
            failed: true,
            code: error.cause?.code ?? error.code,
          }),
        );
        expect(outcome.failed, 'the statement should have been rejected').toBe(true);
        expect(outcome.code).toBe('42501');
      };

      await expectDenied(database!.db.execute(sql`update app.audit_logs set action = 'tampered'`));
      await expectDenied(database!.db.execute(sql`delete from app.audit_logs`));
    } finally {
      await database!.db.execute(sql`reset role`).catch(() => undefined);
      await close();
    }
  });
});

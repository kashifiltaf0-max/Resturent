import { describe, expect, it } from 'vitest';

import { buildTestApp } from './helpers';
import { inviteMember, rolesFor, seedTenant } from './fixtures';

describe('audit trail', () => {
  it('records administrative actions in order, newest first', async () => {
    const { app, close } = await buildTestApp();
    try {
      const tenant = await seedTenant(app, 'Audit Group');
      const headers = { authorization: `Bearer ${tenant.owner.accessToken}` };

      await app.inject({
        method: 'PATCH',
        url: `/api/v1/organizations/${tenant.organizationId}`,
        headers,
        payload: { name: 'Audit Group Renamed' },
      });

      await app.inject({
        method: 'POST',
        url: `/api/v1/organizations/${tenant.organizationId}/restaurants`,
        headers,
        payload: { name: 'Second Venue' },
      });

      const roles = await rolesFor(app, tenant.owner, tenant.organizationId);
      await app.inject({
        method: 'POST',
        url: `/api/v1/organizations/${tenant.organizationId}/invitations`,
        headers,
        payload: { email: 'audited@example.test', roleId: roles['staff'] },
      });

      const response = await app.inject({
        method: 'GET',
        url: `/api/v1/organizations/${tenant.organizationId}/audit-logs`,
        headers,
      });

      expect(response.statusCode).toBe(200);
      const actions = response.json().data.map((entry: { action: string }) => entry.action);
      expect(actions).toEqual(
        expect.arrayContaining([
          'organization.created',
          'organization.updated',
          'restaurant.created',
          'member.invited',
        ]),
      );

      const newest = response.json().data[0];
      expect(newest.actorId).toBe(tenant.owner.userId);
      expect(newest.requestId).toBeTypeOf('string');
      // Newest first.
      const timestamps = response
        .json()
        .data.map((entry: { createdAt: string }) => entry.createdAt);
      expect([...timestamps].sort().reverse()).toEqual(timestamps);
    } finally {
      await close();
    }
  });

  it('keeps the audit trail away from roles that may not read it', async () => {
    const { app, close } = await buildTestApp();
    try {
      const tenant = await seedTenant(app, 'Audit Restricted');
      const staff = await inviteMember(app, tenant.owner, tenant.organizationId, {
        email: 'auditstaff@example.test',
        roleCode: 'staff',
      });

      const response = await app.inject({
        method: 'GET',
        url: `/api/v1/organizations/${tenant.organizationId}/audit-logs`,
        headers: { authorization: `Bearer ${staff.accessToken}` },
      });

      expect(response.statusCode).toBe(403);
    } finally {
      await close();
    }
  });

  it('records the actor and the before/after of an organization update', async () => {
    const { app, close, database } = await buildTestApp();
    try {
      const tenant = await seedTenant(app, 'Audit Detail');

      await app.inject({
        method: 'PATCH',
        url: `/api/v1/organizations/${tenant.organizationId}`,
        headers: { authorization: `Bearer ${tenant.owner.accessToken}` },
        payload: { name: 'Detail Renamed', baseCurrency: 'EUR' },
      });

      const rows = await database!.db.execute(
        // Read the row directly: the API projection intentionally omits the payloads.
        (await import('drizzle-orm')).sql`select action, before, after from app.audit_logs
             where action = 'organization.updated' limit 1`,
      );
      const data = (Array.isArray(rows) ? rows : (rows as { rows: unknown[] }).rows) as Array<{
        before: { name: string };
        after: { name: string };
      }>;

      expect(data[0]?.before.name).toBe('Audit Detail');
      expect(data[0]?.after.name).toBe('Detail Renamed');
    } finally {
      await close();
    }
  });
});

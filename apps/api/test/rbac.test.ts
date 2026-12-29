import { describe, expect, it } from 'vitest';

import { buildTestApp } from './helpers';
import { inviteMember, seedTenant } from './fixtures';

describe('role-based access control', () => {
  it('denies an action the caller has no permission for, and allows it for the owner', async () => {
    const { app, close } = await buildTestApp();
    try {
      const tenant = await seedTenant(app, 'Rbac Group');
      const staff = await inviteMember(app, tenant.owner, tenant.organizationId, {
        email: 'staff@example.test',
        roleCode: 'staff',
      });

      const staffCreates = await app.inject({
        method: 'POST',
        url: `/api/v1/organizations/${tenant.organizationId}/restaurants`,
        headers: { authorization: `Bearer ${staff.accessToken}` },
        payload: { name: 'Not Allowed' },
      });
      expect(staffCreates.statusCode).toBe(403);
      expect(staffCreates.json().error.code).toBe('FORBIDDEN');

      const ownerCreates = await app.inject({
        method: 'POST',
        url: `/api/v1/organizations/${tenant.organizationId}/restaurants`,
        headers: { authorization: `Bearer ${tenant.owner.accessToken}` },
        payload: { name: 'Allowed' },
      });
      expect(ownerCreates.statusCode).toBe(201);
    } finally {
      await close();
    }
  });

  it('gives a manager read access without granting management rights', async () => {
    const { app, close } = await buildTestApp();
    try {
      const tenant = await seedTenant(app, 'Manager Group');
      const manager = await inviteMember(app, tenant.owner, tenant.organizationId, {
        email: 'manager@example.test',
        roleCode: 'manager',
      });
      const headers = { authorization: `Bearer ${manager.accessToken}` };

      const members = await app.inject({
        method: 'GET',
        url: `/api/v1/organizations/${tenant.organizationId}/members`,
        headers,
      });
      expect(members.statusCode).toBe(200);
      expect(members.json().data.length).toBeGreaterThanOrEqual(2);

      const invite = await app.inject({
        method: 'POST',
        url: `/api/v1/organizations/${tenant.organizationId}/invitations`,
        headers,
        payload: { email: 'someone@example.test', roleId: crypto.randomUUID() },
      });
      expect(invite.statusCode).toBe(403);

      const audit = await app.inject({
        method: 'GET',
        url: `/api/v1/organizations/${tenant.organizationId}/audit-logs`,
        headers,
      });
      expect(audit.statusCode).toBe(200);
    } finally {
      await close();
    }
  });

  it('refuses every protected route without a token', async () => {
    const { app, close } = await buildTestApp();
    try {
      const routes: Array<{ method: 'GET' | 'PATCH'; url: string; payload?: object }> = [
        { method: 'GET', url: '/api/v1/auth/me' },
        { method: 'GET', url: '/api/v1/organizations' },
        { method: 'GET', url: '/api/v1/branches' },
        { method: 'GET', url: '/api/v1/permissions' },
        // A body is supplied so the request reaches the auth hook rather than failing validation.
        { method: 'PATCH', url: '/api/v1/users/me', payload: { fullName: 'Nobody' } },
      ];

      for (const route of routes) {
        const response = await app.inject(route);
        expect(response.statusCode, `${route.method} ${route.url}`).toBe(401);
      }
    } finally {
      await close();
    }
  });

  it('limits a branch-scoped member to their own branch', async () => {
    const { app, close } = await buildTestApp();
    try {
      const tenant = await seedTenant(app, 'Scoped Group');
      const scoped = await inviteMember(app, tenant.owner, tenant.organizationId, {
        email: 'scoped@example.test',
        roleCode: 'staff',
        branchId: tenant.branchA,
      });

      const headers = { authorization: `Bearer ${scoped.accessToken}` };

      const branches = await app.inject({ method: 'GET', url: '/api/v1/branches', headers });
      expect(branches.statusCode).toBe(200);
      expect(branches.json().data).toHaveLength(1);
      expect(branches.json().data[0].id).toBe(tenant.branchA);

      const own = await app.inject({
        method: 'GET',
        url: `/api/v1/branches/${tenant.branchA}`,
        headers,
      });
      expect(own.statusCode).toBe(200);

      const other = await app.inject({
        method: 'GET',
        url: `/api/v1/branches/${tenant.branchB}`,
        headers,
      });
      expect(other.statusCode).toBe(404);

      // The role is staff, so even their own branch is read-only.
      const edit = await app.inject({
        method: 'PATCH',
        url: `/api/v1/branches/${tenant.branchA}`,
        headers,
        payload: { name: 'Renamed by staff' },
      });
      expect(edit.statusCode).toBe(403);
    } finally {
      await close();
    }
  });

  it('does not let the owner be removed while they are the last one', async () => {
    const { app, close } = await buildTestApp();
    try {
      const tenant = await seedTenant(app, 'Owner Group');

      const members = await app.inject({
        method: 'GET',
        url: `/api/v1/organizations/${tenant.organizationId}/members`,
        headers: { authorization: `Bearer ${tenant.owner.accessToken}` },
      });
      const self = members
        .json()
        .data.find((member: { userId: string }) => member.userId === tenant.owner.userId);

      const remove = await app.inject({
        method: 'DELETE',
        url: `/api/v1/members/${self.membershipId}`,
        headers: { authorization: `Bearer ${tenant.owner.accessToken}` },
      });

      expect(remove.statusCode).toBe(409);
      expect(remove.json().error.message).toMatch(/cannot remove your own membership/i);
    } finally {
      await close();
    }
  });
});

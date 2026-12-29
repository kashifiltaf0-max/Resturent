import { describe, expect, it } from 'vitest';

import { buildTestApp } from './helpers';
import { inviteMember, PASSWORD, rolesFor, seedTenant } from './fixtures';

describe('memberships and invitations', () => {
  it('previews an invitation publicly, then joins the organization', async () => {
    const { app, close } = await buildTestApp();
    try {
      const tenant = await seedTenant(app, 'Invite Group');
      const roles = await rolesFor(app, tenant.owner, tenant.organizationId);

      const invite = await app.inject({
        method: 'POST',
        url: `/api/v1/organizations/${tenant.organizationId}/invitations`,
        headers: { authorization: `Bearer ${tenant.owner.accessToken}` },
        payload: { email: 'newhire@example.test', roleId: roles['manager'] },
      });

      expect(invite.statusCode).toBe(201);
      const invitation = invite.json().data[0];
      const token = new URL(invitation.acceptUrl).searchParams.get('token')!;

      // Public preview: works with no session at all.
      const preview = await app.inject({
        method: 'GET',
        url: `/api/v1/invitations/${token}`,
      });
      expect(preview.statusCode).toBe(200);
      expect(preview.json()).toMatchObject({
        organizationName: 'Invite Group',
        email: 'newhire@example.test',
        roleName: 'Manager',
        status: 'pending',
        requiresAccount: true,
      });

      const accept = await app.inject({
        method: 'POST',
        url: '/api/v1/auth/accept-invitation',
        headers: { 'x-client-type': 'api' },
        payload: { token, password: PASSWORD, fullName: 'New Hire' },
      });
      expect(accept.statusCode).toBe(200);
      expect(accept.json().activeOrganizationId).toBe(tenant.organizationId);
      expect(accept.json().roles).toContain('manager');

      // The member now appears in the team list, and the token cannot be used twice.
      const members = await app.inject({
        method: 'GET',
        url: `/api/v1/organizations/${tenant.organizationId}/members`,
        headers: { authorization: `Bearer ${tenant.owner.accessToken}` },
      });
      expect(
        members.json().data.some((m: { email: string }) => m.email === 'newhire@example.test'),
      ).toBe(true);

      const replay = await app.inject({
        method: 'POST',
        url: '/api/v1/auth/accept-invitation',
        payload: { token, password: PASSWORD },
      });
      expect(replay.statusCode).toBe(409);
    } finally {
      await close();
    }
  });

  it('rejects an unknown or expired invitation without leaking details', async () => {
    const { app, close } = await buildTestApp();
    try {
      const missing = await app.inject({
        method: 'POST',
        url: '/api/v1/auth/accept-invitation',
        payload: { token: 'x'.repeat(48), password: PASSWORD },
      });
      expect(missing.statusCode).toBe(404);

      const preview = await app.inject({
        method: 'GET',
        url: `/api/v1/invitations/${'y'.repeat(48)}`,
      });
      expect(preview.statusCode).toBe(404);
    } finally {
      await close();
    }
  });

  it('refuses to invite someone who is already a member', async () => {
    const { app, close } = await buildTestApp();
    try {
      const tenant = await seedTenant(app, 'Duplicate Group');
      const roles = await rolesFor(app, tenant.owner, tenant.organizationId);

      const response = await app.inject({
        method: 'POST',
        url: `/api/v1/organizations/${tenant.organizationId}/invitations`,
        headers: { authorization: `Bearer ${tenant.owner.accessToken}` },
        payload: { email: tenant.email, roleId: roles['staff'] },
      });

      expect(response.statusCode).toBe(409);
    } finally {
      await close();
    }
  });

  it('requires an existing account to prove its password before accepting', async () => {
    const { app, close } = await buildTestApp();
    try {
      const tenant = await seedTenant(app, 'Proof Group');
      const other = await seedTenant(app, 'Proof Other');
      const roles = await rolesFor(app, tenant.owner, tenant.organizationId);

      const invite = await app.inject({
        method: 'POST',
        url: `/api/v1/organizations/${tenant.organizationId}/invitations`,
        headers: { authorization: `Bearer ${tenant.owner.accessToken}` },
        payload: { email: other.email, roleId: roles['staff'] },
      });
      const token = new URL(invite.json().data[0].acceptUrl).searchParams.get('token')!;

      const wrongPassword = await app.inject({
        method: 'POST',
        url: '/api/v1/auth/accept-invitation',
        payload: { token, password: 'wrong-password-123' },
      });
      expect(wrongPassword.statusCode).toBe(401);

      const correct = await app.inject({
        method: 'POST',
        url: '/api/v1/auth/accept-invitation',
        headers: { 'x-client-type': 'api' },
        payload: { token, password: PASSWORD },
      });
      expect(correct.statusCode).toBe(200);
      expect(correct.json().organizations).toHaveLength(2);
    } finally {
      await close();
    }
  });

  it('grants and revokes a role, keeping at least one', async () => {
    const { app, close } = await buildTestApp();
    try {
      const tenant = await seedTenant(app, 'Role Group');
      const member = await inviteMember(app, tenant.owner, tenant.organizationId, {
        email: 'dualrole@example.test',
        roleCode: 'staff',
      });
      const roles = await rolesFor(app, tenant.owner, tenant.organizationId);

      const members = await app.inject({
        method: 'GET',
        url: `/api/v1/organizations/${tenant.organizationId}/members`,
        headers: { authorization: `Bearer ${tenant.owner.accessToken}` },
      });
      const row = members.json().data.find((m: { userId: string }) => m.userId === member.userId);

      const grant = await app.inject({
        method: 'POST',
        url: `/api/v1/members/${row.membershipId}/roles`,
        headers: { authorization: `Bearer ${tenant.owner.accessToken}` },
        payload: { roleId: roles['manager'] },
      });
      expect(grant.statusCode).toBe(200);

      const after = await app.inject({
        method: 'GET',
        url: `/api/v1/organizations/${tenant.organizationId}/members`,
        headers: { authorization: `Bearer ${tenant.owner.accessToken}` },
      });
      const updated = after.json().data.find((m: { userId: string }) => m.userId === member.userId);
      expect(updated.roles).toHaveLength(2);

      // Removing one of two roles is allowed; removing the last one is not.
      const revoke = await app.inject({
        method: 'DELETE',
        url: `/api/v1/members/${row.membershipId}/roles/${updated.roles[0].assignmentId}`,
        headers: { authorization: `Bearer ${tenant.owner.accessToken}` },
      });
      expect(revoke.statusCode).toBe(200);

      const refreshed = await app.inject({
        method: 'GET',
        url: `/api/v1/organizations/${tenant.organizationId}/members`,
        headers: { authorization: `Bearer ${tenant.owner.accessToken}` },
      });
      const remaining = refreshed
        .json()
        .data.find((m: { userId: string }) => m.userId === member.userId);

      const lastOne = await app.inject({
        method: 'DELETE',
        url: `/api/v1/members/${row.membershipId}/roles/${remaining.roles[0].assignmentId}`,
        headers: { authorization: `Bearer ${tenant.owner.accessToken}` },
      });
      expect(lastOne.statusCode).toBe(409);
    } finally {
      await close();
    }
  });
});

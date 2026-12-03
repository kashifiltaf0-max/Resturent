import { describe, expect, it } from 'vitest';

import { buildTestApp } from './helpers';
import {
  createBranch,
  createOrganization,
  createRestaurant,
  registerUser,
  seedTenant,
  switchTo,
} from './fixtures';

describe('tenant isolation', () => {
  it('never reveals another tenant’s organization, restaurants or branches', async () => {
    const { app, close } = await buildTestApp();
    try {
      const alpha = await seedTenant(app, 'Alpha Group');
      const beta = await seedTenant(app, 'Beta Group');

      const auth = { authorization: `Bearer ${alpha.owner.accessToken}` };

      const foreignOrg = await app.inject({
        method: 'GET',
        url: `/api/v1/organizations/${beta.organizationId}`,
        headers: auth,
      });
      // 404, not 403: confirming the organization exists is itself a leak.
      expect(foreignOrg.statusCode).toBe(404);

      const foreignRestaurants = await app.inject({
        method: 'GET',
        url: `/api/v1/organizations/${beta.organizationId}/restaurants`,
        headers: auth,
      });
      expect(foreignRestaurants.statusCode).toBe(404);

      const foreignRestaurant = await app.inject({
        method: 'GET',
        url: `/api/v1/restaurants/${beta.restaurantId}`,
        headers: auth,
      });
      expect(foreignRestaurant.statusCode).toBe(404);

      const foreignBranch = await app.inject({
        method: 'GET',
        url: `/api/v1/branches/${beta.branchA}`,
        headers: auth,
      });
      expect(foreignBranch.statusCode).toBe(404);

      const foreignMembers = await app.inject({
        method: 'GET',
        url: `/api/v1/organizations/${beta.organizationId}/members`,
        headers: auth,
      });
      expect(foreignMembers.statusCode).toBe(404);

      const foreignPatch = await app.inject({
        method: 'PATCH',
        url: `/api/v1/organizations/${beta.organizationId}`,
        headers: auth,
        payload: { name: 'Hijacked' },
      });
      expect(foreignPatch.statusCode).toBe(404);

      const foreignAudit = await app.inject({
        method: 'GET',
        url: `/api/v1/organizations/${beta.organizationId}/audit-logs`,
        headers: auth,
      });
      expect(foreignAudit.statusCode).toBe(404);
    } finally {
      await close();
    }
  });

  it('lists only the caller’s own tenants and their contents', async () => {
    const { app, close } = await buildTestApp();
    try {
      const alpha = await seedTenant(app, 'Solo Group');

      const organizations = await app.inject({
        method: 'GET',
        url: '/api/v1/organizations',
        headers: { authorization: `Bearer ${alpha.owner.accessToken}` },
      });
      expect(organizations.statusCode).toBe(200);
      const rows = organizations.json().data;
      expect(rows).toHaveLength(1);
      expect(rows[0].organizationId).toBe(alpha.organizationId);

      const restaurants = await app.inject({
        method: 'GET',
        url: `/api/v1/organizations/${alpha.organizationId}/restaurants`,
        headers: { authorization: `Bearer ${alpha.owner.accessToken}` },
      });
      expect(restaurants.json().data).toHaveLength(1);
      expect(restaurants.json().data[0].branchCount).toBe(2);

      const branches = await app.inject({
        method: 'GET',
        url: '/api/v1/branches',
        headers: { authorization: `Bearer ${alpha.owner.accessToken}` },
      });
      expect(
        branches
          .json()
          .data.map((b: { code: string }) => b.code)
          .sort(),
      ).toEqual(['MAIN', 'SECOND']);
    } finally {
      await close();
    }
  });

  it('scopes unique codes per organization, not globally', async () => {
    const { app, close } = await buildTestApp();
    try {
      const alpha = await seedTenant(app, 'Code Alpha');

      // A second tenant built explicitly, so it starts with no branches of its own.
      const betaOwner = await registerUser(app, 'code-beta@example.test');
      const betaOrg = await createOrganization(app, betaOwner, 'Code Beta');
      const betaSession = await switchTo(app, betaOwner, betaOrg.organizationId);
      const betaRestaurant = await createRestaurant(app, betaSession, betaOrg.organizationId);

      // Both tenants may use MAIN: the constraint is (organization_id, code).
      const duplicateWithinTenant = await app.inject({
        method: 'POST',
        url: `/api/v1/restaurants/${alpha.restaurantId}/branches`,
        headers: { authorization: `Bearer ${alpha.owner.accessToken}` },
        payload: { name: 'Duplicate', code: 'MAIN' },
      });
      expect(duplicateWithinTenant.statusCode).toBe(409);

      const sameInOtherTenant = await createBranch(
        app,
        betaSession,
        betaRestaurant.restaurantId,
        'MAIN',
        'Beta Main',
      );
      expect(sameInOtherTenant.branchId).toBeTruthy();
    } finally {
      await close();
    }
  });

  it('rejects a branch created under a restaurant from another tenant', async () => {
    const { app, close } = await buildTestApp();
    try {
      const alpha = await seedTenant(app, 'Owner Alpha');
      const beta = await seedTenant(app, 'Owner Beta');

      const response = await app.inject({
        method: 'POST',
        url: `/api/v1/restaurants/${beta.restaurantId}/branches`,
        headers: { authorization: `Bearer ${alpha.owner.accessToken}` },
        payload: { name: 'Injected', code: 'EVIL' },
      });

      expect(response.statusCode).toBe(404);
    } finally {
      await close();
    }
  });

  it('keeps tokens bound to the organization they were issued for', async () => {
    const { app, close } = await buildTestApp();
    try {
      const alpha = await seedTenant(app, 'Bound Alpha');
      const beta = await seedTenant(app, 'Bound Beta');

      // Beta's token must not open Alpha's organization even though both tokens are valid JWTs.
      const response = await app.inject({
        method: 'GET',
        url: `/api/v1/organizations/${alpha.organizationId}/restaurants`,
        headers: { authorization: `Bearer ${beta.owner.accessToken}` },
      });
      expect(response.statusCode).toBe(404);
    } finally {
      await close();
    }
  });

  it('refuses a second organization with the same address', async () => {
    const { app, close } = await buildTestApp();
    try {
      const owner = await registerUser(app, `slug-clash-${Date.now()}@example.test`);
      const auth = { authorization: `Bearer ${owner.accessToken}` };

      const first = await app.inject({
        method: 'POST',
        url: '/api/v1/organizations',
        headers: auth,
        payload: { name: 'Ember Group' },
      });
      expect(first.statusCode).toBe(201);

      const second = await app.inject({
        method: 'POST',
        url: '/api/v1/organizations',
        headers: auth,
        payload: { name: 'Ember Group' },
      });
      // A duplicate is a conflict the caller can fix, not a server error.
      expect(second.statusCode).toBe(409);
      expect(second.json().error.message).toContain('already taken');
    } finally {
      await close();
    }
  });
});

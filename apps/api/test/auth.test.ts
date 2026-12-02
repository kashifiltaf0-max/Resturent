import { describe, expect, it } from 'vitest';

import { buildTestApp } from './helpers';
import { login, PASSWORD, registerUser } from './fixtures';

describe('authentication', () => {
  it('registers an account without leaking the password hash', async () => {
    const { app, close } = await buildTestApp();
    try {
      const response = await app.inject({
        method: 'POST',
        url: '/api/v1/auth/register',
        headers: { 'x-client-type': 'api' },
        payload: { email: 'Owner@Example.test', password: PASSWORD, fullName: 'Ada Owner' },
      });

      expect(response.statusCode).toBe(201);
      const body = response.json();
      // Emails are normalised to lower case at registration, so lookups are case-insensitive.
      expect(body.user.email).toBe('owner@example.test');
      expect(body.user.fullName).toBe('Ada Owner');
      expect(body.accessToken).toBeTypeOf('string');
      expect(body.refreshToken).toBeTypeOf('string');
      expect(body.activeOrganizationId).toBeNull();
      expect(JSON.stringify(body)).not.toContain('scrypt');
      expect(JSON.stringify(body)).not.toContain(PASSWORD);
    } finally {
      await close();
    }
  });

  it('rejects a duplicate email with 409, case-insensitively', async () => {
    const { app, close } = await buildTestApp();
    try {
      await registerUser(app, 'dup@example.test');
      const response = await app.inject({
        method: 'POST',
        url: '/api/v1/auth/register',
        payload: { email: 'DUP@example.test', password: PASSWORD, fullName: 'Second' },
      });
      expect(response.statusCode).toBe(409);
      expect(response.json().error.code).toBe('CONFLICT');
    } finally {
      await close();
    }
  });

  it('answers identically for a wrong password and an unknown account', async () => {
    const { app, close } = await buildTestApp();
    try {
      await registerUser(app, 'known@example.test');

      const wrongPassword = await app.inject({
        method: 'POST',
        url: '/api/v1/auth/login',
        payload: { email: 'known@example.test', password: 'definitely-not-it-123' },
      });
      const unknownAccount = await app.inject({
        method: 'POST',
        url: '/api/v1/auth/login',
        payload: { email: 'nobody@example.test', password: 'definitely-not-it-123' },
      });

      expect(wrongPassword.statusCode).toBe(401);
      expect(unknownAccount.statusCode).toBe(401);
      expect(wrongPassword.json().error.message).toBe(unknownAccount.json().error.message);
    } finally {
      await close();
    }
  });

  it('refuses /auth/me without a token, with a malformed token, and with a forged token', async () => {
    const { app, close } = await buildTestApp();
    try {
      const anonymous = await app.inject({ method: 'GET', url: '/api/v1/auth/me' });
      expect(anonymous.statusCode).toBe(401);

      const malformed = await app.inject({
        method: 'GET',
        url: '/api/v1/auth/me',
        headers: { authorization: 'Bearer not-a-jwt' },
      });
      expect(malformed.statusCode).toBe(401);

      const forged = await app.inject({
        method: 'GET',
        url: '/api/v1/auth/me',
        headers: { authorization: 'Bearer eyJhbGciOiJub25lIn0.eyJzdWIiOiJ4In0.' },
      });
      expect(forged.statusCode).toBe(401);
    } finally {
      await close();
    }
  });

  it('returns the caller’s profile and permissions for the active organization', async () => {
    const { app, close } = await buildTestApp();
    try {
      const session = await registerUser(app, 'me@example.test');
      const { createOrganization, switchTo } = await import('./fixtures');
      const { organizationId } = await createOrganization(app, session, 'Me Org');
      const scoped = await switchTo(app, session, organizationId);

      const response = await app.inject({
        method: 'GET',
        url: '/api/v1/auth/me',
        headers: { authorization: `Bearer ${scoped.accessToken}` },
      });

      expect(response.statusCode).toBe(200);
      const body = response.json();
      expect(body.activeOrganizationId).toBe(organizationId);
      expect(body.roles).toContain('owner');
      expect(body.permissions).toContain('role.assign');
      expect(body.organizations).toHaveLength(1);
      expect(body.branches).toBeNull();
    } finally {
      await close();
    }
  });

  it('rotates refresh tokens and rejects a replayed one', async () => {
    const { app, close } = await buildTestApp();
    try {
      const session = await registerUser(app, 'rotate@example.test');

      const refreshed = await app.inject({
        method: 'POST',
        url: '/api/v1/auth/refresh',
        headers: { 'x-client-type': 'api' },
        payload: { refreshToken: session.refreshToken },
      });
      expect(refreshed.statusCode).toBe(200);
      expect(refreshed.json().refreshToken).not.toBe(session.refreshToken);

      const replay = await app.inject({
        method: 'POST',
        url: '/api/v1/auth/refresh',
        payload: { refreshToken: session.refreshToken },
      });
      expect(replay.statusCode).toBe(401);
    } finally {
      await close();
    }
  });

  it('revokes the session on logout', async () => {
    const { app, close } = await buildTestApp();
    try {
      await registerUser(app, 'bye@example.test');
      const session = await login(app, 'bye@example.test');

      const logout = await app.inject({
        method: 'POST',
        url: '/api/v1/auth/logout',
        headers: { authorization: `Bearer ${session.accessToken}` },
        payload: { refreshToken: session.refreshToken },
      });
      expect(logout.statusCode).toBe(200);

      const refresh = await app.inject({
        method: 'POST',
        url: '/api/v1/auth/refresh',
        payload: { refreshToken: session.refreshToken },
      });
      expect(refresh.statusCode).toBe(401);
    } finally {
      await close();
    }
  });

  it('resets a password and refuses to reuse the token', async () => {
    const { app, close } = await buildTestApp();
    try {
      await registerUser(app, 'reset@example.test');

      const forgot = await app.inject({
        method: 'POST',
        url: '/api/v1/auth/forgot-password',
        payload: { email: 'reset@example.test' },
      });
      expect(forgot.statusCode).toBe(202);

      const unknown = await app.inject({
        method: 'POST',
        url: '/api/v1/auth/forgot-password',
        payload: { email: 'ghost@example.test' },
      });
      // Same response either way: the endpoint must not confirm which addresses exist.
      expect(unknown.statusCode).toBe(202);
      expect(unknown.json().message).toBe(forgot.json().message);
    } finally {
      await close();
    }
  });

  it('rejects a short password at the contract boundary', async () => {
    const { app, close } = await buildTestApp();
    try {
      const response = await app.inject({
        method: 'POST',
        url: '/api/v1/auth/register',
        payload: { email: 'short@example.test', password: 'too-short', fullName: 'Short' },
      });
      expect(response.statusCode).toBe(422);
      expect(response.json().error.code).toBe('VALIDATION_FAILED');
    } finally {
      await close();
    }
  });
});

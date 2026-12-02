import { describe, expect, it } from 'vitest';

import { buildTestApp, testConfig } from './helpers';

describe('operational endpoints', () => {
  it('reports liveness without touching the database', async () => {
    const { app, close } = await buildTestApp({ database: null });
    try {
      const response = await app.inject({ method: 'GET', url: '/health' });
      expect(response.statusCode).toBe(200);
      expect(response.json()).toMatchObject({
        status: 'ok',
        service: 'serve-mind-api',
        environment: 'test',
      });
    } finally {
      await close();
    }
  });

  it('reports readiness ok when the database answers', async () => {
    const { app, close } = await buildTestApp();
    try {
      const response = await app.inject({ method: 'GET', url: '/health/ready' });
      expect(response.statusCode).toBe(200);
      const body = response.json();
      expect(body.status).toBe('ok');
      expect(body.checks[0]).toMatchObject({ name: 'postgres', status: 'ok' });
      expect(typeof body.checks[0].latencyMs).toBe('number');
    } finally {
      await close();
    }
  });

  it('returns 503 from readiness when the database is not configured', async () => {
    const { app, close } = await buildTestApp({ database: null });
    try {
      const response = await app.inject({ method: 'GET', url: '/health/ready' });
      expect(response.statusCode).toBe(503);
      expect(response.json().status).toBe('error');
    } finally {
      await close();
    }
  });

  it('echoes a caller-supplied request id for log correlation', async () => {
    const { app, close } = await buildTestApp({ database: null });
    try {
      const response = await app.inject({
        method: 'GET',
        url: '/health',
        headers: { 'x-request-id': 'test-correlation-id' },
      });
      expect(response.headers['x-request-id']).toBe('test-correlation-id');
    } finally {
      await close();
    }
  });

  it('describes itself at the API root', async () => {
    const { app, close } = await buildTestApp({ database: null, configOverrides: {} });
    try {
      const response = await app.inject({ method: 'GET', url: '/' });
      expect(response.statusCode).toBe(200);
      expect(response.json()).toMatchObject({ apiPrefix: '/api/v1' });
    } finally {
      await close();
    }
  });

  it('keeps business routes versioned', async () => {
    const { app, close } = await buildTestApp({ database: null });
    try {
      const response = await app.inject({ method: 'GET', url: '/api/v1/' });
      expect(response.statusCode).toBe(200);
      // The index lists the modules that are actually mounted, so it cannot drift from reality.
      expect(response.json().version).toBe('v1');
      expect(response.json().modules).toEqual(
        expect.arrayContaining(['auth', 'organizations', 'restaurants', 'branches', 'roles']),
      );
    } finally {
      await close();
    }
  });

  it('starts with the documented default port', () => {
    expect(testConfig().port).toBe(4000);
  });
});

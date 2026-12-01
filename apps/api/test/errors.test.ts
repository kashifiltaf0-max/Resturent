import type { FastifyInstance } from 'fastify';
import { describe, expect, it } from 'vitest';

import { AppError } from '../src/platform/errors/app-error';
import { buildTestApp } from './helpers';

function throwingRoutes() {
  return (app: FastifyInstance): void => {
    app.get('/__test/app-error', async () => {
      throw AppError.conflict('Table 12 is already occupied.');
    });
    app.get('/__test/validation', async () => {
      throw AppError.validation('Quantity must be greater than zero.', [
        { path: 'items[0].quantity', message: 'Must be greater than zero.' },
      ]);
    });
    app.get('/__test/crash', async () => {
      throw new Error('database password is hunter2 — this must never reach the client');
    });
  };
}

describe('error contract', () => {
  it('returns the standard envelope for unknown routes', async () => {
    const { app, close } = await buildTestApp({ database: null });
    try {
      const response = await app.inject({ method: 'GET', url: '/nope' });
      expect(response.statusCode).toBe(404);
      const body = response.json();
      expect(body.error.code).toBe('NOT_FOUND');
      expect(body.error.requestId).toBeTruthy();
      expect(new Date(body.error.timestamp).toString()).not.toBe('Invalid Date');
    } finally {
      await close();
    }
  });

  it('maps AppError onto its status and code', async () => {
    const { app, close } = await buildTestApp({ database: null, extraRoutes: throwingRoutes() });
    try {
      const response = await app.inject({ method: 'GET', url: '/__test/app-error' });
      expect(response.statusCode).toBe(409);
      expect(response.json().error).toMatchObject({
        code: 'CONFLICT',
        message: 'Table 12 is already occupied.',
      });
    } finally {
      await close();
    }
  });

  it('carries field-level details for validation failures', async () => {
    const { app, close } = await buildTestApp({ database: null, extraRoutes: throwingRoutes() });
    try {
      const response = await app.inject({ method: 'GET', url: '/__test/validation' });
      expect(response.statusCode).toBe(422);
      expect(response.json().error.details).toEqual([
        { path: 'items[0].quantity', message: 'Must be greater than zero.' },
      ]);
    } finally {
      await close();
    }
  });

  it('never leaks internal error text on a crash', async () => {
    const { app, close } = await buildTestApp({ database: null, extraRoutes: throwingRoutes() });
    try {
      const response = await app.inject({ method: 'GET', url: '/__test/crash' });
      expect(response.statusCode).toBe(500);
      const body = response.json();
      expect(body.error.code).toBe('INTERNAL_ERROR');
      expect(JSON.stringify(body)).not.toContain('hunter2');
      expect(JSON.stringify(body)).not.toContain('stack');
    } finally {
      await close();
    }
  });
});

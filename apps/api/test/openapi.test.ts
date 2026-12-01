import { describe, expect, it } from 'vitest';

import { buildTestApp } from './helpers';

describe('OpenAPI document', () => {
  it('is generated from route schemas and documents the error envelope', async () => {
    const { app, close } = await buildTestApp({ database: null });
    try {
      await app.ready();
      const document = app.swagger() as {
        openapi: string;
        paths: Record<string, unknown>;
        info: { title: string };
      };

      expect(document.info.title).toBe('ServeMind API');
      expect(Object.keys(document.paths)).toEqual(
        expect.arrayContaining(['/health', '/health/ready', '/', '/api/v1/']),
      );

      const readiness = document.paths['/health/ready'] as Record<string, { responses: object }>;
      expect(Object.keys(readiness['get']!.responses)).toEqual(
        expect.arrayContaining(['200', '503']),
      );
    } finally {
      await close();
    }
  });
});

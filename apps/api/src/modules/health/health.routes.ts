import {
  LivenessResponse,
  ReadinessResponseSchema,
  type DependencyCheck,
  type ReadinessResponse,
} from '@restaurant-os/contracts';
import type { FastifyInstance } from 'fastify';
import type { TypeBoxTypeProvider } from '@fastify/type-provider-typebox';

import type { AppConfig } from '../../platform/config/env';

const startedAt = Date.now();

/**
 * Operational endpoints — not product features.
 *
 * `/health` is liveness only: it must stay cheap and never touch the database, because a restart
 * loop triggered by a slow query is far worse than a slow query.
 * `/health/ready` answers "should this instance receive traffic?" and does check dependencies.
 */
export async function healthRoutes(app: FastifyInstance, config: AppConfig): Promise<void> {
  const server = app.withTypeProvider<TypeBoxTypeProvider>();

  server.get(
    '/health',
    {
      schema: {
        tags: ['Operations'],
        summary: 'Liveness probe',
        description: 'Process is running and able to answer HTTP. Does not check dependencies.',
        response: { 200: LivenessResponse },
      },
    },
    async () => ({
      status: 'ok' as const,
      service: config.serviceName,
      version: config.version,
      environment: config.env,
      uptimeSeconds: Math.round((Date.now() - startedAt) / 1000),
      timestamp: new Date().toISOString(),
    }),
  );

  server.get(
    '/health/ready',
    {
      schema: {
        tags: ['Operations'],
        summary: 'Readiness probe',
        description:
          'Verifies hard dependencies. Returns 503 while any dependency is down so load balancers stop routing here.',
        response: { 200: ReadinessResponseSchema, 503: ReadinessResponseSchema },
      },
    },
    async (_request, reply) => {
      const checks: DependencyCheck[] = [];

      if (!app.database) {
        checks.push({ name: 'postgres', status: 'error', detail: 'Database is not configured.' });
      } else {
        const started = performance.now();
        try {
          await app.database.ping();
          checks.push({
            name: 'postgres',
            status: 'ok',
            latencyMs: Math.round((performance.now() - started) * 100) / 100,
          });
        } catch {
          // The reason is logged by the driver; the probe only needs to say it is down.
          checks.push({ name: 'postgres', status: 'error', detail: 'Connection check failed.' });
        }
      }

      const payload: ReadinessResponse = {
        status: checks.every((check) => check.status === 'ok') ? 'ok' : 'error',
        checks,
        timestamp: new Date().toISOString(),
      };

      return reply.code(payload.status === 'ok' ? 200 : 503).send(payload);
    },
  );
}

import cors from '@fastify/cors';
import type { TypeBoxTypeProvider } from '@fastify/type-provider-typebox';
import type { Ajv } from 'ajv';
import addFormats from 'ajv-formats';
import { API_PREFIX } from '@restaurant-os/contracts';
import type { DatabaseHandle } from '@restaurant-os/database';
import Fastify, { type FastifyBaseLogger, type FastifyInstance } from 'fastify';

import { healthRoutes } from './modules/health/health.routes';
import { loadConfig, type AppConfig } from './platform/config/env';
import { registerDatabase } from './platform/db/plugin';
import { registerErrorHandler } from './platform/errors/error-handler';
import { createLogger } from './platform/logging/logger';
import { registerOpenApi } from './platform/openapi/plugin';

/**
 * Teaches Ajv the JSON-Schema formats our contracts use (`uuid`, `date-time`). Without this, Ajv
 * ignores unknown formats and a malformed id reaches the handler.
 */
function registerJsonSchemaFormats(ajv: Ajv): Ajv {
  return addFormats(ajv) as Ajv;
}

export interface BuildAppOptions {
  /** Pre-resolved configuration. Defaults to parsing `process.env`. */
  config?: AppConfig;
  /** Database handle. `null` builds a DB-less instance for OpenAPI export and tests. */
  database?: DatabaseHandle | null;
  /** Test-only hook for registering routes that must not exist in production. */
  extraRoutes?: (app: FastifyInstance) => void | Promise<void>;
}

/**
 * Composition root.
 *
 * The API is a modular monolith: one process, one database, explicit module folders under
 * `src/modules`. Each module owns its tables and exposes routes plus (later) a service interface;
 * modules talk through those interfaces or domain events, never by reading each other's tables.
 * Splitting into services is a deployment decision we have deliberately not made yet.
 */
export async function buildApp(options: BuildAppOptions = {}): Promise<FastifyInstance> {
  const config = options.config ?? loadConfig();
  const logger = createLogger(config);

  const app = Fastify({
    // Pino is structurally compatible with Fastify's logger contract; the cast keeps plugin
    // overloads typed against `FastifyBaseLogger` while we retain our configured instance.
    loggerInstance: logger as FastifyBaseLogger,
    trustProxy: true,
    bodyLimit: 1024 * 1024,
    // JSON-Schema formats (`uuid`, `date-time`) are used by request contracts; register them so
    // Ajv validates them instead of ignoring unknown formats.
    ajv: { plugins: [registerJsonSchemaFormats] },
    // Correlate client reports with server logs: reuse an inbound id when present.
    genReqId: (request) => {
      const incoming = request.headers['x-request-id'];
      return typeof incoming === 'string' && incoming.length > 0 && incoming.length <= 128
        ? incoming
        : crypto.randomUUID();
    },
  }).withTypeProvider<TypeBoxTypeProvider>();

  registerErrorHandler(app);

  // Surface the correlation id to clients and proxies; it is the join key with server logs.
  app.addHook('onSend', async (request, reply, payload) => {
    void reply.header('x-request-id', request.id);
    return payload;
  });
  registerDatabase(app, options.database ?? null);

  await app.register(cors, {
    origin: config.isProduction ? config.corsOrigins : true,
    credentials: true,
    exposedHeaders: ['x-request-id'],
  });

  await registerOpenApi(app, config);

  // Operational endpoints stay outside the version prefix.
  await app.register(async (instance) => healthRoutes(instance, config));

  // Service identity at the root, so a bare request to the API explains what it is.
  app.get(
    '/',
    {
      schema: {
        tags: ['Platform'],
        summary: 'Service metadata',
        response: {
          200: {
            type: 'object',
            properties: {
              service: { type: 'string' },
              version: { type: 'string' },
              environment: { type: 'string' },
              apiPrefix: { type: 'string' },
              documentation: { type: 'string' },
            },
            required: ['service', 'version', 'environment', 'apiPrefix'],
          },
        },
      },
    },
    async () => ({
      service: config.serviceName,
      version: config.version,
      environment: config.env,
      apiPrefix: API_PREFIX,
      ...(config.docsEnabled ? { documentation: '/docs' } : {}),
      // Business modules are registered here as they are built (M1: identity, organizations, RBAC).
    }),
  );

  await app.register(
    async (versioned) => {
      // Versioned business routes land here. The plugin is intentionally empty in the foundation
      // phase — see docs/planning/IMPLEMENTATION_TRACKER.md for what arrives in M1.
      versioned.get(
        '/',
        {
          schema: {
            tags: ['Platform'],
            summary: 'API index',
            response: {
              200: {
                type: 'object',
                properties: {
                  version: { type: 'string' },
                  modules: { type: 'array', items: { type: 'string' } },
                },
                required: ['version', 'modules'],
              },
            },
          },
        },
        async () => ({ version: API_PREFIX.replace('/api/', ''), modules: [] }),
      );
    },
    { prefix: API_PREFIX },
  );

  if (options.extraRoutes) await options.extraRoutes(app);

  return app;
}

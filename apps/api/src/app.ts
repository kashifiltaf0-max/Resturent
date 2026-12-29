import cookie from '@fastify/cookie';
import cors from '@fastify/cors';
import type { TypeBoxTypeProvider } from '@fastify/type-provider-typebox';
import type { Ajv } from 'ajv';
import addFormats from 'ajv-formats';
import { API_PREFIX } from '@restaurant-os/contracts';
import type { DatabaseHandle } from '@restaurant-os/database';
import Fastify, { type FastifyBaseLogger, type FastifyInstance } from 'fastify';

import { assetRoutes } from './modules/assets/assets.routes';
import { auditRoutes } from './modules/audit/audit.routes';
import { authRoutes } from './modules/auth/auth.routes';
import { branchRoutes } from './modules/branches/branches.routes';
import { catalogRoutes } from './modules/catalog/catalog.routes';
import { floorRoutes } from './modules/floor/floor.routes';
import { healthRoutes } from './modules/health/health.routes';
import { memberRoutes } from './modules/members/members.routes';
import { menuRoutes } from './modules/menus/menus.routes';
import { publicRoutes } from './modules/menus/public.routes';
import { guestOrderRoutes } from './modules/orders/guest.routes';
import { orderRoutes } from './modules/orders/orders.routes';
import { operationsRoutes } from './modules/operations/operations.routes';
import { paymentsRoutes } from './modules/payments/payments.routes';
import { organizationRoutes } from './modules/organizations/organizations.routes';
import { restaurantRoutes } from './modules/restaurants/restaurants.routes';
import { roleRoutes } from './modules/roles/roles.routes';
import { userRoutes } from './modules/users/users.routes';
import { loadConfig, type AppConfig } from './platform/config/env';
import { registerDatabase } from './platform/db/plugin';
import { registerAuthContext } from './platform/http/context';
import { registerErrorHandler } from './platform/errors/error-handler';
import { createLogger } from './platform/logging/logger';
import { registerOpenApi } from './platform/openapi/plugin';

/**
 * Teaches Ajv the JSON-Schema formats our contracts use (`uuid`, `date-time`). Without this, Ajv
 * ignores unknown formats and a malformed id reaches the handler.
 */
function registerJsonSchemaFormats(ajv: Ajv): Ajv {
  // `keywords: false` registers only the formats. The `formatMinimum`/`formatMaximum` keywords are
  // Fastify's own ajv-formats instance to add; registering them twice throws at route build time.
  return addFormats(ajv, { keywords: false }) as Ajv;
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

  // Modules read configuration from the instance rather than calling `loadConfig` again.
  app.decorate('config', config);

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

  await app.register(cookie, { hook: 'onRequest' });
  registerAuthContext(app, config);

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

  const modules = [
    'auth',
    'organizations',
    'restaurants',
    'branches',
    'members',
    'roles',
    'users',
    'audit',
    'catalog',
    'menus',
    'floor',
    'assets',
    'public',
    'orders',
    'guestOrders',
  ];

  await app.register(
    async (versioned) => {
      // M1: platform core. Each module registers its own routes and owns its tables; cross-module
      // work goes through the service functions exported by the owning module.
      await versioned.register(authRoutes);
      await versioned.register(organizationRoutes);
      await versioned.register(restaurantRoutes);
      await versioned.register(branchRoutes);
      await versioned.register(memberRoutes);
      await versioned.register(roleRoutes);
      await versioned.register(userRoutes);
      await versioned.register(auditRoutes);

      // M2: restaurant setup, catalogue, menus and the floor. `publicRoutes` takes no session: a guest
      // who scans a table QR code has nothing to authenticate with.
      await versioned.register(catalogRoutes);
      await versioned.register(menuRoutes);
      await versioned.register(floorRoutes);
      await versioned.register(assetRoutes);
      await versioned.register(publicRoutes);

      // M3: guest ordering. `guestOrderRoutes` takes a table token instead of a session — a diner has
      // no account — while `orderRoutes` is the staff board that moves an order along.
      await versioned.register(guestOrderRoutes);
      await versioned.register(orderRoutes);
      // Kitchen, table service, edits and refunds. Separate from `orderRoutes` so the guest-facing
      // ordering module stays about ordering, and this one stays about running service.
      await versioned.register(operationsRoutes);

      // M3: money. The till, bills, the payment ledger, receipts and the cash drawer. The module owns
      // the provider seam, and reports honestly that no live provider is wired in this build.
      await versioned.register(paymentsRoutes);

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
        async () => ({ version: API_PREFIX.replace('/api/', ''), modules }),
      );
    },
    { prefix: API_PREFIX },
  );

  if (options.extraRoutes) await options.extraRoutes(app);

  return app;
}

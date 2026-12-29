import type { DatabaseHandle } from '@restaurant-os/database';
import type { FastifyInstance } from 'fastify';

import type { AppConfig } from '../config/env';

declare module 'fastify' {
  interface FastifyInstance {
    /**
     * Shared database handle. `null` only in tooling contexts (OpenAPI export) and in tests that
     * deliberately exercise a database-less instance — handlers must treat it as optional and
     * readiness reports the dependency as down.
     */
    database: DatabaseHandle | null;
    /** Frozen configuration resolved once at boot. */
    config: AppConfig;
  }
}

export function registerDatabase(app: FastifyInstance, database: DatabaseHandle | null): void {
  app.decorate('database', database);

  // Closing the HTTP server must release pool connections, otherwise deploys leak connections.
  app.addHook('onClose', async () => {
    await database?.close();
  });
}

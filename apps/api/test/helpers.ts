import { createDatabase, runSeeds, type DatabaseHandle } from '@restaurant-os/database';
import type { FastifyInstance } from 'fastify';

import { buildApp, type BuildAppOptions } from '../src/app';
import { loadConfig, type AppConfig } from '../src/platform/config/env';

/** Shared test configuration: silent logs, no docs, in-memory database. */
export function testConfig(overrides: Record<string, string> = {}): AppConfig {
  return loadConfig({
    NODE_ENV: 'test',
    LOG_LEVEL: 'silent',
    DOCS_ENABLED: 'false',
    DATABASE_DRIVER: 'pglite',
    PGLITE_DATA_DIR: ':memory:',
    ...overrides,
  });
}

export async function createTestDatabase(): Promise<DatabaseHandle> {
  const handle = await createDatabase({
    driver: 'pglite',
    url: undefined,
    dataDir: ':memory:',
    maxConnections: 1,
    ssl: false,
  });
  await handle.migrate();
  // Reference data (permissions, system roles) is part of the schema's contract, not test data:
  // every environment needs it, so tests run the same seeds the database CLI runs.
  await runSeeds(handle.db);
  return handle;
}

export async function buildTestApp(
  options: Partial<BuildAppOptions> & { configOverrides?: Record<string, string> } = {},
): Promise<{ app: FastifyInstance; database: DatabaseHandle | null; close: () => Promise<void> }> {
  const database = options.database === undefined ? await createTestDatabase() : options.database;

  const app = await buildApp({
    config: options.config ?? testConfig(options.configOverrides),
    database,
    ...(options.extraRoutes ? { extraRoutes: options.extraRoutes } : {}),
  });

  return {
    app,
    database,
    close: async () => {
      await app.close();
      // `app.close()` already closes the database through the onClose hook.
    },
  };
}

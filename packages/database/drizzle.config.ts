import { defineConfig } from 'drizzle-kit';

import { loadDatabaseConfig } from './src/config';

const config = loadDatabaseConfig();

/**
 * Schema lives in `src/schema`, migrations are generated into `migrations/`.
 *
 * `drizzle-kit generate --custom --name=<name>` produces an empty migration for hand-written SQL
 * (extensions, functions, RLS policies, triggers) that the schema diff cannot express.
 */
export default defineConfig({
  schema: './src/schema/index.ts',
  out: './migrations',
  dialect: 'postgresql',
  ...(config.driver === 'pglite'
    ? { driver: 'pglite' as const, dbCredentials: { url: config.dataDir ?? ':memory:' } }
    : { dbCredentials: { url: config.url ?? '' } }),
  verbose: true,
  strict: true,
});

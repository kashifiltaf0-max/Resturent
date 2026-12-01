import { mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

import { PGlite } from '@electric-sql/pglite';
import { sql } from 'drizzle-orm';
import { drizzle as drizzlePglite, type PgliteDatabase } from 'drizzle-orm/pglite';
import { migrate as migratePglite } from 'drizzle-orm/pglite/migrator';
import { drizzle as drizzlePostgres, type PostgresJsDatabase } from 'drizzle-orm/postgres-js';
import { migrate as migratePostgres } from 'drizzle-orm/postgres-js/migrator';
import postgres from 'postgres';

import { loadDatabaseConfig, type DatabaseConfig, type DatabaseDriver } from './config';
import * as schema from './schema/index';

export type Database = PostgresJsDatabase<typeof schema> | PgliteDatabase<typeof schema>;

export interface DatabaseHandle {
  readonly driver: DatabaseDriver;
  readonly db: Database;
  /** Applies pending SQL migrations. Safe to call repeatedly: applied ones are recorded. */
  migrate(): Promise<void>;
  /** Round-trips a trivial query; used by readiness checks. */
  ping(): Promise<void>;
  close(): Promise<void>;
}

export const migrationsFolder = fileURLToPath(new URL('../migrations', import.meta.url));

/**
 * Build a database handle for the configured driver.
 *
 * Both drivers expose the same Drizzle query API over the same schema and the same migration
 * folder, so code above this layer never branches on the driver. Only fractures that genuinely
 * differ (advisory locks, `LISTEN/NOTIFY`) are allowed to care.
 */
export async function createDatabase(
  config: DatabaseConfig = loadDatabaseConfig(),
): Promise<DatabaseHandle> {
  if (config.driver === 'postgres') {
    if (!config.url) {
      throw new Error('DATABASE_URL is required when DATABASE_DRIVER=postgres.');
    }
    const client = postgres(config.url, {
      max: config.maxConnections,
      ssl: config.ssl ? 'require' : false,
      onnotice: () => {},
    });
    const db = drizzlePostgres(client, { schema });

    return {
      driver: 'postgres',
      db,
      migrate: () => migratePostgres(db, { migrationsFolder }),
      ping: async () => {
        await db.execute(sql`select 1`);
      },
      close: async () => {
        await client.end({ timeout: 5 });
      },
    };
  }

  // PGlite creates the database files but not the parent directory.
  if (config.dataDir && config.dataDir !== ':memory:') {
    await mkdir(config.dataDir, { recursive: true });
  }
  const client = config.dataDir === ':memory:' ? new PGlite() : new PGlite(config.dataDir);
  await client.waitReady;
  const db = drizzlePglite(client, { schema });

  return {
    driver: 'pglite',
    db,
    migrate: () => migratePglite(db, { migrationsFolder }),
    ping: async () => {
      await db.execute(sql`select 1`);
    },
    close: async () => {
      await client.close();
    },
  };
}

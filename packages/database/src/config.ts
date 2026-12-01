import { existsSync } from 'node:fs';
import path from 'node:path';

export type DatabaseDriver = 'postgres' | 'pglite';

export interface DatabaseConfig {
  readonly driver: DatabaseDriver;
  /** Connection string for the `postgres` driver. Always required in production. */
  readonly url: string | undefined;
  /** Data directory for the embedded `pglite` driver (`:memory:` for ephemeral instances). */
  readonly dataDir: string | undefined;
  readonly maxConnections: number;
  readonly ssl: boolean;
}

/**
 * Locate the workspace root so the embedded database lives in one predictable place
 * (`<repo>/.data/pglite`) whether the command was started from the root or from a package.
 */
function findWorkspaceRoot(start: string): string {
  let current = path.resolve(start);
  for (let depth = 0; depth < 6; depth += 1) {
    if (existsSync(path.join(current, 'pnpm-workspace.yaml'))) return current;
    const parent = path.dirname(current);
    if (parent === current) break;
    current = parent;
  }
  return process.cwd();
}

const DEFAULT_PGLITE_DIR = path.join(findWorkspaceRoot(process.cwd()), '.data', 'pglite');

/**
 * Resolve database settings from the environment.
 *
 * Local development and CI default to PGlite: a real PostgreSQL build compiled to WASM, driven
 * through the same SQL dialect and the same migrations, but with no server to install. Any
 * environment that sets `DATABASE_URL` uses the normal `postgres` driver instead. Production must
 * provide `DATABASE_URL`; silently falling back to an embedded database there would be data loss.
 */
export function loadDatabaseConfig(env: NodeJS.ProcessEnv = process.env): DatabaseConfig {
  const nodeEnv = env.NODE_ENV ?? 'development';
  const url = env.DATABASE_URL?.trim() || undefined;
  const requested = env.DATABASE_DRIVER?.trim();

  const driver: DatabaseDriver =
    requested === 'pglite' || requested === 'postgres'
      ? requested
      : url && !url.startsWith('pglite:')
        ? 'postgres'
        : 'pglite';

  if (nodeEnv === 'production' && driver !== 'postgres') {
    throw new Error(
      'DATABASE_URL must be set to a PostgreSQL connection string in production (driver: postgres).',
    );
  }

  return {
    driver,
    url,
    dataDir: env.PGLITE_DATA_DIR?.trim() || DEFAULT_PGLITE_DIR,
    maxConnections: Number(env.DATABASE_POOL_MAX ?? 10),
    ssl: env.DATABASE_SSL === 'true',
  };
}

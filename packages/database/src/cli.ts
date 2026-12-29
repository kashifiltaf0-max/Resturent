import { rm } from 'node:fs/promises';

import { sql } from 'drizzle-orm';

import { createDatabase } from './client';
import { queryRows } from './query';
import { loadDatabaseConfig } from './config';
import { runSeeds } from './seed';

const commands = ['migrate', 'reset', 'seed', 'status', 'ping', 'verify'] as const;
type Command = (typeof commands)[number];

function usage(): never {
  console.error(`Usage: tsx src/cli.ts <${commands.join('|')}>`);
  process.exit(1);
}

async function main(): Promise<void> {
  const command = process.argv[2] as Command | undefined;
  if (!command || !commands.includes(command)) usage();

  const config = loadDatabaseConfig();
  console.log(`[db] driver=${config.driver}${config.url ? ` url=${redact(config.url)}` : ''}`);

  if (command === 'reset') {
    if (process.env.NODE_ENV === 'production') {
      throw new Error('Refusing to reset the database when NODE_ENV=production.');
    }
    if (config.driver === 'pglite') {
      if (config.dataDir && config.dataDir !== ':memory:') {
        await rm(config.dataDir, { recursive: true, force: true });
        console.log(`[db] removed local data directory ${config.dataDir}`);
      }
    } else {
      const handle = await createDatabase(config);
      await handle.db.execute(sql`drop schema if exists app cascade`);
      await handle.db.execute(sql`drop schema if exists drizzle cascade`);
      await handle.close();
      console.log('[db] dropped schemas app and drizzle');
    }
  }

  const handle = await createDatabase(config);

  try {
    if (command === 'migrate' || command === 'reset') {
      await handle.migrate();
      console.log('[db] migrations applied');
      const applied = await queryRows<{ count: string }>(
        handle.db,
        sql`select count(*)::text as count from drizzle.__drizzle_migrations`,
      );
      console.log(`[db] ${applied[0]?.count ?? '0'} recorded migration(s)`);
    }

    if (command === 'seed' || command === 'reset') {
      const applied = await runSeeds(handle.db);
      console.log(
        applied.length > 0 ? `[db] seeded: ${applied.join(', ')}` : '[db] no seed files present',
      );
    }

    if (command === 'status') {
      const schemas = await queryRows<{ schema_name: string }>(
        handle.db,
        sql`select schema_name from information_schema.schemata where schema_name in ('app','drizzle') order by 1`,
      );
      console.log(
        `[db] schemas present: ${schemas.map((row) => row.schema_name).join(', ') || 'none'}`,
      );
    }

    if (command === 'ping') {
      await handle.ping();
      console.log('[db] ping ok');
    }

    // Used by CI's database job: proves the migrations were actually recorded, and that the
    // server answers a round-trip, before the schema is declared present.
    if (command === 'verify') {
      const rows = await queryRows<{ n: number }>(
        handle.db,
        sql`select count(*)::int as n from drizzle.__drizzle_migrations`,
      );
      const applied = rows[0]?.n ?? 0;
      if (applied < 1) {
        console.error('[db] no migrations recorded');
        process.exit(1);
      }
      await handle.ping();
      console.log(`[db] migrations recorded: ${applied}`);
    }
  } finally {
    await handle.close();
  }
}

function redact(url: string): string {
  try {
    const parsed = new URL(url);
    if (parsed.password) parsed.password = '***';
    return parsed.toString();
  } catch {
    return '<unparseable-database-url>';
  }
}

main().catch((error: unknown) => {
  console.error('[db] failed:', error instanceof Error ? error.message : error);
  process.exit(1);
});

import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { sql } from 'drizzle-orm';

import type { Database } from './client';

const seedsFolder = fileURLToPath(new URL('../seeds', import.meta.url));

/**
 * Runs `seeds/*.sql` in filename order, inside a single transaction.
 *
 * Statements are separated by `--> statement-breakpoint`, exactly like migrations: both Drizzle
 * drivers execute one statement per call, so a whole file cannot be passed through in one go.
 *
 * Seeds are for reference data only (units of measure, permissions, subscription plans). Demo or
 * sample business records do not belong here — they are created through the API so they obey the
 * same rules as real data.
 */
export async function runSeeds(db: Database): Promise<string[]> {
  const entries = (await readdir(seedsFolder))
    .filter((file) => file.endsWith('.sql'))
    .sort((a, b) => a.localeCompare(b));

  if (entries.length === 0) return [];

  // `db.transaction` is available on both drivers through the shared Drizzle instance.
  await db.transaction(async (tx) => {
    for (const file of entries) {
      const contents = await readFile(path.join(seedsFolder, file), 'utf8');
      const statements = contents
        .split('--> statement-breakpoint')
        .map((statement) => statement.trim())
        .filter((statement) => statement.length > 0);
      for (const statement of statements) {
        await tx.execute(sql.raw(statement));
      }
    }
  });

  return entries;
}

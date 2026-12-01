import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';

import { buildApp } from '../src/app';
import { loadConfig } from '../src/platform/config/env';

/**
 * Writes the generated OpenAPI document to docs/api/openapi.json.
 *
 * Run in CI and commit the result: the diff makes breaking API changes visible in review, and
 * clients can generate types without running the server.
 */
async function main(): Promise<void> {
  const config = loadConfig({
    ...process.env,
    NODE_ENV: 'test',
    DOCS_ENABLED: 'false',
    LOG_LEVEL: 'silent',
  });
  const app = await buildApp({ config, database: null });

  await app.ready();
  const document = app.swagger();
  await app.close();

  const target = path.resolve(import.meta.dirname, '../../../docs/api/openapi.json');
  await mkdir(path.dirname(target), { recursive: true });
  await writeFile(target, `${JSON.stringify(document, null, 2)}\n`, 'utf8');

  const paths = Object.keys((document as { paths?: object }).paths ?? {});
  console.log(`[openapi] wrote ${target} (${paths.length} path(s))`);
}

main().catch((error: unknown) => {
  console.error('[openapi] failed:', error);
  process.exit(1);
});

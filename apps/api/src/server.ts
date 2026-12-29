import { createDatabase } from '@restaurant-os/database';

import { buildApp } from './app';
import { loadConfig } from './platform/config/env';

/**
 * Process entry point: validate configuration, open dependencies, listen, and shut down cleanly.
 *
 * Failures here are fatal by design. A service that boots with an invalid environment or no
 * database is worse than one that refuses to boot, because the failure surfaces later as corrupted
 * data instead of a failed deploy.
 */
async function main(): Promise<void> {
  const config = loadConfig();
  const database = await createDatabase(config.database);

  const app = await buildApp({ config, database });

  const shutdown = async (signal: string): Promise<void> => {
    app.log.info({ signal }, 'shutting down');
    try {
      await app.close();
      process.exit(0);
    } catch (error) {
      app.log.error({ err: error }, 'graceful shutdown failed');
      process.exit(1);
    }
  };

  for (const signal of ['SIGTERM', 'SIGINT'] as const) {
    process.once(signal, () => void shutdown(signal));
  }

  try {
    await app.listen({ host: config.host, port: config.port });
    app.log.info(
      { driver: database.driver, docs: config.docsEnabled ? '/docs' : null },
      'api ready',
    );
  } catch (error) {
    app.log.fatal({ err: error }, 'failed to start');
    await database.close();
    process.exit(1);
  }
}

void main();

import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    include: ['test/**/*.test.ts'],
    // PGlite boots a WASM Postgres per suite; give it room without hiding hangs.
    testTimeout: 30_000,
    hookTimeout: 30_000,
  },
});

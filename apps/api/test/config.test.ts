import { describe, expect, it } from 'vitest';

import { ConfigurationError, loadConfig } from '../src/platform/config/env';

describe('environment configuration', () => {
  it('applies documented defaults', () => {
    const config = loadConfig({ NODE_ENV: 'test' });
    expect(config).toMatchObject({
      env: 'test',
      port: 4000,
      host: '0.0.0.0',
      logLevel: 'info',
      docsEnabled: true,
      corsOrigins: [],
      database: { driver: 'pglite' },
    });
  });

  it('parses a comma-separated CORS allowlist', () => {
    const config = loadConfig({
      NODE_ENV: 'test',
      CORS_ORIGINS: 'https://orders.example.com, https://admin.example.com ,',
    });
    expect(config.corsOrigins).toEqual(['https://orders.example.com', 'https://admin.example.com']);
  });

  it('rejects an out-of-range port and names the variable', () => {
    expect(() => loadConfig({ NODE_ENV: 'test', PORT: '70000' })).toThrowError(ConfigurationError);
    try {
      loadConfig({ NODE_ENV: 'test', PORT: '70000' });
    } catch (error) {
      expect((error as Error).message).toContain('PORT');
    }
  });

  const productionSecret = 'a-very-long-production-signing-key-32+chars';

  it('refuses to boot in production without a PostgreSQL connection string', () => {
    expect(() => loadConfig({ NODE_ENV: 'production', AUTH_JWT_SECRET: productionSecret })).toThrow(
      /DATABASE_URL/,
    );
  });

  it('refuses to boot in production with the development signing key', () => {
    // A deploy that inherits the dev key would accept forged access tokens.
    expect(() =>
      loadConfig({
        NODE_ENV: 'production',
        DATABASE_URL: 'postgres://user:pass@db.internal:5432/restaurant',
      }),
    ).toThrow(/AUTH_JWT_SECRET/);
  });

  it('accepts a PostgreSQL URL and a signing key in production', () => {
    const config = loadConfig({
      NODE_ENV: 'production',
      DATABASE_URL: 'postgres://user:pass@db.internal:5432/restaurant',
      AUTH_JWT_SECRET: productionSecret,
    });
    expect(config.database.driver).toBe('postgres');
    expect(config.isProduction).toBe(true);
    expect(config.auth.accessTokenTtlSeconds).toBe(900);
  });
});

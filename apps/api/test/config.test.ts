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

  it('defaults the payment provider to the simulated adapter with no webhook secret', () => {
    const config = loadConfig({ NODE_ENV: 'test' });
    expect(config.payments).toEqual({ provider: 'simulated', webhookSecret: undefined });
  });

  it('accepts the documented payment provider settings, trimming and lower-casing them', () => {
    for (const setting of ['none', 'cash', 'manual', 'simulated'] as const) {
      expect(
        loadConfig({ NODE_ENV: 'test', PAYMENT_PROVIDER: ` ${setting.toUpperCase()} ` }).payments
          .provider,
      ).toBe(setting);
    }
    // An empty string is "unset", not an invalid name.
    expect(loadConfig({ NODE_ENV: 'test', PAYMENT_PROVIDER: '' }).payments.provider).toBe(
      'simulated',
    );
  });

  it('refuses to boot on a payment provider this build has no adapter for', () => {
    // A POS that says "live" while simulating money is the worst failure this module could have.
    expect(() => loadConfig({ NODE_ENV: 'test', PAYMENT_PROVIDER: 'stripe' })).toThrowError(
      /PAYMENT_PROVIDER[\s\S]*stripe[\s\S]*no adapter/i,
    );
  });

  it('carries the webhook secret from the environment into the validated config', () => {
    const config = loadConfig({ NODE_ENV: 'test', PAYMENT_WEBHOOK_SECRET: '  s3cret  ' });
    expect(config.payments.webhookSecret).toBe('s3cret');
    expect(
      loadConfig({ NODE_ENV: 'test', PAYMENT_WEBHOOK_SECRET: '   ' }).payments.webhookSecret,
    ).toBeUndefined();
  });
});

import { z } from 'zod';

import { loadDatabaseConfig, type DatabaseConfig } from '@restaurant-os/database';

/**
 * Environment contract for the API.
 *
 * Parsing happens once, at process start, and produces a frozen typed object. Nothing else in the
 * codebase reads `process.env`: a missing or malformed variable must stop the process immediately
 * with a message naming the variable, not surface later as an `undefined` deep in a request.
 */
/**
 * Boolean environment variables arrive as strings. `z.preprocess` injects the default *before*
 * parsing so the transform always runs (a bare `.default()` on a transformed schema would return
 * the raw string).
 */
const booleanish = (fallback: boolean) =>
  z.preprocess(
    (value) => (value === undefined || value === '' ? String(fallback) : value),
    z.enum(['true', 'false', '1', '0']).transform((value) => value === 'true' || value === '1'),
  );

/**
 * Payment provider settings this build can honour.
 *
 * `simulated` is the built-in offline adapter; `none`, `cash` and `manual` all mean "manual methods
 * only" (no card adapter). Any other name — `stripe`, for instance — is a startup error: a process
 * must not boot claiming a provider it has no adapter for, and it must never silently fall back to
 * a simulator while reporting something else. See `docs/engineering/PAYMENTS.md`.
 */
export const PAYMENT_PROVIDER_SETTINGS = ['none', 'cash', 'manual', 'simulated'] as const;
export type PaymentProviderSetting = (typeof PAYMENT_PROVIDER_SETTINGS)[number];

export interface PaymentsConfig {
  readonly provider: PaymentProviderSetting;
  /** HMAC-SHA256 key for provider callbacks. `undefined` means no callback can verify. */
  readonly webhookSecret: string | undefined;
}

const paymentProviderSetting = z.preprocess(
  (value) => {
    if (typeof value !== 'string') return value;
    const requested = value.trim().toLowerCase();
    return requested === '' ? undefined : requested;
  },
  z
    .enum(PAYMENT_PROVIDER_SETTINGS, {
      error: (issue) =>
        `"${String(issue.input)}" has no adapter in this build. Use one of: ${PAYMENT_PROVIDER_SETTINGS.join(', ')}.`,
    })
    .default('simulated'),
);

const optionalSecret = z.preprocess(
  (value) => (typeof value === 'string' ? value.trim() || undefined : value),
  z.string().optional(),
);

const EnvSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  SERVICE_NAME: z.string().min(1).default('serve-mind-api'),
  SERVICE_VERSION: z.string().min(1).default('0.1.0'),

  HOST: z.string().min(1).default('0.0.0.0'),
  PORT: z.coerce.number().int().min(1).max(65535).default(4000),

  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),
  LOG_PRETTY: booleanish(false),
  DOCS_ENABLED: booleanish(true),

  /** Comma-separated list of allowed browser origins. Empty means "same-origin only" in production. */
  CORS_ORIGINS: z.string().default(''),

  /** Signing key for access tokens. Required in production; a known dev value otherwise. */
  AUTH_JWT_SECRET: z.string().min(32).optional(),
  AUTH_ACCESS_TOKEN_TTL_SECONDS: z.coerce.number().int().min(60).max(86_400).default(900),
  AUTH_REFRESH_TOKEN_TTL_DAYS: z.coerce.number().int().min(1).max(365).default(30),
  /** Public origin of the management app; used to build invitation links. */
  APP_PUBLIC_URL: z.string().url().default('http://localhost:3001'),
  /** Where uploaded images live. Content-addressed, never a user-supplied path. */
  UPLOAD_DIR: z.string().min(1).default('.data/uploads'),

  DATABASE_DRIVER: z.enum(['postgres', 'pglite']).optional(),
  DATABASE_URL: z.string().min(1).optional(),
  DATABASE_POOL_MAX: z.coerce.number().int().min(1).max(100).default(10),
  DATABASE_SSL: booleanish(false),
  PGLITE_DATA_DIR: z.string().optional(),

  /** `none` | `cash` | `manual` | `simulated`. Anything else is refused at boot, never downgraded. */
  PAYMENT_PROVIDER: paymentProviderSetting,
  /** HMAC-SHA256 key for provider callbacks. Unset = nothing verifies, so no callback is applied. */
  PAYMENT_WEBHOOK_SECRET: optionalSecret,
});

export type AppEnvironment = z.infer<typeof EnvSchema>['NODE_ENV'];

export interface AppConfig {
  readonly env: AppEnvironment;
  readonly serviceName: string;
  readonly version: string;
  readonly host: string;
  readonly port: number;
  readonly logLevel: z.infer<typeof EnvSchema>['LOG_LEVEL'];
  readonly logPretty: boolean;
  readonly docsEnabled: boolean;
  readonly corsOrigins: string[];
  readonly database: DatabaseConfig;
  readonly isProduction: boolean;
  readonly auth: {
    readonly jwtSecret: string;
    readonly accessTokenTtlSeconds: number;
    readonly refreshTokenTtlDays: number;
  };
  readonly appPublicUrl: string;
  readonly uploadsDir: string;
  readonly payments: PaymentsConfig;
}

/** Local-only default. Production refuses to start on it (see `loadConfig`). */
const DEVELOPMENT_JWT_SECRET = 'development-only-insecure-signing-key-change-me';

export class ConfigurationError extends Error {
  override readonly name = 'ConfigurationError';
}

/** Parses and validates the environment. Throws `ConfigurationError` listing every bad variable. */
export function loadConfig(source: NodeJS.ProcessEnv = process.env): AppConfig {
  const parsed = EnvSchema.safeParse(source);

  if (!parsed.success) {
    const problems = parsed.error.issues
      .map((issue) => `  - ${issue.path.join('.') || '(root)'}: ${issue.message}`)
      .join('\n');
    throw new ConfigurationError(`Invalid environment configuration:\n${problems}`);
  }

  const env = parsed.data;
  const jwtSecret = env.AUTH_JWT_SECRET ?? DEVELOPMENT_JWT_SECRET;

  // A deploy that inherits the development key would accept forged tokens. Fail at boot instead.
  if (env.NODE_ENV === 'production' && jwtSecret === DEVELOPMENT_JWT_SECRET) {
    throw new ConfigurationError(
      'Invalid environment configuration:\n  - AUTH_JWT_SECRET: must be set to a unique value of at least 32 characters in production.',
    );
  }

  const corsOrigins = env.CORS_ORIGINS.split(',')
    .map((origin) => origin.trim())
    .filter((origin) => origin.length > 0);

  return Object.freeze({
    env: env.NODE_ENV,
    serviceName: env.SERVICE_NAME,
    version: env.SERVICE_VERSION,
    host: env.HOST,
    port: env.PORT,
    logLevel: env.LOG_LEVEL,
    logPretty: env.LOG_PRETTY || env.NODE_ENV === 'development',
    docsEnabled: env.DOCS_ENABLED,
    corsOrigins,
    isProduction: env.NODE_ENV === 'production',
    auth: {
      jwtSecret,
      accessTokenTtlSeconds: env.AUTH_ACCESS_TOKEN_TTL_SECONDS,
      refreshTokenTtlDays: env.AUTH_REFRESH_TOKEN_TTL_DAYS,
    },
    appPublicUrl: env.APP_PUBLIC_URL.replace(/\/+$/, ''),
    uploadsDir: env.UPLOAD_DIR,
    payments: {
      provider: env.PAYMENT_PROVIDER,
      webhookSecret: env.PAYMENT_WEBHOOK_SECRET,
    },
    // Driver selection and production guards live in one place: the database package.
    database: loadDatabaseConfig({
      NODE_ENV: env.NODE_ENV,
      DATABASE_DRIVER: env.DATABASE_DRIVER,
      DATABASE_URL: env.DATABASE_URL,
      DATABASE_POOL_MAX: String(env.DATABASE_POOL_MAX),
      DATABASE_SSL: String(env.DATABASE_SSL),
      PGLITE_DATA_DIR: env.PGLITE_DATA_DIR,
    }),
  });
}

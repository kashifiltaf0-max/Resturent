import { pino, type Logger } from 'pino';

import type { AppConfig } from '../config/env';

/**
 * Keys that must never reach a log sink. Paths follow pino's dotted syntax and are applied to
 * every log record, including serialised request bodies.
 */
const redactedPaths = [
  'req.headers.authorization',
  'req.headers.cookie',
  'req.headers["x-api-key"]',
  'res.headers["set-cookie"]',
  '*.password',
  '*.currentPassword',
  '*.newPassword',
  '*.passwordHash',
  '*.token',
  '*.accessToken',
  '*.refreshToken',
  '*.secret',
  '*.apiKey',
  '*.cardNumber',
  '*.cvv',
];

/**
 * One logger per process, created before anything else so startup failures are structured too.
 * Logs are JSON in every environment except local development, where they are piped through
 * `pino-pretty` for readability. See docs/engineering/LOGGING_AND_ERRORS.md.
 */
export function createLogger(config: AppConfig): Logger {
  return pino({
    level: config.logLevel,
    base: {
      service: config.serviceName,
      version: config.version,
      env: config.env,
    },
    timestamp: pino.stdTimeFunctions.isoTime,
    redact: { paths: redactedPaths, censor: '[redacted]' },
    formatters: {
      level: (label) => ({ level: label }),
    },
    ...(config.logPretty
      ? {
          transport: {
            target: 'pino-pretty',
            options: {
              colorize: true,
              translateTime: 'HH:MM:ss.l',
              ignore: 'pid,hostname,service,env,version',
            },
          },
        }
      : {}),
  });
}

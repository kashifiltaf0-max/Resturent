import type { ErrorEnvelope } from '@restaurant-os/contracts';
import type { FastifyError, FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';

import { AppError, isAppError } from './app-error';

function envelope(
  code: ErrorEnvelope['error']['code'],
  message: string,
  requestId: string,
  details?: ErrorEnvelope['error']['details'],
): ErrorEnvelope {
  return {
    error: {
      code,
      message,
      requestId,
      timestamp: new Date().toISOString(),
      ...(details && details.length > 0 ? { details } : {}),
    },
  };
}

/**
 * Single response shape for every failure.
 *
 * Rules (docs/engineering/LOGGING_AND_ERRORS.md):
 *  - clients receive a stable `code`, a safe `message`, and the `requestId` that ties the response
 *    to the server log line;
 *  - 4xx are logged at `warn` without stacks, 5xx at `error` with stacks;
 *  - internal messages, SQL and stack traces never cross the wire.
 */
export function registerErrorHandler(app: FastifyInstance): void {
  app.setNotFoundHandler((request: FastifyRequest, reply: FastifyReply) => {
    return reply
      .code(404)
      .send(
        envelope('NOT_FOUND', `Route ${request.method} ${request.url} does not exist.`, request.id),
      );
  });

  app.setErrorHandler((error: FastifyError, request: FastifyRequest, reply: FastifyReply) => {
    const requestId = request.id;

    if (isAppError(error)) {
      request.log.warn(
        { err: error, code: error.code, statusCode: error.statusCode, ...error.context },
        'request rejected',
      );
      return reply
        .code(error.statusCode)
        .send(envelope(error.code, error.message, requestId, error.details));
    }

    // Schema validation performed by Fastify/Ajv before the handler runs.
    if (error.validation) {
      const details = error.validation.map((issue) => {
        const params = (issue.params ?? {}) as Record<string, unknown>;
        const missing = params['missingProperty'];
        const path =
          issue.instancePath.replace(/^\//, '') ||
          (typeof missing === 'string' ? missing : '(body)');
        return { path, message: issue.message ?? 'Invalid value.' };
      });
      request.log.warn({ err: error, code: 'VALIDATION_FAILED' }, 'request validation failed');
      return reply
        .code(422)
        .send(envelope('VALIDATION_FAILED', 'The request payload is invalid.', requestId, details));
    }

    const statusCode = error.statusCode ?? 500;

    if (statusCode < 500) {
      const code =
        statusCode === 401
          ? 'UNAUTHENTICATED'
          : statusCode === 403
            ? 'FORBIDDEN'
            : statusCode === 409
              ? 'CONFLICT'
              : statusCode === 429
                ? 'RATE_LIMITED'
                : 'VALIDATION_FAILED';
      request.log.warn({ err: error, code }, 'request rejected');
      return reply.code(statusCode).send(envelope(code, error.message, requestId));
    }

    // Unhandled: a defect. Log everything, disclose nothing.
    request.log.error({ err: error }, 'unhandled error');
    return reply
      .code(500)
      .send(
        envelope(
          'INTERNAL_ERROR',
          'An unexpected error occurred. Quote the requestId when reporting it.',
          requestId,
        ),
      );
  });
}

export { AppError };

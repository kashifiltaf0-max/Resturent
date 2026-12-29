import type { ErrorCode } from '@restaurant-os/contracts';

const statusByCode: Record<ErrorCode, number> = {
  VALIDATION_FAILED: 422,
  NOT_FOUND: 404,
  UNAUTHENTICATED: 401,
  FORBIDDEN: 403,
  CONFLICT: 409,
  RATE_LIMITED: 429,
  DEPENDENCY_UNAVAILABLE: 503,
  INTERNAL_ERROR: 500,
};

export interface ErrorDetail {
  path: string;
  message: string;
}

/**
 * A failure that is part of the API contract: it has a stable machine-readable code, an HTTP
 * status and a message that is safe to show to a user.
 *
 * Anything thrown that is *not* an `AppError` is treated as a defect: logged with a stack and
 * reported to the client as a generic `INTERNAL_ERROR`.
 */
export class AppError extends Error {
  override readonly name = 'AppError';
  readonly code: ErrorCode;
  readonly statusCode: number;
  readonly details: ErrorDetail[] | undefined;
  /** Extra context for the logs only — never sent to the client. */
  readonly context: Record<string, unknown> | undefined;

  constructor(
    code: ErrorCode,
    message: string,
    options: {
      statusCode?: number;
      details?: ErrorDetail[];
      context?: Record<string, unknown>;
      cause?: unknown;
    } = {},
  ) {
    super(message, options.cause ? { cause: options.cause } : undefined);
    this.code = code;
    this.statusCode = options.statusCode ?? statusByCode[code];
    this.details = options.details;
    this.context = options.context;
  }

  static validation(
    message = 'The request payload is invalid.',
    details?: ErrorDetail[],
  ): AppError {
    return new AppError('VALIDATION_FAILED', message, { details });
  }

  static notFound(message = 'The requested resource was not found.'): AppError {
    return new AppError('NOT_FOUND', message);
  }

  static unauthenticated(message = 'Authentication is required.'): AppError {
    return new AppError('UNAUTHENTICATED', message);
  }

  static forbidden(message = 'You do not have permission to perform this action.'): AppError {
    return new AppError('FORBIDDEN', message);
  }

  static conflict(
    message = 'The request conflicts with the current state of the resource.',
  ): AppError {
    return new AppError('CONFLICT', message);
  }

  static dependencyUnavailable(
    message = 'A required dependency is unavailable.',
    cause?: unknown,
  ): AppError {
    return new AppError('DEPENDENCY_UNAVAILABLE', message, { cause });
  }
}

export function isAppError(error: unknown): error is AppError {
  return error instanceof AppError;
}

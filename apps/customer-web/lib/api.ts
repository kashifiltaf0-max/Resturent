/**
 * The only way this app talks to the API.
 *
 * Same-origin `/api` is proxied by Next to the API server, so nothing here needs a CORS story or a
 * base URL. Errors arrive as the platform envelope (`{ error: { code, message, details } }`) and are
 * turned into an `ApiError` with a message that is safe to put in front of a guest.
 */
export interface ErrorDetail {
  path: string;
  message: string;
}

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly details: ErrorDetail[];

  constructor(status: number, code: string, message: string, details: ErrorDetail[] = []) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.details = details;
  }

  /** The first field-level message, which is usually the one worth showing. */
  get hint(): string | null {
    return this.details[0]?.message ?? null;
  }
}

async function request<T>(
  method: 'GET' | 'POST',
  path: string,
  body?: unknown,
  signal?: AbortSignal,
): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`/api/v1${path}`, {
      method,
      headers: body === undefined ? {} : { 'content-type': 'application/json' },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      ...(signal ? { signal } : {}),
      // A table's menu and session are per-scan state; caching them would show a stale price.
      cache: 'no-store',
    });
  } catch (error) {
    if ((error as Error).name === 'AbortError') throw error;
    throw new ApiError(
      0,
      'NETWORK',
      'We could not reach the restaurant just now. Check your connection and try again.',
    );
  }

  const text = await response.text();
  const payload = text ? (JSON.parse(text) as unknown) : null;

  if (!response.ok) {
    const envelope = payload as {
      error?: { code?: string; message?: string; details?: ErrorDetail[] };
    };
    throw new ApiError(
      response.status,
      envelope?.error?.code ?? 'INTERNAL_ERROR',
      envelope?.error?.message ?? 'Something went wrong. Please try again.',
      envelope?.error?.details ?? [],
    );
  }

  return payload as T;
}

export const api = {
  get: <T>(path: string, signal?: AbortSignal) => request<T>('GET', path, undefined, signal),
  post: <T>(path: string, body: unknown = {}, signal?: AbortSignal) =>
    request<T>('POST', path, body, signal),
};

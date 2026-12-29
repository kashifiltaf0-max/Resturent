/**
 * Browser API client.
 *
 * The browser always talks to its own origin: Next rewrites `/api/*` to the API server, so there is
 * no CORS surface and no API host in client code.
 *
 * Credentials: the access token lives in memory only (never localStorage), and the refresh token is
 * an httpOnly cookie the page script cannot read. A reload therefore re-establishes the session with
 * one `/auth/refresh` call.
 */
export interface ApiErrorBody {
  error: {
    code: string;
    message: string;
    requestId: string;
    details?: { path: string; message: string }[];
  };
}

export class ApiError extends Error {
  readonly code: string;
  readonly status: number;
  readonly requestId: string | undefined;

  constructor(status: number, body: ApiErrorBody | null, fallback: string) {
    super(body?.error.message ?? fallback);
    this.name = 'ApiError';
    this.status = status;
    this.code = body?.error.code ?? 'INTERNAL_ERROR';
    this.requestId = body?.error.requestId;
  }
}

let accessToken: string | null = null;
let refreshInFlight: Promise<boolean> | null = null;
let onUnauthenticated: (() => void) | null = null;

export function setAccessToken(token: string | null): void {
  accessToken = token;
}

export function getAccessToken(): string | null {
  return accessToken;
}

/** Registered by the auth provider so an unrecoverable 401 can drop the user to the sign-in screen. */
export function setUnauthenticatedHandler(handler: (() => void) | null): void {
  onUnauthenticated = handler;
}

export interface RequestOptions {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  body?: unknown;
  /** Internal: prevents a refresh loop when the refresh call itself fails. */
  retryOnUnauthorised?: boolean;
}

async function rawRequest(path: string, options: RequestOptions): Promise<Response> {
  return fetch(`/api/v1${path}`, {
    method: options.method ?? 'GET',
    credentials: 'same-origin',
    headers: {
      ...(options.body !== undefined ? { 'content-type': 'application/json' } : {}),
      ...(accessToken ? { authorization: `Bearer ${accessToken}` } : {}),
    },
    ...(options.body !== undefined ? { body: JSON.stringify(options.body) } : {}),
  });
}

/** Single-flight refresh: concurrent 401s must not each burn a rotation. */
async function refreshOnce(): Promise<boolean> {
  refreshInFlight ??= fetch('/api/v1/auth/refresh', {
    method: 'POST',
    credentials: 'same-origin',
    headers: { 'content-type': 'application/json' },
    body: '{}',
  })
    .then(async (response) => {
      if (!response.ok) return false;
      const body = (await response.json()) as { accessToken?: string };
      if (!body.accessToken) return false;
      accessToken = body.accessToken;
      return true;
    })
    .catch(() => false)
    .finally(() => {
      refreshInFlight = null;
    });

  return refreshInFlight;
}

export async function apiRequest<T>(path: string, options: RequestOptions = {}): Promise<T> {
  let response = await rawRequest(path, options);

  if (response.status === 401 && options.retryOnUnauthorised !== false) {
    const refreshed = await refreshOnce();
    if (refreshed) {
      response = await rawRequest(path, options);
    } else {
      accessToken = null;
      onUnauthenticated?.();
    }
  }

  if (response.status === 204) return undefined as T;

  const text = await response.text();
  const parsed = text.length > 0 ? (JSON.parse(text) as unknown) : null;

  if (!response.ok) {
    throw new ApiError(response.status, parsed as ApiErrorBody | null, response.statusText);
  }

  return parsed as T;
}

export const api = {
  get: <T>(path: string) => apiRequest<T>(path),
  post: <T>(path: string, body?: unknown) => apiRequest<T>(path, { method: 'POST', body }),
  patch: <T>(path: string, body?: unknown) => apiRequest<T>(path, { method: 'PATCH', body }),
  put: <T>(path: string, body?: unknown) => apiRequest<T>(path, { method: 'PUT', body }),
  delete: <T>(path: string) => apiRequest<T>(path, { method: 'DELETE' }),
  /**
   * Sends an image as a raw body, which is the shape the asset endpoint expects. The browser sets
   * `Content-Type` from the file, and the API re-checks the magic bytes regardless.
   */
  upload: <T>(file: File, kind: 'product_image' | 'logo' | 'cover') =>
    imageRequest<T>(`/assets?kind=${kind}`, file),
};

async function imageRequest<T>(path: string, file: File): Promise<T> {
  const send = () =>
    fetch(`/api/v1${path}`, {
      method: 'POST',
      credentials: 'same-origin',
      headers: {
        'content-type': file.type || 'application/octet-stream',
        ...(accessToken ? { authorization: `Bearer ${accessToken}` } : {}),
      },
      body: file,
    });

  let response = await send();
  if (response.status === 401) {
    if (await refreshOnce()) response = await send();
  }
  const text = await response.text();
  const parsed = text.length > 0 ? (JSON.parse(text) as unknown) : null;
  if (!response.ok)
    throw new ApiError(response.status, parsed as ApiErrorBody | null, response.statusText);
  return parsed as T;
}

export { refreshOnce };

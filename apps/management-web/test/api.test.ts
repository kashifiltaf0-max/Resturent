import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  ApiError,
  api,
  getAccessToken,
  setAccessToken,
  setUnauthenticatedHandler,
} from '../lib/api';

/**
 * The browser client is the only way the management app talks to the API. Its contract:
 *
 *  - the access token lives in memory only, and is sent as a bearer header;
 *  - a 401 triggers exactly one refresh attempt, then one retry — never a refresh loop;
 *  - a failed refresh drops the session and calls the registered handler once;
 *  - API error envelopes become `ApiError` with the platform's code and request id.
 */

interface Call {
  url: string;
  init: RequestInit;
}

type Responder = (call: Call) => Response | Promise<Response>;

const jsonResponse = (status: number, body: unknown): Response =>
  new Response(body === undefined ? null : JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });

let calls: Call[] = [];

function installFetch(responder: Responder): void {
  calls = [];
  vi.stubGlobal(
    'fetch',
    vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      const call: Call = { url: String(input), init: init ?? {} };
      calls.push(call);
      return Promise.resolve(responder(call));
    }),
  );
}

beforeEach(() => {
  setAccessToken('token-1');
  setUnauthenticatedHandler(null);
});

afterEach(() => {
  vi.unstubAllGlobals();
  setAccessToken(null);
});

describe('apiRequest', () => {
  it('sends the bearer token and parses a JSON body', async () => {
    installFetch(() => jsonResponse(200, { ok: true }));
    await expect(api.get<{ ok: boolean }>('/ping')).resolves.toEqual({ ok: true });

    expect(calls).toHaveLength(1);
    expect(calls[0]!.url).toBe('/api/v1/ping');
    expect((calls[0]!.init.headers as Record<string, string>).authorization).toBe('Bearer token-1');
    expect(calls[0]!.init.credentials).toBe('same-origin');
  });

  it('returns undefined for a 204 with no body', async () => {
    installFetch(() => new Response(null, { status: 204 }));
    await expect(api.delete('/bills/1')).resolves.toBeUndefined();
    expect(calls[0]!.init.method).toBe('DELETE');
  });

  it('turns an error envelope into an ApiError carrying code, status and request id', async () => {
    installFetch(() =>
      jsonResponse(422, {
        error: {
          code: 'VALIDATION_ERROR',
          message: 'The amount must be positive.',
          requestId: 'req-1',
          details: [{ path: 'amount', message: 'must be > 0' }],
        },
      }),
    );
    const failure = await api.post('/bills/1/payments', { amount: '-1' }).catch((e) => e);
    expect(failure).toBeInstanceOf(ApiError);
    expect(failure).toMatchObject({
      status: 422,
      code: 'VALIDATION_ERROR',
      requestId: 'req-1',
      message: 'The amount must be positive.',
    });
  });

  it('refreshes once on a 401, retries the request with the new token, and succeeds', async () => {
    installFetch((call) => {
      if (call.url === '/api/v1/auth/refresh') {
        return jsonResponse(200, { accessToken: 'token-2' });
      }
      const auth = (call.init.headers as Record<string, string>).authorization;
      return auth === 'Bearer token-2'
        ? jsonResponse(200, { retried: true })
        : jsonResponse(401, {
            error: { code: 'UNAUTHENTICATED', message: 'expired', requestId: 'r' },
          });
    });

    await expect(api.get<{ retried: boolean }>('/me')).resolves.toEqual({ retried: true });

    // original request, refresh, retried request — in that order, and no more.
    expect(calls.map((call) => call.url)).toEqual([
      '/api/v1/me',
      '/api/v1/auth/refresh',
      '/api/v1/me',
    ]);
    expect(getAccessToken()).toBe('token-2');
  });

  it('drops the session and notifies once when the refresh itself fails — no loop', async () => {
    const onUnauthenticated = vi.fn();
    setUnauthenticatedHandler(onUnauthenticated);

    installFetch((call) =>
      call.url === '/api/v1/auth/refresh'
        ? jsonResponse(401, {
            error: { code: 'UNAUTHENTICATED', message: 'no session', requestId: 'r' },
          })
        : jsonResponse(401, {
            error: { code: 'UNAUTHENTICATED', message: 'expired', requestId: 'r' },
          }),
    );

    await expect(api.get('/me')).rejects.toBeInstanceOf(ApiError);

    expect(calls.map((call) => call.url)).toEqual(['/api/v1/me', '/api/v1/auth/refresh']);
    expect(getAccessToken()).toBeNull();
    expect(onUnauthenticated).toHaveBeenCalledTimes(1);
  });

  it('surfaces an API error that survives the retry', async () => {
    let attempts = 0;
    installFetch((call) => {
      if (call.url === '/api/v1/auth/refresh') return jsonResponse(200, { accessToken: 'token-2' });
      attempts += 1;
      // First attempt: the session had expired. Retry, with the fresh token: forbidden.
      return attempts === 1
        ? jsonResponse(401, {
            error: { code: 'UNAUTHENTICATED', message: 'expired', requestId: 'r' },
          })
        : jsonResponse(403, {
            error: { code: 'FORBIDDEN', message: 'not allowed', requestId: 'r' },
          });
    });

    const failure = await api.get('/forbidden').catch((e) => e);
    expect(failure).toBeInstanceOf(ApiError);
    expect((failure as ApiError).status).toBe(403);
    expect((failure as ApiError).code).toBe('FORBIDDEN');
    // The original request, the refresh, then the retried request.
    expect(calls.map((call) => call.url)).toEqual([
      '/api/v1/forbidden',
      '/api/v1/auth/refresh',
      '/api/v1/forbidden',
    ]);
  });

  it('serialises a JSON body and sets the content-type header', async () => {
    installFetch(() => jsonResponse(200, {}));
    await api.patch('/branches/1/settings', { serviceChargeRate: '0.1' });

    const headers = calls[0]!.init.headers as Record<string, string>;
    expect(headers['content-type']).toBe('application/json');
    expect(calls[0]!.init.body).toBe(JSON.stringify({ serviceChargeRate: '0.1' }));
  });
});

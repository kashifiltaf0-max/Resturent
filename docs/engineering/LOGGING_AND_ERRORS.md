# Logging and error handling

Two rules drive everything here: **a failure must be diagnosable from the logs alone**, and **a
failure must never leak internals to a client**.

## Logging

### Shape

Pino emits one JSON object per line. Base fields on every line:

```json
{
  "level": "info",
  "time": "2026-12-01T09:30:00.000Z",
  "service": "serve-mind-api",
  "version": "0.1.0",
  "env": "production",
  "msg": "order confirmed"
}
```

Request-scoped lines additionally carry `reqId`, `req`, `res`, `responseTime`.

### Levels

| Level   | Use it for                       | Example                                                  |
| ------- | -------------------------------- | -------------------------------------------------------- |
| `fatal` | The process cannot continue      | `failed to start` (invalid config, unreachable database) |
| `error` | A defect or an unhandled failure | unhandled exception in a handler                         |
| `warn`  | A request was rejected           | validation failure, 403, 409, 429                        |
| `info`  | Business events worth keeping    | order confirmed, payment captured, migration applied     |
| `debug` | Diagnostic detail, development   | cache miss, resolved branch context                      |
| `trace` | Very chatty internals            | SQL timing                                               |

In production the level is `info`; `debug`/`trace` are opt-in per environment, never enabled
permanently on a busy kitchen service.

### Correlation

Every request gets an `id`: the inbound `x-request-id` when present and sane (≤128 chars),
otherwise a UUIDv4. It is:

1. attached to every log line for that request;
2. returned in the `x-request-id` response header;
3. embedded in every error envelope as `error.requestId`.

A support ticket therefore maps to exact log lines, and a client retry can be traced across
services.

### Redaction

Pino redacts, at configuration level: `authorization`, `cookie`, `set-cookie`, `x-api-key`, and any
`password`, `currentPassword`, `newPassword`, `passwordHash`, `token`, `accessToken`,
`refreshToken`, `secret`, `apiKey`, `cardNumber`, `cvv` field on a logged object. Redaction is a
safety net, not permission to log secrets — do not log request bodies or payment payloads.

### What is never logged

- Passwords, tokens, API keys, session cookies.
- Card numbers, CVV, full payment-provider responses.
- Customer PII beyond ids (names, phone numbers, addresses, emails).
- Full request/response bodies.

## Errors

### Two categories

|             | Contractual (`AppError`)                 | Defect (anything else)                 |
| ----------- | ---------------------------------------- | -------------------------------------- |
| Meaning     | The client can fix it                    | We broke something                     |
| HTTP        | 4xx (422/404/401/403/409/429) or 503     | 500                                    |
| Client sees | Stable `code`, safe `message`, `details` | `INTERNAL_ERROR` and a generic message |
| Logged at   | `warn`, no stack                         | `error`, with stack                    |
| Body        | `ErrorEnvelope`                          | `ErrorEnvelope`                        |

### Throwing

```ts
// Contractual: the client did something we can describe.
throw AppError.notFound('Order not found.');
throw AppError.validation('Quantity must be greater than zero.', [
  { path: 'items[0].quantity', message: 'Must be greater than zero.' },
]);
throw AppError.conflict('Table 12 is already occupied.');
throw AppError.dependencyUnavailable('Payment provider did not respond.', cause);

// Defect: let it throw. The handler logs it and hides it.
```

Guidance:

- Put the _cause_ in `context` (logged) and the _user-facing_ text in `message` (sent).
- Do not catch an error you cannot handle; wrapping and rethrowing without adding information is
  noise.
- Never `catch {}`.
- Nothing about tenancy leaks through errors: a resource in another organization returns `404`,
  never `403`, so existence cannot be probed.

### The handler

Single handler (`apps/api/src/platform/errors/error-handler.ts`) maps:

| Input                             | Output                                                |
| --------------------------------- | ----------------------------------------------------- |
| `AppError`                        | its own status + code                                 |
| Fastify/Ajv validation error      | `422 VALIDATION_FAILED` with per-field `details`      |
| Fastify 4xx (401/403/409/429/415) | matching code                                         |
| Unknown                           | `500 INTERNAL_ERROR`, stack logged, nothing disclosed |

Unknown routes return the same envelope (`404 NOT_FOUND`), so clients never have to parse an HTML
error page.

### Client behaviour

- Show `message`; add `requestId` to any "something went wrong" surface.
- Retry `503`/`5xx` with exponential backoff plus jitter, and only with an idempotency key.
- Treat `UNAUTHENTICATED` as "re-authenticate" and `FORBIDDEN` as "you cannot do this" — different
  UX, never merged into a generic failure.
- Log client-side errors with the `requestId` so both sides share one key.

# Coding standards

These are review criteria, not suggestions. Most of them are enforced by tooling; the rest are
enforced by reviewers.

## Language and naming

| Thing                     | Convention                                                   | Example                                |
| ------------------------- | ------------------------------------------------------------ | -------------------------------------- |
| Files (TS, non-component) | `kebab-case.ts`                                              | `error-handler.ts`                     |
| React components          | `kebab-case.tsx`, export `PascalCase`                        | `surface-notice.tsx` → `SurfaceNotice` |
| Types / interfaces        | `PascalCase`, no `I` prefix                                  | `ReadinessResponse`                    |
| Functions / variables     | `camelCase`                                                  | `loadConfig`, `hasMore`                |
| Constants                 | `camelCase` for values, `SCREAMING_SNAKE` for true constants | `errorCodes`, `API_PREFIX`             |
| Database tables           | `snake_case`, plural                                         | `order_items`                          |
| Database columns          | `snake_case`                                                 | `organization_id`                      |
| API paths                 | plural nouns, kebab if multi-word                            | `/api/v1/orders/:orderId/items`        |
| Env vars                  | `SCREAMING_SNAKE`                                            | `DATABASE_POOL_MAX`                    |
| Error codes               | `SCREAMING_SNAKE`, stable forever                            | `VALIDATION_FAILED`                    |
| Events                    | `domain.past_tense_verb`                                     | `order.confirmed`                      |

Booleans read as assertions (`isLoading`, `hasMore`), never `flag`/`status2`.

## Type safety

- `strict` is on, with `noUncheckedIndexedAccess`. Do not silence it with `!` in application code;
  narrow instead. Tests may use `!` (lint allows it there).
- `any` is a lint error. Use `unknown` and narrow, or write the type.
- `import type` (or inline `type` specifiers) is mandatory — the API is ESM and a value-import of a
  type-only symbol fails at runtime.
- Prefer discriminated unions over optional-field soup for state (`{status:'ok'} | {status:'error',…}`).
- Types that describe HTTP payloads come from `@restaurant-os/contracts`. Do not redeclare them in
  an app.

## Module boundaries

1. A module is a folder under `apps/api/src/modules/<domain>/` containing `*.routes.ts` (HTTP),
   `*.service.ts` (business rules) and, if needed, `*.repository.ts` (data access).
2. Routes validate input, call a service, and shape the response. **No business logic in routes.**
3. Only the owning module touches its tables. Another module calls its service or subscribes to its
   events. Cross-module SQL joins are rejected in review.
4. `platform/` contains no domain knowledge.
5. Dependencies point inward: routes → service → repository. Never the reverse.

## DTO validation

- Every request body, query string and path parameter is validated by a TypeBox schema attached to
  the route. Unvalidated input does not reach a service.
- Schemas live in `packages/contracts` when a client also needs them.
- Responses are typed by schemas too (serialisation safety and OpenAPI accuracy).
- Never trust a field merely because the frontend sends it: money, quantities, tenant and role are
  always re-validated server-side.

## Database access

- Use Drizzle's query builder or tagged SQL; never string-concatenated SQL.
- Multi-row writes that must succeed together use a single transaction.
- Every tenant-owned query is scoped by `organization_id`; branch-scoped queries by `branch_id`.
  A query without tenant scope is a security defect even if it "works".
- Money and quantity values cross the boundary as `numeric`/string, never as JS `number` arithmetic.
- Never `SELECT *` in application code; select the columns you use.
- Soft delete (`deleted_at`) only where the domain says so; financial rows are never deleted.

## Error handling

- Throw `AppError` for anything a client should understand; it carries a stable code.
- Never swallow an error silently. Either handle it, or let it propagate to the error handler.
- Never leak internal detail: no SQL, stack traces, provider payloads or PII in responses.
- Include context in the log, not in the response.

## Logging

- Structured fields only: `log.info({orderId, branchId}, 'order confirmed')`.
- Never log secrets, tokens, card data, passwords or full request bodies.
- `trace`/`debug` for development detail, `info` for business events worth keeping, `warn` for
  rejected requests, `error` for defects, `fatal` for startup failures.
- Every log line carries `service`, `env`, `version`, and request lines carry `reqId`.

## Frontend

- Server components by default; add `'use client'` only for interactivity.
- No `fetch` from the browser to another origin — use the app's own path (`/api/...`) so the proxy
  handles routing.
- All UI text is short, sentence case, no exclamation marks, no emoji in product UI.
- Every interactive element is reachable by keyboard and has a visible focus ring (the tokens
  provide `--color-border-focus`).
- Images: `next/image`, with `alt` describing the dish or the purpose — never "image".
- Never hard-code colours, spacing or font sizes. Use semantic tokens; if a value is missing, add a
  token (see [`DESIGN_SYSTEM.md`](DESIGN_SYSTEM.md)).

## Tests

- Every bug fix ships with the test that would have caught it.
- Business calculations (pricing, tax, cost, stock) get unit tests with boundary cases.
- Route work gets an integration test through `app.inject()` — real plugins, real validation,
  embedded database.
- Test names describe behaviour ("returns 503 when the database is not configured"), not method
  names.
- No network access in tests. No sleeps; wait on conditions.

## Documentation

- A decision with trade-offs gets an ADR.
- A new module gets a short section in the tracker with its acceptance criteria.
- Public functions and non-obvious modules get a doc comment explaining _why_, not _what_.
- Changelog-style comments are noise; the pull request explains the change.

## Commits and pull requests

- Conventional commit subjects: `feat:`, `fix:`, `chore:`, `docs:`, `refactor:`, `test:`.
- One logical change per pull request; a migration and its consuming code may travel together.
- The pull request body states what changed, why, how it was verified, and what is deliberately
  out of scope.

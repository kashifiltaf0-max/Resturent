# Testing strategy

> Status at M0: the pyramid's base and a thin slice of the middle exist. Everything above is
> planned against the milestone that first needs it.

## Principle

Tests exist to protect business rules that are expensive to get wrong: money, stock, permissions,
tenant isolation and order state. UI snapshot sprawl and coverage percentage targets protect nothing.
The gate is: **would this test fail if the rule broke?**

## Layers

| Layer          | Tool                            | Scope                                                                | Where                                                  |
| -------------- | ------------------------------- | -------------------------------------------------------------------- | ------------------------------------------------------ |
| Unit           | Vitest                          | Pure logic: pricing, tax, cost, permissions, state machines, parsers | `packages/*/test`, `apps/api/src/modules/*/**.test.ts` |
| Integration    | Vitest + `app.inject()`         | Real Fastify instance, real validation, real database (PGlite)       | `apps/api/test`                                        |
| Contract       | Vitest + TypeBox `Value.Check`  | Payload shapes, error envelope, stable `$id`s                        | `packages/contracts/test`                              |
| Component      | Vitest + `renderToStaticMarkup` | Variant mapping, ARIA wiring, disabled/loading states                | `packages/ui/test`                                     |
| Database       | Vitest + PGlite                 | Migrations apply, replay is a no-op, constraints hold                | `packages/database/test`                               |
| End-to-end     | Playwright (M2)                 | QR scan → order → kitchen → completion                               | `tests/e2e`                                            |
| Non-functional | k6 / load scripts (M7)          | Throughput, latency, tenant isolation under load                     | `tests/load`                                           |

## What must be tested, by subject

| Subject         | Required tests                                                                                      |
| --------------- | --------------------------------------------------------------------------------------------------- |
| Money           | Rounding, tax-inclusive vs exclusive, discounts stacking, refunds, zero and negative boundaries     |
| Inventory       | Deduction from recipe versions, wastage, transfers, count reconciliation, negative-stock prevention |
| Permissions     | Role × action matrix, branch scoping, cross-tenant access returns 404                               |
| Order lifecycle | Legal transitions only, idempotent creation, cancellation after preparation                         |
| Payments        | Status transitions, duplicate webhooks, idempotency keys, reconciliation                            |
| Migrations      | Apply from empty, replay no-op, seed idempotency                                                    |
| Config          | Missing/invalid variables fail fast with a named variable                                           |

## Rules

1. **No network in tests.** No real payment provider, no external HTTP. Fakes live next to the code
   they replace.
2. **No sleeps.** Wait for a condition or inject a clock.
3. **Deterministic.** Ids, timestamps and randomness are injected in code that needs them.
4. **One behaviour per test**, named as a sentence: `returns 503 when the database is not configured`.
5. **Tests must be able to fail.** A test that passes when the implementation is deleted is noise.
6. **Fixtures are explicit.** A test builds exactly the rows it needs; no global mutable seed data.
7. **Every bug fix adds the test that would have caught it.**
8. **Fast by default.** The full unit + integration suite runs in well under a minute; slow suites
   are marked and run in CI, not on save.

## Current coverage at M0

| Area                | Status                                                                                  |
| ------------------- | --------------------------------------------------------------------------------------- |
| Environment parsing | ✅ defaults, CORS parsing, invalid port, production guard                               |
| Error contract      | ✅ 404 envelope, AppError mapping, validation details, no internals leaked              |
| Health probes       | ✅ liveness, readiness ok, readiness 503, request-id echo, service metadata             |
| OpenAPI             | ✅ generated from schemas, documented paths and responses                               |
| Contracts           | ✅ `$id`s stable, valid/invalid payloads                                                |
| Migrations          | ✅ schema created, functions exist, tenant helper denies by default, replay no-op, ping |
| UI primitives       | ✅ default type, variant/size mapping, loading state, intent tokens                     |
| Business logic      | — none exists yet (by design)                                                           |
| End-to-end          | — planned M2                                                                            |

## Gates per milestone

| Milestone               | Exit gate                                                                                           |
| ----------------------- | --------------------------------------------------------------------------------------------------- |
| M0 Foundation           | lint + format + types + unit/integration tests + both builds + migration replay + real-Postgres job |
| M1 Platform core        | + tenant isolation tests for every new endpoint; permission matrix covered                          |
| M2 Ordering loop        | + Playwright: QR → order → kitchen → tracked status; idempotent order creation                      |
| M3 Payments             | + payment state machine, duplicate-webhook and refund tests                                         |
| M4 Inventory            | + recipe-version costing and stock reconciliation tests                                             |
| M5 Analytics            | + financial calculation tests against known datasets                                                |
| M6 AI                   | + evaluation set for grounded answers; tool-permission tests                                        |
| M7 Production readiness | + load, chaos/failure injection, backup restore drill                                               |

## CI

`pnpm check` (format, lint, types, tests) plus `pnpm build` and an OpenAPI drift check run on every
push. A separate job boots PostgreSQL 16 as a service, applies migrations, replays them and asserts
the schema exists — the embedded driver must never be the only path that is proven.

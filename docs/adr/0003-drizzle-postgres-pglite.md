# 0003 — Drizzle ORM, PostgreSQL in production, PGlite locally and in CI

**Date:** 2026-12-01 · **Status:** Accepted

## Context

PostgreSQL is fixed by the approved architecture. The team also needs every developer and every CI
run to exercise real SQL — not an in-memory fake — and this sandbox (like many CI containers) has no
PostgreSQL server or Docker daemon.

## Decision

- **Drizzle ORM** for schema definitions, typed queries and migrations.
- **Two drivers behind one interface** (`packages/database/src/client.ts`):
  - `postgres` (postgres.js) whenever `DATABASE_URL` is set — the only option in production;
  - **PGlite** (`@electric-sql/pglite`, PostgreSQL 17 compiled to WASM) for local development and
    tests, storing a real data directory in `<repo>/.data/pglite`.
- Migrations are plain SQL files applied identically through both drivers.
- Row access is normalised through `queryRows()` because the drivers return different result shapes.

## Consequences

- A new contributor runs `pnpm install && pnpm db:migrate` and has a real PostgreSQL engine without
  installing one — the biggest practical drop in onboarding friction in this stack.
- Tests exercise real constraints, real types (`numeric`, `timestamptz`) and real SQL, so bugs like
  float-money or missing FKs surface locally.
- Production refuses to start on the embedded driver (`NODE_ENV=production` guard), so the convenience
  cannot silently reach customers.
- CI additionally runs a job against a real `postgres:16` service, so the server path is never
  unproven.
- Divergence risk is limited to features PGlite lacks (some extensions, replication, `LISTEN/NOTIFY`
  tuning); anything relying on those must be tested against the server job.

## Alternatives

- **Prisma** — downloads native query engines at install (fragile behind restricted networks) and hides
  SQL behind a generated client; our migrations would be less reviewable.
- **Kysely** — excellent typed query builder, but no schema-migration tooling of its own.
- **TypeORM** — decorator-heavy, historically weak migration ergonomics.
- **SQLite for tests** — different SQL dialect and type system; tests would pass while PostgreSQL
  failed. Rejected: it hides exactly the bugs that matter.
- **Require Docker for local development** — works for some teams, excludes others and breaks in
  restricted CI. Kept as an optional path instead.

# 0005 — TypeBox for HTTP contracts, Zod for configuration

**Date:** 2026-12-01 · **Status:** Accepted

## Context

The API needs one description of each payload that (a) validates requests, (b) drives OpenAPI
generation, (c) types handlers and (d) can be shared with web clients. Separately, environment
configuration needs ergonomic parsing with good error messages.

These are different problems and the best tool for one is not the best for the other.

## Decision

- **TypeBox** for HTTP contracts, in `packages/contracts`. TypeBox schemas _are_ JSON Schema, so Ajv
  validates them and `@fastify/swagger` documents them from the same object — no translation layer and
  no drift.
- **Zod** for environment parsing in `apps/api/src/platform/config/env.ts` only. It never crosses the
  HTTP boundary.

## Consequences

- The OpenAPI document is generated, never authored: a route without a schema is visibly incomplete.
- Clients import `Static<typeof …>` types instead of re-declaring shapes.
- Response schemas act as serialisation contracts, stripping accidental extra fields.
- Two validation libraries is a real cost; it is contained by a hard rule — Zod appears in exactly one
  file, and new HTTP schemas must be TypeBox.
- TypeBox quirk to remember: `Value.Check` ignores the `enum` keyword on strings, so closed sets are
  expressed as unions of literals (see `errorCodes`).

## Alternatives

- **Zod everywhere** — best DX, but JSON Schema generation is a conversion step with edge cases; the
  OpenAPI document would be derived twice removed from what actually validates.
- **TypeBox everywhere** — env parsing with coercions and aggregated errors is noticeably clumsier.
- **Hand-written OpenAPI** — guaranteed to drift; rejected.
- **JSON Schema written by hand in every route** — verbose, no type inference.

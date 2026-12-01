# 0002 — Fastify 5 modular monolith

**Date:** 2026-12-01 · **Status:** Accepted

## Context

The PRD (and the architecture brief) require a modular monolith with clear domain boundaries, REST
for application traffic, realtime for live operations and strict transactional consistency — and
explicitly forbid introducing microservices prematurely.

## Decision

A single Fastify 5 service. Modules live in `apps/api/src/modules/<domain>/`; cross-cutting code in
`apps/api/src/platform/`. Modules own their data and expose service interfaces; cross-module
interaction uses those interfaces or domain events. One PostgreSQL database.

## Consequences

- Transactions can span related writes (order + items + inventory movement) without distributed
  coordination or sagas.
- Deploys are a single artefact; local development is one process plus a database.
- Module boundaries are conventions enforced in review, not by the network — so the review checklist
  and the "one module owns its tables" rule matter.
- Fastify's JSON-Schema-first design gives contract-driven OpenAPI generation and fast serialisation.
- When a module genuinely needs independent scaling (likely the kitchen realtime path or AI tool
  execution), it can be extracted — the module boundary is already drawn.

## Alternatives

- **NestJS** — more structure out of the box, but a decorator/DI runtime that obscures call graphs and
  slows cold starts; its module system would duplicate boundaries we already enforce by folder.
- **Express** — minimal, but no schema-driven validation/serialisation, weaker plugin lifecycle, and
  slower JSON handling at the volume a busy service produces.
- **Microservices now** — would require a service mesh, distributed transactions and duplicated
  identity handling for a product with no traffic yet. Explicitly rejected by the PRD.

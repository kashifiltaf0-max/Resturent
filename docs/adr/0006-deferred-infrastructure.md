# 0006 — Defer Redis, realtime transport, AI infrastructure and analytics tables

**Date:** 2026-12-01 · **Status:** Accepted — amended by [ADR-0007](0007-realtime-outbox-analytics.md)

## Context

The approved architecture includes Redis, WebSockets, an event/outbox mechanism, derived analytics and
an AI intelligence layer. None of them has a consumer in the current codebase: there are no orders to
push, no jobs to queue, no events to publish and no tools for an assistant to call.

The foundation task explicitly forbids unnecessary infrastructure.

## Decision

Build the foundation first; add each subsystem when the milestone that needs it begins:

| Subsystem                                  | Added in | Why then                                                               |
| ------------------------------------------ | -------- | ---------------------------------------------------------------------- |
| Realtime transport (WebSocket/SSE)         | M2       | Kitchen display and order tracking are the first live consumers        |
| Outbox + background worker                 | M2/M3    | Order confirmation side effects and payment reconciliation             |
| Redis                                      | M2       | Cache for public menus, job coordination, rate-limit counters at scale |
| Derived analytics tables                   | M5       | Report queries need a source to read from                              |
| AI layer (tool registry, approvals, evals) | M6       | Requires stable business services to call                              |

Until then, the interfaces that will need them are shaped so they can be added without rewriting
callers: business writes go through services, and nothing assumes synchronous-only side effects.

## Consequences

- No idle dependencies, no unused containers, no configuration nobody can explain.
- Some M2 work will include introducing realtime and Redis together with their first consumer — a
  larger but coherent pull request.
- Deferral is recorded so it reads as a decision rather than an oversight.

## Amendment (ADR-0007)

The deferral itself still stands, but the open questions it left are now settled: realtime uses **SSE**,
Redis is an optional accelerator, events use a **transactional outbox in PostgreSQL**, and analytics and
AI get dedicated rebuildable tables. See [ADR-0007](0007-realtime-outbox-analytics.md).

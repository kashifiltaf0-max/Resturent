# 0007 — Realtime over SSE, transactional outbox in PostgreSQL, AI and analytics tables per milestone

**Date:** 2026-12-01 · **Status:** Accepted

## Context

ADR-0006 deferred realtime transport, Redis, the outbox, derived analytics tables and the AI layer until
the milestone that needs them. That deferral was correct for M0, but it left four questions open:

1. Which realtime transport (WebSocket or Server-Sent Events)?
2. Is Redis required, and for what specifically?
3. Where does the event mechanism live, and what guarantees does it give?
4. Do analytics and AI get their own persistence, or do they read transactional tables directly?

`SYSTEM_ARCHITECTURE.md` v1.0 and `DATABASE_SCHEMA.md` v1.0 now answer these, so they stop being
foundation guesses and become specified decisions.

## Decision

| Question              | Decision                                                                                                                                                                    | Where                           |
| --------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------- |
| Realtime transport    | **SSE** for guest order tracking, kitchen board and dashboard refresh; no client-to-server streaming channel                                                                | Architecture §9                 |
| Redis                 | **Optional accelerator**, never required for correctness. Caches public menus, rate-limit counters, cross-instance fan-out of SSE events. Absent Redis → slower, not broken | Architecture §11, ADR-0006      |
| Event mechanism       | **Transactional outbox in PostgreSQL** (`outbox_events`) with a worker and per-consumer `processed_events` ledger; at-least-once delivery, idempotent consumers             | Architecture §8, Schema §C.22   |
| Analytics persistence | Derived, rebuildable tables (`daily_summaries`) plus frozen `reporting_snapshots`; transactional tables stay authoritative                                                  | Schema §C.20, §J                |
| AI persistence        | Dedicated `ai_*` tables for conversations, tool executions, approvals, action logs, usage, recommendations, forecasts. AI never writes business tables directly             | Schema §C.21, Architecture §7.4 |

Ownership follows the milestone plan: SSE and outbox arrive in **M2** with their first consumer
(order status, kitchen tickets); payments reconciliation in **M3**; summaries in **M5**; AI tables in **M6**.
Nothing is created before it has a consumer — the spirit of ADR-0006 is preserved.

## Consequences

- No second datastore is needed to make ordering correct; Redis remains a performance choice.
- The outbox makes "order confirmed but kitchen never notified" impossible in the same transaction
  boundary — the event and the state change commit together.
- SSE keeps the browser contract simple (one-way, auto-reconnect, proxy-friendly) and avoids a
  WebSocket gateway in the deployable footprint.
- More tables in the schema than a minimal system would need, all with a named milestone and owner.
- If a future requirement needs bidirectionality (collaborative POS editing, live cursors), a WebSocket
  gateway is added alongside SSE rather than replacing it.

## Alternatives considered

| Alternative                                       | Why rejected                                                                                                                |
| ------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| WebSocket from day one                            | Bidirectionality is not required by any M1–M7 flow; adds connection management, auth-on-upgrade and proxy complexity        |
| Redis Streams / Kafka as the event bus            | Extra infrastructure with no current throughput justification; the database transaction is already the consistency boundary |
| Direct in-process service calls instead of events | Breaks the module boundary and makes side effects synchronous and lossy on failure                                          |
| Materialised views instead of summaries           | Not per-tenant schedulable at this scale, and harder to rebuild incrementally                                               |
| AI reading raw tables through SQL                 | Bypasses permission checks and makes groundings unauditable; the tool registry exists to prevent exactly that               |

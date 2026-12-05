# 0010 — Payments: a provider seam with no live provider, and an append-only ledger

**Date:** 2026-12-01 · **Status:** Accepted · **Scope:** `apps/api/src/modules/payments`, migration `0008`

## Context

M3 has to take money: cash at the counter, a card on a terminal, and — eventually — a card online through
a processor. The product also has to survive a question every restaurant owner asks within a minute of
seeing a POS: _what happened to this payment, and can you prove it?_

Three constraints shaped the decision:

1. **No provider can be tested here.** There are no Stripe keys, no outbound access to a processor and no
   webhook endpoint the processor could reach. Anything described as "the Stripe integration" would be a
   claim this environment cannot support.
2. **Card data must never enter the system.** No PAN, CVV or expiry in a column, a log, a contract or a
   request body — not "temporarily", not in a test fixture.
3. **A paid bill is evidence.** If the record of a capture can be edited, the report that agrees with it
   is worthless. Reconciliation has to compare two things that were recorded independently, then say
   whether they agree.

## Decision

**One seam, three adapters, and a refusal.** `PaymentProvider` is a five-method interface
(`authorise`, `capture`, `refund`, `cancel`, `parseWebhook`). `PAYMENT_PROVIDER` selects `cash`,
`manual` or `simulated`. Setting it to `stripe` is **recognised and refused at startup**: the process
does not boot with a configuration it cannot honour, and it never silently falls back to a simulator while
answering `mode: 'live'`. Every response that describes the provider carries `mode` and
`verifiedAgainstProvider: false`, every simulated payment row carries `is_simulated`, and the POS screens
put a banner on screen saying no money moves.

**The ledger is the truth; status is a cache.** `payment_transactions` records each `authorise`,
`capture`, `refund`, `void`, `chargeback` and `fee` as a new row, append-only for `app_api` (no `UPDATE`,
no `DELETE`). `payments.status` and `payments.refunded_amount` are derived from those rows and rewritten
in the same transaction. `reconcile()` compares the cache against the ledger and reports each divergence
with the bill number and the reason; **it never repairs**. A reconciler that fixes what it finds is a
reconciler that hides the bug that caused it.

**Webhooks are verified, then deduplicated, in that order.** The signature is an HMAC-SHA256 over the raw
request body, compared in constant time. `payment_webhook_events` is unique on
`(provider, provider_event_id)` — but the duplicate check counts **verified deliveries only**. That detail
was a real defect: an unsigned probe could record an event id and swallow the genuine callback that
followed it. Live-mode payments move to `captured` through the callback alone, because a browser redirect
is not proof that a card was charged.

**Idempotency is a column, not a hope.** `payments (organization_id, idempotency_key)` and
`payments (provider, provider_reference)` are unique, and `payment_transactions.provider_event_id` is
unique where present. A retried tap, a replayed callback and a double-click all converge on the row that
already exists instead of taking the money twice.

**Money is `numeric(14,4)` end to end** — database, wire and arithmetic. The API sends and accepts decimal
strings; the only place a float appears is inside a screen's formatting helper, after the value has already
been rounded by the server.

## Consequences

- Adding a real processor means writing one adapter and one webhook parser. No route, screen, bill or
  ledger row changes; the module already refuses to guess whether a provider is live.
- The demo cannot overstate itself. A simulated capture is visible as simulated in the database, the API
  payload, the payment screen and the receipt footer. The documentation says plainly that no live
  provider is operational, and a reader who only sees `mode: 'simulated'` still learns the truth.
- Reconciliation is cheap because the two records were written independently: a bug that forgets to update
  the cache shows up as a mismatch instead of as a plausible number.
- Refunds cannot exceed the captured remainder — enforced by a check constraint (`refunded_amount <=
amount`) as well as the service guard — so a bug in the service cannot produce a negative bill.
- The cost is duplication: a payment's amount exists on both `payments` and its `capture` transaction. That
  duplication is the point; it is what makes the comparison meaningful.
- Nothing here creates a `pan`, `cvv` or `expiry` column. If a future provider needs raw card data, it
  needs tokenisation at the edge, not a schema change — and `test/payments.test.ts` posts a full PAN and
  CVV to the cash endpoint to prove they are neither stored nor echoed back.

## Alternatives considered

| Alternative                                             | Why not                                                                                                                                                |
| ------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Ship a real provider adapter marked "untested"          | A live-only code path that has never run is worse than no code path: it invites a deployment that takes real cards on faith.                           |
| One `transactions` table holding attempts and movements | The status cache and the ledger then describe the same rows, so a reconciliation between them is a tautology.                                          |
| Let `reconcile()` fix what it finds                     | It converts a visible bug into an invisible one, and rewrites evidence in a system whose whole premise is that evidence is append-only.                |
| Store a full card object for "audit"                    | Violates PCI DSS and the product's own requirement; brand and last four are all a receipt needs.                                                       |
| Approval workflow table for refunds                     | M2c's `order_refunds` already models a request; moving money is a `payment_transactions` row with an actor. Two tables for one decision is a bug farm. |

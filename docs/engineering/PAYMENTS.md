# Payments, bills and the till

How money is taken, recorded and reconciled. Read alongside
[ADR-0010](../adr/0010-payments-provider-seam-and-ledger.md) (why the seam looks like this),
[`DATABASE_SCHEMA.md`](../DATABASE_SCHEMA.md) §C.0.3b (the tables) and
[`../DEVELOPMENT_MASTER_PLAN.md`](../DEVELOPMENT_MASTER_PLAN.md) §M3 (scope).

## The one thing to know first

**No live payment provider is operational.** This build ships an adapter seam with three implementations —
`cash`, `manual`, `simulated`. `PAYMENT_PROVIDER=stripe` is _recognised and refused at startup_: the
process will not boot claiming a provider it cannot honour, and it never falls back to a simulator while
reporting `mode: 'live'`. Every payment produced by the simulator is stamped `is_simulated` in the
database and reported as `mode: 'simulated'`, `verifiedAgainstProvider: false`, and the POS screens put a
banner on screen. Nothing here has charged a card.

## Money model

```
bills ──< bill_items            (frozen lines, append-only)
  │
  ├──< payments ──< payment_transactions   (append-only ledger: authorise/capture/refund/void/…)
  │        │
  │        └──< receipts                  (one per payment, frozen snapshot, append-only)
  │
  └── dining_session_id ──> dining_sessions   (a table bill; counter sales have no session)

pos_shifts  (one open per branch: float, cash, refunds, counted cash, variance)
```

- **The ledger is the truth.** `payment_transactions` gets a new row for every movement; `app_api` has no
  `UPDATE` or `DELETE` on it. `payments.status` and `payments.refunded_amount` are a cache written in the
  same transaction. `reconcile()` compares the two and **reports** divergence, per payment, with the bill
  number; it never repairs.
- **Order status ≠ payment status.** An order can be `served` with an unpaid bill; a bill can be `paid`
  with a refund request still awaiting approval. Two machines, two vocabularies.
- **Money is `numeric(14,4)`** in the database, a decimal string on the wire, and formatted only in the UI.
  The API has no field for a client-supplied total: a bill's totals are computed from frozen lines.

| Status                 | Meaning                                              |
| ---------------------- | ---------------------------------------------------- |
| `pending`              | Created, nothing authorised yet                      |
| `authorised`           | Provider holds the funds; capture is a separate step |
| `captured`             | Money taken; a receipt exists                        |
| `partially_refunded`   | Some of the capture has been returned                |
| `refunded`             | All of it has                                        |
| `failed` / `cancelled` | Nothing was taken; either side may have ended it     |

## API surface (23 paths, tagged `Payments` / `POS`)

| Method | Path                                            | Permission        | Notes                                              |
| ------ | ----------------------------------------------- | ----------------- | -------------------------------------------------- |
| GET    | `/payments/methods?branchId=`                   | `payment.read`    | Enabled methods + whether each is usable right now |
| GET    | `/payments/providers`                           | `payment.read`    | `mode`, adapter name, `verifiedAgainstProvider`    |
| GET    | `/pos/branch/:branchId/dashboard`               | `payment.read`    | Open shift, open bills, today's takings            |
| GET    | `/pos/branch/:branchId/shift`                   | `payment.read`    | The current shift, if any                          |
| POST   | `/pos/branch/:branchId/shifts`                  | `shift.open`      | Open with a float; one open shift per branch       |
| POST   | `/pos/shifts/:shiftId/close`                    | `shift.close`     | Counted cash → variance recorded, never adjusted   |
| GET    | `/pos/branch/:branchId/summary`                 | `report.read`     | Day totals and the payment mix, from the ledger    |
| GET    | `/pos/branch/:branchId/reconciliation`          | `report.read`     | Cache vs ledger; `ok`, mismatches with detail      |
| POST   | `/bills?branchId=`                              | `bill.create`     | From `orderIds` and/or a `diningSessionId`         |
| GET    | `/bills?branchId=`                              | `bill.read`       | List, filterable by status                         |
| GET    | `/bills/:billId`                                | `bill.read`       | Lines, payments, balance                           |
| POST   | `/bills/:billId/items`                          | `bill.update`     | Add a line; priced by the server                   |
| POST   | `/bills/:billId/discount`                       | `bill.discount`   | Absolute or percent, with a reason                 |
| POST   | `/bills/:billId/void`                           | `bill.void`       | Refused once anything is settled (409)             |
| POST   | `/bills/:billId/split`                          | `bill.update`     | Refused once money is taken or in flight           |
| POST   | `/bills/:billId/payments/cash`                  | `payment.create`  | Amount + tendered → change; receipt issued         |
| POST   | `/bills/:billId/payments`                       | `payment.create`  | Card/other: authorise on the adapter               |
| GET    | `/bills/:billId/payments`                       | `payment.read`    | Payments with their method and receipt             |
| GET    | `/payments/:paymentId`                          | `payment.read`    | Status, provider reference, refunded amount        |
| POST   | `/payments/:paymentId/confirm`                  | `payment.capture` | Authorised → captured (live: webhook only)         |
| POST   | `/payments/:paymentId/cancel`                   | `payment.cancel`  | Authorised/pending → cancelled                     |
| POST   | `/payments/:paymentId/refund`                   | `payment.refund`  | Appends a refund; cannot exceed the remainder      |
| GET    | `/receipts/:receiptId`                          | `payment.read`    | Reads the frozen snapshot, never recomputes        |
| GET    | `/transactions?branchId=&from=&to=&methodCode=` | `report.read`     | The ledger, newest first, with a summary           |
| POST   | `/payments/webhooks/:provider/:organizationId`  | _(signature)_     | HMAC-verified callback; replay-safe                |

## Webhooks

The body is read raw and verified with HMAC-SHA256 against `PAYMENT_WEBHOOK_SECRET`, compared in constant
time. Then — and only then — the event is recorded in `payment_webhook_events`, which is unique on
`(provider, provider_event_id)`.

**Duplicates are keyed on verified deliveries only.** That detail was a real bug: treating any recorded
event id as "already received" let an unsigned probe swallow the genuine signed callback that followed
it. An unsigned body is rejected before it can write anything.

In live mode a card payment reaches `captured` through the callback alone — a browser redirect is not
proof that a card was charged.

To exercise it locally: sign the exact bytes of the body with the secret, then

```bash
curl -X POST http://localhost:4000/api/v1/payments/webhooks/simulated/<organizationId> \
  -H 'content-type: application/json' \
  -H 'x-provider-signature: <hex hmac>' \
  -d '{"id":"evt_1","type":"payment.captured","paymentReference":"sim_ch_…"}'
```

## Screens

Eight routes in `apps/management-web`, linked from the sidebar under **Till**, **Sales ledger** and
**Closing**:

| Route                                  | What it is for                                                    |
| -------------------------------------- | ----------------------------------------------------------------- |
| `/app/pos`                             | Shift open/close float, today's figures, open bills, bill a table |
| `/app/pos/bills/[billId]`              | The bill: frozen lines, add line, discount, split, void, payments |
| `/app/pos/bills/[billId]/payment`      | Method choice, amount, tip; cash with change or card authorise    |
| `/app/pos/payments/[paymentId]`        | Payment status, capture, cancel, link to refund                   |
| `/app/pos/payments/[paymentId]/refund` | Refund with the remaining amount shown and a required reason      |
| `/app/pos/receipts/[receiptId]`        | Reprint from the snapshot (print button, no PDF)                  |
| `/app/pos/transactions`                | The ledger, filterable by method and date                         |
| `/app/pos/closing`                     | Takings, mix, drawer count with variance, reconciliation          |

They were hand-built on the `@restaurant-os/ui` tokens: Google Stitch could not be driven in this
environment (see [`../design/STITCH_MCP.md`](../design/STITCH_MCP.md)), and that is stated rather than
implied.

## Invariants worth knowing before you change something

1. **Never write a card field.** There is no `pan`, `cvv` or `expiry` column, and there must not be. The
   payment row keeps `card_brand` and `card_last4`. `test/payments.test.ts` posts a full PAN and CVV to
   the cash endpoint and asserts neither is stored nor echoed.
2. **Never `UPDATE` a ledger row.** Append. The grants will stop you anyway (`42501`); do not "fix" that by
   granting `UPDATE`.
3. **Never let a reconciler write.** Divergence is information. The closing screen shows it; a human
   decides.
4. **Idempotency is a column, not a convention.** `payments (organization_id, idempotency_key)`,
   `payments (provider, provider_reference)` and `payment_transactions.provider_event_id` are unique.
5. **A refund cannot exceed the capture** — `refunded_amount <= amount` is a check constraint, and the
   service refuses before the database has to.
6. **A shift cannot close twice**, and its variance is recorded, never adjusted away.
7. **Receipts are issued once** (`receipts (payment_id)` unique) and read from the snapshot; a reprint that
   recomputed from live data could disagree with the paper the guest took away.

## Permissions

`payment.read`, `payment.create`, `payment.capture`, `payment.cancel`, `payment.refund`, `bill.create`,
`bill.read`, `bill.update`, `bill.discount`, `bill.void`, `shift.open`, `shift.close`, `report.read`.
Staff hold the daily path (read, take payment, capture, open a shift) but not `payment.refund`,
`bill.void`, `bill.discount` or `shift.close` — handing money back, voiding a bill and closing a drawer
are supervisory acts. The grant map (owner 51, administrator 48, manager 40, staff 21) is asserted in
`packages/database/test/seeds.test.ts` so a role cannot quietly gain one.

## How this was verified

`apps/api/test/payments.test.ts` (12 cases) plus `scripts/acceptance/live-pos.mjs` (**106 checks** against a
running API and a real database): a shift, a bill from live orders, a cash payment with change, a card
payment through authorise → capture on the simulator, a partial refund, a receipt reprint, a split, a
refused void and a close with a variance. Sixteen of those checks read the payloads the eight screens
consume and assert the exact field names, so a renamed field fails the run instead of rendering an empty
card. What is **not** verified: any live provider, any printer or drawer, and any browser-level end-to-end
flow — no browser exists here, so nobody has clicked through the screens.

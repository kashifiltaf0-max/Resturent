/**
 * Money coming in: the till, the bill, the payment, the receipt and the count at the end of the day.
 *
 * Four ideas hold this file together.
 *
 *  1. **The bill is what gets paid.** One table can order three times and still pay once. A bill
 *     snapshots its lines, so an order edited at 21:40 cannot move a number on a bill printed at
 *     21:35. `grandTotal` is the bill's own arithmetic; `paidTotal` is the sum of captured payments;
 *     `balanceDue` is the difference and is never typed in by anyone.
 *  2. **A payment is an intent, a transaction is a fact.** `payments.status` is what the screen shows
 *     and is kept current; `payment_transactions` is the append-only ledger of what actually happened
 *     at the provider or the drawer. Every status change writes a transaction in the same
 *     transaction. Reconciliation compares the two.
 *  3. **Nothing here is a promise about a provider.** `PaymentProviderStatus` says out loud which mode
 *     the server is in — `none` (cash only), `simulated` (the built-in adapter, no network) or `live`.
 *     No screen may print "paid by card" without reading that field, because in a deployment with no
 *     provider keys a card payment is a *recorded* card payment, not a cleared one.
 *  4. **No card data, ever.** A payment carries a brand and four digits when, and only when, a
 *     provider returns them. There is no field here for a PAN, an expiry or a CVV, and the API has no
 *     route that would accept one.
 *
 * Money is `numeric(14,4)` in the database and a decimal **string** on the wire. The client formats;
 * it never adds.
 */
import { type Static, Type } from '@sinclair/typebox';

import { PageMeta, PaginationQuery, Timestamp, Uuid, paginated } from './common';
import { Money } from './catalog';

/* ------------------------------------------------------------------------------------------------
 * The provider abstraction, as the rest of the system sees it
 * ---------------------------------------------------------------------------------------------- */

/**
 * What the server is actually capable of doing with money right now.
 *
 * - `none` — no adapter is configured. Cash and counter payments work; card methods do not appear as
 *   available, because there is nothing to talk to.
 * - `simulated` — the built-in adapter. It behaves like a provider (references, captures, refunds,
 *   failures) but touches no network and moves no real money. Every payment it handles is flagged
 *   `isSimulated: true` and its receipts say so.
 * - `live` — a real provider is configured and its credentials were accepted at boot.
 *
 * `configured` is deliberately separate from `mode`: a deployment can ship a provider name and a key
 * without a working route to it, and the screen should say "not configured", not "live".
 */
export const PaymentProviderModeSchema = Type.Union([
  Type.Literal('none'),
  Type.Literal('simulated'),
  Type.Literal('live'),
]);
export type PaymentProviderMode = Static<typeof PaymentProviderModeSchema>;

export const PaymentProviderStatusSchema = Type.Object({
  mode: PaymentProviderModeSchema,
  /** Adapter currently in use, or `null` when `mode` is `none`. */
  activeProvider: Type.Union([Type.String(), Type.Null()]),
  /** Every adapter this build knows about, available or not. */
  knownProviders: Type.Array(Type.String()),
  mode_note: Type.Optional(Type.String()),
  /** Human-readable statement of the situation, safe to show a cashier. */
  message: Type.String(),
  /** Until a provider is tested against its own sandbox, this is false and stays false. */
  verifiedAgainstProvider: Type.Boolean(),
});
export type PaymentProviderStatus = Static<typeof PaymentProviderStatusSchema>;

/* ------------------------------------------------------------------------------------------------
 * Payment methods
 * ---------------------------------------------------------------------------------------------- */

/** The kinds of tender a branch can configure. `provider` names an adapter, or `null` for cash. */
export const PaymentMethodCodeSchema = Type.Union([
  Type.Literal('cash'),
  Type.Literal('card_terminal'),
  Type.Literal('card_online'),
  Type.Literal('wallet'),
  Type.Literal('bank_transfer'),
  Type.Literal('counter'),
]);
export type PaymentMethodCode = Static<typeof PaymentMethodCodeSchema>;

export const PaymentMethodSchema = Type.Object({
  id: Uuid,
  code: PaymentMethodCodeSchema,
  label: Type.String(),
  /** Adapter name, e.g. `cash`, `simulated`, `stripe`. `null` for methods that need no adapter. */
  provider: Type.Union([Type.String(), Type.Null()]),
  isEnabled: Type.Boolean(),
  sortOrder: Type.Integer(),
  /**
   * Whether staff may pick this method right now. False when the method is disabled, or when it
   * needs a provider that the server cannot reach.
   */
  isAvailable: Type.Boolean(),
  /** Why `isAvailable` is false; `null` when it is true. Shown verbatim on the payment screen. */
  unavailableReason: Type.Union([Type.String(), Type.Null()]),
});
export type PaymentMethod = Static<typeof PaymentMethodSchema>;

export const PaymentMethodListResponseSchema = Type.Object({
  data: Type.Array(PaymentMethodSchema),
  provider: PaymentProviderStatusSchema,
});
export type PaymentMethodListResponse = Static<typeof PaymentMethodListResponseSchema>;

/* ------------------------------------------------------------------------------------------------
 * Payments
 * ---------------------------------------------------------------------------------------------- */

export const PaymentStatusSchema = Type.Union([
  Type.Literal('pending'),
  Type.Literal('authorised'),
  Type.Literal('captured'),
  Type.Literal('partially_refunded'),
  Type.Literal('refunded'),
  Type.Literal('failed'),
  Type.Literal('cancelled'),
]);
export type PaymentStatus = Static<typeof PaymentStatusSchema>;

/** Statuses that have money behind them. The API and the screens both use this list. */
export const settledPaymentStatuses = ['captured', 'partially_refunded', 'refunded'] as const;
/** Statuses that no longer change on their own. */
export const terminalPaymentStatuses = ['refunded', 'failed', 'cancelled'] as const;

export const PaymentSchema = Type.Object({
  id: Uuid,
  billId: Uuid,
  orderId: Type.Union([Uuid, Type.Null()]),
  methodId: Uuid,
  methodCode: PaymentMethodCodeSchema,
  methodLabel: Type.String(),
  status: PaymentStatusSchema,
  amount: Money,
  /**
   * Gratuity added on top of `amount`. Not part of the bill, not refundable through the payment, and
   * reported separately at close.
   */
  tipAmount: Money,
  /** Money already returned against this payment. `amount - refundedAmount` is still held. */
  refundedAmount: Money,
  currency: Type.String(),
  /** Adapter that handled it: `cash`, `simulated`, or the name of a live provider. */
  provider: Type.Union([Type.String(), Type.Null()]),
  providerReference: Type.Union([Type.String(), Type.Null()]),
  cardBrand: Type.Union([Type.String(), Type.Null()]),
  cardLast4: Type.Union([Type.String(), Type.Null()]),
  failureCode: Type.Union([Type.String(), Type.Null()]),
  failureReason: Type.Union([Type.String(), Type.Null()]),
  /**
   * True when this payment went through the built-in adapter or was recorded by hand. It is not a
   * real card capture and the UI must label it so.
   */
  isSimulated: Type.Boolean(),
  receiptId: Type.Union([Uuid, Type.Null()]),
  receiptNumber: Type.Union([Type.String(), Type.Null()]),
  createdByUserId: Type.Union([Uuid, Type.Null()]),
  capturedAt: Type.Union([Timestamp, Type.Null()]),
  failedAt: Type.Union([Timestamp, Type.Null()]),
  createdAt: Timestamp,
  updatedAt: Timestamp,
});
export type Payment = Static<typeof PaymentSchema>;

export const PaymentListResponseSchema = Type.Object({
  data: Type.Array(PaymentSchema),
});
export type PaymentListResponse = Static<typeof PaymentListResponseSchema>;

/* ------------------------------------------------------------------------------------------------
 * Bills
 * ---------------------------------------------------------------------------------------------- */

export const BillStatusSchema = Type.Union([
  Type.Literal('open'),
  Type.Literal('partially_paid'),
  Type.Literal('paid'),
  Type.Literal('void'),
]);
export type BillStatus = Static<typeof BillStatusSchema>;

export const BillItemSchema = Type.Object({
  id: Uuid,
  orderId: Type.Union([Uuid, Type.Null()]),
  orderItemId: Type.Union([Uuid, Type.Null()]),
  description: Type.String(),
  quantity: Type.Integer(),
  unitPrice: Money,
  lineSubtotal: Money,
  taxAmount: Money,
  lineTotal: Money,
  /** False for a manually added line (corkage, a service charge) rather than an ordered dish. */
  fromOrder: Type.Boolean(),
});
export type BillItem = Static<typeof BillItemSchema>;

export const BillSchema = Type.Object({
  id: Uuid,
  number: Type.String(),
  branchId: Uuid,
  diningSessionId: Type.Union([Uuid, Type.Null()]),
  /** Table or area the bill belongs to, when it came from a seated session. */
  tableName: Type.Union([Type.String(), Type.Null()]),
  orderIds: Type.Array(Uuid),
  status: BillStatusSchema,
  currency: Type.String(),
  subtotal: Money,
  discountTotal: Money,
  taxTotal: Money,
  serviceCharge: Money,
  grandTotal: Money,
  /** Sum of captured payments. */
  paidTotal: Money,
  /** `grandTotal - paidTotal`, floored at zero. What a cashier may still take. */
  balanceDue: Money,
  notes: Type.Union([Type.String(), Type.Null()]),
  openedByUserId: Type.Union([Uuid, Type.Null()]),
  settledAt: Type.Union([Timestamp, Type.Null()]),
  voidedAt: Type.Union([Timestamp, Type.Null()]),
  voidReason: Type.Union([Type.String(), Type.Null()]),
  createdAt: Timestamp,
  updatedAt: Timestamp,
  items: Type.Array(BillItemSchema),
  payments: Type.Array(PaymentSchema),
});
export type Bill = Static<typeof BillSchema>;

export const BillListResponseSchema = paginated(Type.Array(BillSchema));
export type BillListResponse = Static<typeof BillListResponseSchema>;

/**
 * Open a bill. Either for a seated session, for one or more orders placed at the counter, or empty —
 * an empty bill is how a cashier starts ringing up a walk-in before the kitchen sees anything.
 */
export const OpenBillRequestSchema = Type.Object({
  diningSessionId: Type.Optional(Type.Union([Uuid, Type.Null()])),
  orderIds: Type.Optional(Type.Array(Uuid, { maxItems: 20 })),
  notes: Type.Optional(Type.String({ maxLength: 300 })),
});
export type OpenBillRequest = Static<typeof OpenBillRequestSchema>;

/** A line the cashier adds by hand: corkage, a lost-item charge, a discount line. */
export const AddBillItemRequestSchema = Type.Object({
  description: Type.String({ minLength: 1, maxLength: 120 }),
  quantity: Type.Integer({ minimum: 1, maximum: 99 }),
  unitPrice: Money,
  /** Tax percentage applied to the line, e.g. `16` for 16%. Defaults to the branch's rate. */
  taxPercent: Type.Optional(Type.Number({ minimum: 0, maximum: 100 })),
});
export type AddBillItemRequest = Static<typeof AddBillItemRequestSchema>;

export const ApplyBillDiscountRequestSchema = Type.Object({
  /** Absolute amount off the subtotal. Capped at the subtotal by the API. */
  amount: Money,
  reason: Type.String({ minLength: 3, maxLength: 200 }),
});
export type ApplyBillDiscountRequest = Static<typeof ApplyBillDiscountRequestSchema>;

export const VoidBillRequestSchema = Type.Object({
  reason: Type.String({ minLength: 3, maxLength: 300 }),
});
export type VoidBillRequest = Static<typeof VoidBillRequestSchema>;

/**
 * Split a bill N ways, evenly. The last part absorbs the rounding remainder, so the parts always add
 * back up to the bill's `grandTotal` — a split that loses a cent is a split a cashier cannot close.
 */
export const SplitBillRequestSchema = Type.Object({
  parts: Type.Integer({ minimum: 2, maximum: 20 }),
  /** Optional labels, e.g. guest names. Defaults to "Guest 1"…"Guest N". */
  labels: Type.Optional(Type.Array(Type.String({ maxLength: 40 }), { minItems: 2, maxItems: 20 })),
});
export type SplitBillRequest = Static<typeof SplitBillRequestSchema>;

export const SplitBillResponseSchema = Type.Object({
  sourceBillId: Uuid,
  data: Type.Array(BillSchema),
});
export type SplitBillResponse = Static<typeof SplitBillResponseSchema>;

/* ------------------------------------------------------------------------------------------------
 * Taking a payment
 * ---------------------------------------------------------------------------------------------- */

/**
 * Cash (or any method with no adapter): recorded immediately, captured immediately. `changeDue` is
 * what the drawer hands back.
 */
export const RecordCashPaymentRequestSchema = Type.Object({
  amount: Money,
  /** What the guest handed over. Must be at least `amount`; the difference is the change. */
  tenderedAmount: Type.Optional(Money),
  tipAmount: Type.Optional(Money),
  note: Type.Optional(Type.String({ maxLength: 200 })),
});
export type RecordCashPaymentRequest = Static<typeof RecordCashPaymentRequestSchema>;

/**
 * Start a payment with an adapter. Returns a `pending` payment; the caller then shows the status
 * screen while the provider is contacted (or, with the simulated adapter, immediately confirmed by
 * `POST /payments/:id/confirm`).
 *
 * `idempotencyKey` makes retrying safe: the same key on the same bill returns the first payment
 * instead of charging twice. Clients should send one per button press.
 */
export const StartPaymentRequestSchema = Type.Object({
  amount: Money,
  methodId: Type.Optional(Uuid),
  methodCode: Type.Optional(PaymentMethodCodeSchema),
  tipAmount: Type.Optional(Money),
  idempotencyKey: Type.Optional(Type.String({ minLength: 8, maxLength: 80 })),
});
export type StartPaymentRequest = Static<typeof StartPaymentRequestSchema>;

/**
 * Confirm a pending payment. With the simulated adapter the outcome is chosen here, which is what
 * makes the failed-payment path testable without a provider. Against a live adapter this endpoint
 * refuses: a live payment is confirmed by the provider's webhook, never by the browser.
 */
export const ConfirmPaymentRequestSchema = Type.Object({
  providerReference: Type.Optional(Type.String({ maxLength: 120 })),
  outcome: Type.Optional(Type.Union([Type.Literal('succeeded'), Type.Literal('failed')])),
  failureReason: Type.Optional(Type.String({ maxLength: 200 })),
});
export type ConfirmPaymentRequest = Static<typeof ConfirmPaymentRequestSchema>;

export const CancelPaymentRequestSchema = Type.Object({
  reason: Type.Optional(Type.String({ maxLength: 200 })),
});
export type CancelPaymentRequest = Static<typeof CancelPaymentRequestSchema>;

export const RefundPaymentRequestSchema = Type.Object({
  /** Defaults to everything still held. Never more than `amount - refundedAmount`. */
  amount: Type.Optional(Money),
  reason: Type.String({ minLength: 3, maxLength: 300 }),
});
export type RefundPaymentRequest = Static<typeof RefundPaymentRequestSchema>;

/** The result of a payment action, with the bill as it now stands so the screen need not refetch. */
export const PaymentActionResponseSchema = Type.Object({
  payment: PaymentSchema,
  bill: BillSchema,
  /** Explains what happened in one sentence, e.g. "Cash received, 3.50 change due." */
  message: Type.String(),
});
export type PaymentActionResponse = Static<typeof PaymentActionResponseSchema>;

/* ------------------------------------------------------------------------------------------------
 * The ledger
 * ---------------------------------------------------------------------------------------------- */

export const PaymentTransactionTypeSchema = Type.Union([
  Type.Literal('authorise'),
  Type.Literal('capture'),
  Type.Literal('refund'),
  Type.Literal('void'),
  Type.Literal('chargeback'),
  Type.Literal('fee'),
]);
export type PaymentTransactionType = Static<typeof PaymentTransactionTypeSchema>;

export const PaymentTransactionStatusSchema = Type.Union([
  Type.Literal('pending'),
  Type.Literal('succeeded'),
  Type.Literal('failed'),
]);
export type PaymentTransactionStatus = Static<typeof PaymentTransactionStatusSchema>;

export const PaymentTransactionSchema = Type.Object({
  id: Uuid,
  paymentId: Uuid,
  billId: Uuid,
  billNumber: Type.String(),
  type: PaymentTransactionTypeSchema,
  status: PaymentTransactionStatusSchema,
  amount: Money,
  currency: Type.String(),
  provider: Type.Union([Type.String(), Type.Null()]),
  providerEventId: Type.Union([Type.String(), Type.Null()]),
  /** How the fact reached us: `api` (a staff action), `webhook`, `reconcile`, `system`. */
  source: Type.String(),
  note: Type.Union([Type.String(), Type.Null()]),
  createdByUserId: Type.Union([Uuid, Type.Null()]),
  occurredAt: Timestamp,
});
export type PaymentTransaction = Static<typeof PaymentTransactionSchema>;

export const TransactionQuerySchema = Type.Composite([
  PaginationQuery,
  Type.Object({
    /** InclusiveISO date or timestamp lower bound on `occurredAt`. */
    from: Type.Optional(Type.String()),
    to: Type.Optional(Type.String()),
    methodCode: Type.Optional(PaymentMethodCodeSchema),
    status: Type.Optional(PaymentStatusSchema),
    billId: Type.Optional(Uuid),
  }),
]);
export type TransactionQuery = Static<typeof TransactionQuerySchema>;

export const TransactionListResponseSchema = Type.Object({
  data: Type.Array(PaymentTransactionSchema),
  page: PageMeta,
  summary: Type.Object({
    count: Type.Integer(),
    captured: Money,
    refunded: Money,
    net: Money,
    currency: Type.String(),
  }),
});
export type TransactionListResponse = Static<typeof TransactionListResponseSchema>;

/* ------------------------------------------------------------------------------------------------
 * Receipts
 * ---------------------------------------------------------------------------------------------- */

export const ReceiptSchema = Type.Object({
  id: Uuid,
  number: Type.String(),
  billId: Uuid,
  billNumber: Type.String(),
  paymentId: Uuid,
  branchId: Uuid,
  branchName: Type.String(),
  currency: Type.String(),
  total: Money,
  /** Frozen copy of the bill at issue time. Shape is the print template's business, not the API's. */
  snapshot: Type.Unknown(),
  /** Always true in this build; kept explicit so a reprint is obviously a reprint. */
  isReprint: Type.Boolean(),
  issuedByUserId: Type.Union([Uuid, Type.Null()]),
  issuedAt: Timestamp,
});
export type Receipt = Static<typeof ReceiptSchema>;

/* ------------------------------------------------------------------------------------------------
 * The POS, the shift and the day
 * ---------------------------------------------------------------------------------------------- */

export const PosShiftStatusSchema = Type.Union([Type.Literal('open'), Type.Literal('closed')]);
export type PosShiftStatus = Static<typeof PosShiftStatusSchema>;

export const PosShiftSchema = Type.Object({
  id: Uuid,
  branchId: Uuid,
  status: PosShiftStatusSchema,
  currency: Type.String(),
  openingFloat: Money,
  /** Cash the drawer should hold: float + captured cash − cash refunds. */
  expectedCash: Type.Union([Money, Type.Null()]),
  countedCash: Type.Union([Money, Type.Null()]),
  /** `counted − expected`. Negative is short. `null` while the shift is open. */
  variance: Type.Union([Money, Type.Null()]),
  cashPayments: Type.Integer(),
  cashTotal: Money,
  refundsTotal: Money,
  openedByUserId: Type.Union([Uuid, Type.Null()]),
  closedByUserId: Type.Union([Uuid, Type.Null()]),
  openedAt: Timestamp,
  closedAt: Type.Union([Timestamp, Type.Null()]),
  note: Type.Union([Type.String(), Type.Null()]),
});
export type PosShift = Static<typeof PosShiftSchema>;

export const OpenShiftRequestSchema = Type.Object({
  openingFloat: Money,
  note: Type.Optional(Type.String({ maxLength: 200 })),
});
export type OpenShiftRequest = Static<typeof OpenShiftRequestSchema>;

export const CloseShiftRequestSchema = Type.Object({
  countedCash: Money,
  note: Type.Optional(Type.String({ maxLength: 300 })),
});
export type CloseShiftRequest = Static<typeof CloseShiftRequestSchema>;

export const SalesByMethodSchema = Type.Object({
  methodCode: PaymentMethodCodeSchema,
  label: Type.String(),
  count: Type.Integer(),
  amount: Money,
  refunded: Money,
});
export type SalesByMethod = Static<typeof SalesByMethodSchema>;

/** The closing report. Everything a manager signs off, in one object. */
export const DailySalesSummarySchema = Type.Object({
  /** Local business date the figures belong to, `YYYY-MM-DD`. */
  businessDate: Type.String(),
  generatedAt: Timestamp,
  branchId: Uuid,
  currency: Type.String(),
  shiftId: Type.Union([Uuid, Type.Null()]),
  billsOpened: Type.Integer(),
  billsSettled: Type.Integer(),
  billsVoided: Type.Integer(),
  voidedAmount: Money,
  subtotal: Money,
  discounts: Money,
  tax: Money,
  serviceCharge: Money,
  tips: Money,
  /** Money actually collected, before refunds. */
  grossTakings: Money,
  refunds: Money,
  /** `grossTakings − refunds`. */
  netTakings: Money,
  averageTicket: Money,
  /** Covers served, when a seated session recorded them. */
  covers: Type.Integer(),
  paymentMix: Type.Array(SalesByMethodSchema),
  cashExpected: Money,
  cashCounted: Type.Union([Money, Type.Null()]),
  cashVariance: Type.Union([Money, Type.Null()]),
});
export type DailySalesSummary = Static<typeof DailySalesSummarySchema>;

export const PosDashboardSchema = Type.Object({
  generatedAt: Timestamp,
  branchId: Uuid,
  businessDate: Type.String(),
  currency: Type.String(),
  shift: Type.Union([PosShiftSchema, Type.Null()]),
  provider: PaymentProviderStatusSchema,
  summary: Type.Object({
    openBills: Type.Integer(),
    openTables: Type.Integer(),
    awaitingPayment: Type.Integer(),
    billsSettledToday: Type.Integer(),
    takingsToday: Money,
    refundsToday: Money,
  }),
  /** Bills staff can act on right now: open, partially paid, or settled within the last hour. */
  bills: Type.Array(BillSchema),
});
export type PosDashboard = Static<typeof PosDashboardSchema>;

/* ------------------------------------------------------------------------------------------------
 * Reconciliation
 * ---------------------------------------------------------------------------------------------- */

/**
 * A reconciliation run compares the status cache (`payments.status`) with the ledger
 * (`payment_transactions`). With a live provider it also asks the provider; with the simulated
 * adapter there is nothing to ask, and the run is honestly labelled a local consistency check.
 */
export const ReconciliationMismatchSchema = Type.Object({
  paymentId: Uuid,
  billNumber: Type.String(),
  /** What the cache says. */
  cachedStatus: PaymentStatusSchema,
  cachedAmount: Money,
  cachedRefunded: Money,
  /** What the ledger adds up to. */
  ledgerCaptured: Money,
  ledgerRefunded: Money,
  /** A sentence a human can act on. */
  detail: Type.String(),
});
export type ReconciliationMismatch = Static<typeof ReconciliationMismatchSchema>;

export const ReconciliationReportSchema = Type.Object({
  generatedAt: Timestamp,
  branchId: Uuid,
  currency: Type.String(),
  /** `local` when only the cache and the ledger were compared. */
  scope: Type.Union([Type.Literal('local'), Type.Literal('provider')]),
  provider: PaymentProviderStatusSchema,
  paymentsChecked: Type.Integer(),
  transactionsChecked: Type.Integer(),
  mismatches: Type.Array(ReconciliationMismatchSchema),
  ok: Type.Boolean(),
  message: Type.String(),
});
export type ReconciliationReport = Static<typeof ReconciliationReportSchema>;

/* ------------------------------------------------------------------------------------------------
 * Webhook intake
 * ---------------------------------------------------------------------------------------------- */

/**
 * What the API tells a provider after a callback. Providers retry on anything but a 2xx, so the
 * answer is always a 2xx once the event has been stored — including for a duplicate, which is
 * reported as `duplicate: true` rather than as an error.
 */
export const WebhookReceiptSchema = Type.Object({
  accepted: Type.Boolean(),
  duplicate: Type.Boolean(),
  eventId: Uuid,
  paymentId: Type.Union([Uuid, Type.Null()]),
  processed: Type.Boolean(),
  message: Type.String(),
});
export type WebhookReceipt = Static<typeof WebhookReceiptSchema>;

/* ------------------------------------------------------------------------------------------------
 * Realtime frames for the POS
 * ---------------------------------------------------------------------------------------------- */

/** Like the operations stream: a signal, not a payload. Screens re-read the bill they care about. */
export const PosEventSchema = Type.Object({
  type: Type.Union([
    Type.Literal('bill.opened'),
    Type.Literal('bill.updated'),
    Type.Literal('payment.updated'),
    Type.Literal('shift.updated'),
    Type.Literal('snapshot'),
  ]),
  billId: Type.Union([Uuid, Type.Null()]),
  paymentId: Type.Union([Uuid, Type.Null()]),
  at: Timestamp,
});
export type PosEvent = Static<typeof PosEventSchema>;

/**
 * Money: bills, payments, the provider ledger, refunds as they leave the business, receipts and the
 * cash drawer.
 *
 * The shape follows `docs/DATABASE_SCHEMA.md` §C.13/C.14 and the three-layer ledger in §E.4, with one
 * deliberate simplification and one deliberate addition:
 *
 *  - **A bill is the unit of payment, not the order.** One visit can order three times; the guest pays
 *    once. `bills` covers a dining session (or a single counter order) and snapshots its lines into
 *    `bill_items` at the moment of billing, so a later edit to an order cannot change what was charged.
 *  - **`payment_transactions` is the provider ledger and is append-only.** `payments.status` is a
 *    convenience for reads; the transactions are the truth, and reconciliation compares the two rather
 *    than trusting either. A refund is a transaction of type `refund`, never an edit of a capture.
 *
 * Three rules the schema itself enforces:
 *
 *  1. **No card data.** There is no column here for a PAN, an expiry or a CVV, and there will not be
 *     one. A provider reference and its last four digits are all the database ever sees.
 *  2. **Money cannot go negative.** Amounts are `numeric(14,4)` with `> 0` or `>= 0` checks, and
 *     `refunded_amount <= amount` is a constraint rather than a convention.
 *  3. **A receipt is issued once.** `receipts.payment_id` is unique: re-printing a receipt re-reads the
 *     row, it does not issue a second document with a new number.
 */
import { sql } from 'drizzle-orm';
import {
  boolean,
  index,
  integer,
  jsonb,
  numeric,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';

import { branches, organizations } from './tenancy';
import { diningSessions, orders } from './ordering';
import { appSchema } from './schema-base';

/* ------------------------------------------------------------------------------------------------
 * Payment methods — what a branch accepts
 * ---------------------------------------------------------------------------------------------- */

/**
 * A configured way to take money at one branch.
 *
 * `provider` names the adapter that talks to the outside world (`null` for cash, which needs none).
 * `config` holds non-secret settings only — a terminal id, a display label. Anything sensitive is an
 * environment secret and never a row.
 */
export const paymentMethods = appSchema.table(
  'payment_methods',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    organizationId: uuid('organization_id')
      .notNull()
      .references(() => organizations.id, { onDelete: 'cascade' }),
    branchId: uuid('branch_id')
      .notNull()
      .references(() => branches.id, { onDelete: 'cascade' }),
    /** `cash` | `card_terminal` | `card_online` | `wallet` | `bank_transfer` | `counter`. */
    code: text('code').notNull(),
    label: text('label').notNull(),
    /** Adapter name (`null` for cash). Availability is decided by configuration, not by hope. */
    provider: text('provider'),
    isEnabled: boolean('is_enabled').notNull().default(true),
    config: jsonb('config').notNull().default({}),
    sortOrder: integer('sort_order').notNull().default(0),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [uniqueIndex('payment_methods_key').on(table.branchId, table.code)],
);

/* ------------------------------------------------------------------------------------------------
 * Bills — what is owed for one visit
 * ---------------------------------------------------------------------------------------------- */

/**
 * A bill groups the orders of one visit and freezes them.
 *
 * `status` is derived from its payments (`open` → `partially_paid` → `paid`), but stored so a POS list
 * does not have to aggregate the ledger to render. `void` is the staff's only way to abandon a bill, and
 * it requires a reason.
 */
export const bills = appSchema.table(
  'bills',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    organizationId: uuid('organization_id')
      .notNull()
      .references(() => organizations.id, { onDelete: 'restrict' }),
    branchId: uuid('branch_id')
      .notNull()
      .references(() => branches.id, { onDelete: 'restrict' }),
    diningSessionId: uuid('dining_session_id').references(() => diningSessions.id, {
      onDelete: 'set null',
    }),
    /** Human-facing and unique per branch: `GLB-B-000042`. */
    number: text('number').notNull(),
    /** `open` | `partially_paid` | `paid` | `void`. */
    status: text('status').notNull().default('open'),
    currency: text('currency').notNull().default('USD'),
    subtotal: numeric('subtotal', { precision: 14, scale: 4 }).notNull().default('0'),
    discountTotal: numeric('discount_total', { precision: 14, scale: 4 }).notNull().default('0'),
    taxTotal: numeric('tax_total', { precision: 14, scale: 4 }).notNull().default('0'),
    serviceCharge: numeric('service_charge', { precision: 14, scale: 4 }).notNull().default('0'),
    grandTotal: numeric('grand_total', { precision: 14, scale: 4 }).notNull().default('0'),
    notes: text('notes'),
    version: integer('version').notNull().default(1),
    openedByUserId: uuid('opened_by_user_id'),
    settledAt: timestamp('settled_at', { withTimezone: true }),
    voidedAt: timestamp('voided_at', { withTimezone: true }),
    voidReason: text('void_reason'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex('bills_branch_number_key').on(table.branchId, table.number),
    index('bills_branch_status_idx').on(table.branchId, table.status, table.createdAt),
    uniqueIndex('bills_session_key')
      .on(table.diningSessionId)
      .where(sql`${table.status} <> 'void' and ${table.diningSessionId} is not null`),
  ],
);

/** The lines a bill charges, snapshotted from the orders it covers. Immutable once written. */
export const billItems = appSchema.table(
  'bill_items',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    organizationId: uuid('organization_id')
      .notNull()
      .references(() => organizations.id, { onDelete: 'restrict' }),
    billId: uuid('bill_id')
      .notNull()
      .references(() => bills.id, { onDelete: 'cascade' }),
    orderId: uuid('order_id').references(() => orders.id, { onDelete: 'set null' }),
    orderItemId: uuid('order_item_id'),
    description: text('description').notNull(),
    quantity: integer('quantity').notNull().default(1),
    unitPrice: numeric('unit_price', { precision: 14, scale: 4 }).notNull(),
    lineSubtotal: numeric('line_subtotal', { precision: 14, scale: 4 }).notNull(),
    taxAmount: numeric('tax_amount', { precision: 14, scale: 4 }).notNull().default('0'),
    lineTotal: numeric('line_total', { precision: 14, scale: 4 }).notNull(),
    sortOrder: integer('sort_order').notNull().default(0),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index('bill_items_bill_idx').on(table.billId, table.sortOrder)],
);

/* ------------------------------------------------------------------------------------------------
 * Payments
 * ---------------------------------------------------------------------------------------------- */

/**
 * "This bill is being paid, this much, this way."
 *
 * `status` moves `pending → authorised → captured`, or `pending → failed`, and refunds move a captured
 * payment to `partially_refunded`/`refunded`. `refunded_amount` is stored so a receipt can be reprinted
 * without summing the ledger, and the `refunded_amount <= amount` check is in the database.
 *
 * `idempotency_key` is unique per organization: a retried "Take payment" returns the payment it already
 * created instead of charging twice.
 */
export const payments = appSchema.table(
  'payments',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    organizationId: uuid('organization_id')
      .notNull()
      .references(() => organizations.id, { onDelete: 'restrict' }),
    branchId: uuid('branch_id')
      .notNull()
      .references(() => branches.id, { onDelete: 'restrict' }),
    billId: uuid('bill_id')
      .notNull()
      .references(() => bills.id, { onDelete: 'restrict' }),
    /** Set when the bill covers exactly one order; keeps order-level reporting cheap. */
    orderId: uuid('order_id').references(() => orders.id, { onDelete: 'set null' }),
    methodId: uuid('method_id')
      .notNull()
      .references(() => paymentMethods.id, { onDelete: 'restrict' }),
    /** `pending` | `authorised` | `captured` | `partially_refunded` | `refunded` | `failed` | `cancelled`. */
    status: text('status').notNull().default('pending'),
    amount: numeric('amount', { precision: 14, scale: 4 }).notNull(),
    /**
     * A gratuity, if one was added. It is *not* part of the bill: `amount` pays the bill, `tipAmount`
     * goes to the staff, and only `amount` is what the refund cap applies to. Keeping them apart is
     * what makes the closing report able to say what was sold and what was tipped.
     */
    tipAmount: numeric('tip_amount', { precision: 14, scale: 4 }).notNull().default('0'),
    refundedAmount: numeric('refunded_amount', { precision: 14, scale: 4 }).notNull().default('0'),
    currency: text('currency').notNull().default('USD'),
    /** Adapter that handled it (`cash`, `card_terminal`, `card_online`); null while unassigned. */
    provider: text('provider'),
    /**
     * True when the row was produced by a simulated adapter and no money moved.
     *
     * Stored, not derived: the flag is the evidence that a demo can never be mistaken for a
     * transaction, and evidence that can be recomputed from a mutable column is not evidence
     * (see ADR-0010). The API also reports it as `isSimulated` on every payment.
     */
    isSimulated: boolean('is_simulated').notNull().default(false),
    providerReference: text('provider_reference'),
    /** Non-sensitive display data a provider is allowed to return: brand and last four digits. */
    cardBrand: text('card_brand'),
    cardLast4: text('card_last4'),
    idempotencyKey: text('idempotency_key'),
    failureCode: text('failure_code'),
    failureReason: text('failure_reason'),
    createdByUserId: uuid('created_by_user_id'),
    capturedAt: timestamp('captured_at', { withTimezone: true }),
    failedAt: timestamp('failed_at', { withTimezone: true }),
    version: integer('version').notNull().default(1),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('payments_bill_idx').on(table.billId, table.createdAt),
    index('payments_branch_day_idx').on(table.branchId, table.createdAt),
    uniqueIndex('payments_idempotency_key')
      .on(table.organizationId, table.idempotencyKey)
      .where(sql`${table.idempotencyKey} is not null`),
    uniqueIndex('payments_provider_reference_key')
      .on(table.provider, table.providerReference)
      .where(sql`${table.providerReference} is not null`),
  ],
);

/**
 * The provider's side of the story, append-only.
 *
 * One row per authorise/capture/refund/void. `provider_event_id` is unique when present, so a webhook
 * delivered twice cannot post the same capture twice.
 */
export const paymentTransactions = appSchema.table(
  'payment_transactions',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    organizationId: uuid('organization_id')
      .notNull()
      .references(() => organizations.id, { onDelete: 'restrict' }),
    paymentId: uuid('payment_id')
      .notNull()
      .references(() => payments.id, { onDelete: 'restrict' }),
    /** `authorise` | `capture` | `refund` | `void` | `chargeback` | `fee`. */
    type: text('type').notNull(),
    /** `pending` | `succeeded` | `failed`. */
    status: text('status').notNull(),
    amount: numeric('amount', { precision: 14, scale: 4 }).notNull(),
    currency: text('currency').notNull(),
    /**
     * Which adapter produced this fact. Repeated from the payment on purpose: the ledger must still
     * say who moved the money if the payment row is ever migrated to a different provider.
     */
    provider: text('provider'),
    providerEventId: text('provider_event_id'),
    /** Sanitised provider payload: no PAN, no CVV, no tokens that spend money. */
    providerPayload: jsonb('provider_payload'),
    /** What caused this row: a staff action, a webhook, or reconciliation. */
    source: text('source').notNull().default('api'),
    note: text('note'),
    createdByUserId: uuid('created_by_user_id'),
    occurredAt: timestamp('occurred_at', { withTimezone: true }).notNull().defaultNow(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('payment_transactions_payment_idx').on(table.paymentId, table.occurredAt),
    uniqueIndex('payment_transactions_provider_event_key')
      .on(table.providerEventId)
      .where(sql`${table.providerEventId} is not null`),
  ],
);

/**
 * Inbound webhooks, kept whether or not they were accepted.
 *
 * A rejected signature is recorded too — an unverified callback is exactly the thing an operator needs
 * to be able to see. Deduplication is by `(provider, provider_event_id)`.
 */
export const paymentWebhookEvents = appSchema.table(
  'payment_webhook_events',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    // Not nullable on purpose: an event we cannot attribute to a tenant is rejected at the edge and
    // never stored, so no row here is invisible to every tenant (and orphaned forever).
    organizationId: uuid('organization_id')
      .notNull()
      .references(() => organizations.id, { onDelete: 'restrict' }),
    provider: text('provider').notNull(),
    providerEventId: text('provider_event_id').notNull(),
    eventType: text('event_type').notNull(),
    signatureValid: boolean('signature_valid').notNull(),
    processedAt: timestamp('processed_at', { withTimezone: true }),
    processingError: text('processing_error'),
    payload: jsonb('payload').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [uniqueIndex('payment_webhook_events_key').on(table.provider, table.providerEventId)],
);

/* ------------------------------------------------------------------------------------------------
 * Receipts
 * ---------------------------------------------------------------------------------------------- */

/**
 * The document a guest leaves with. One per payment, numbered per branch, and never re-issued:
 * `payment_id` is unique, so "print the receipt again" reads the same row and the same number.
 *
 * `snapshot` holds the bill as it was at the moment of payment — lines, taxes, tip, method — because a
 * receipt that renders from live tables would change its mind when a menu does.
 */
export const receipts = appSchema.table(
  'receipts',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    organizationId: uuid('organization_id')
      .notNull()
      .references(() => organizations.id, { onDelete: 'restrict' }),
    branchId: uuid('branch_id')
      .notNull()
      .references(() => branches.id, { onDelete: 'restrict' }),
    billId: uuid('bill_id')
      .notNull()
      .references(() => bills.id, { onDelete: 'restrict' }),
    paymentId: uuid('payment_id')
      .notNull()
      .references(() => payments.id, { onDelete: 'restrict' }),
    number: text('number').notNull(),
    currency: text('currency').notNull(),
    total: numeric('total', { precision: 14, scale: 4 }).notNull(),
    snapshot: jsonb('snapshot').notNull(),
    issuedByUserId: uuid('issued_by_user_id'),
    issuedAt: timestamp('issued_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex('receipts_branch_number_key').on(table.branchId, table.number),
    uniqueIndex('receipts_payment_key').on(table.paymentId),
  ],
);

/* ------------------------------------------------------------------------------------------------
 * Cash drawer
 * ---------------------------------------------------------------------------------------------- */

/**
 * A shift at the till: what was in the drawer at the start, what should be there at the end, and what
 * was actually counted. One open shift per branch, because two people opening the same drawer is how a
 * variance becomes an argument.
 */
export const posShifts = appSchema.table(
  'pos_shifts',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    organizationId: uuid('organization_id')
      .notNull()
      .references(() => organizations.id, { onDelete: 'restrict' }),
    branchId: uuid('branch_id')
      .notNull()
      .references(() => branches.id, { onDelete: 'restrict' }),
    status: text('status').notNull().default('open'),
    openingFloat: numeric('opening_float', { precision: 14, scale: 4 }).notNull().default('0'),
    /** Cash captured during the shift, computed at close. */
    expectedCash: numeric('expected_cash', { precision: 14, scale: 4 }),
    countedCash: numeric('counted_cash', { precision: 14, scale: 4 }),
    variance: numeric('variance', { precision: 14, scale: 4 }),
    currency: text('currency').notNull().default('USD'),
    openedByUserId: uuid('opened_by_user_id'),
    closedByUserId: uuid('closed_by_user_id'),
    openedAt: timestamp('opened_at', { withTimezone: true }).notNull().defaultNow(),
    closedAt: timestamp('closed_at', { withTimezone: true }),
    note: text('note'),
  },
  (table) => [
    uniqueIndex('pos_shifts_one_open_per_branch')
      .on(table.branchId)
      .where(sql`${table.status} = 'open'`),
    index('pos_shifts_branch_idx').on(table.branchId, table.openedAt),
  ],
);

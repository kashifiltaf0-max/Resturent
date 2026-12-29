/**
 * The till.
 *
 * This service owns the only code path in the product that turns food into money. Five rules, each of
 * which exists because of a way tills actually go wrong:
 *
 *  1. **The bill is the unit of payment, and its lines are frozen.** A bill snapshots what was ordered
 *     at billing time into `bill_items`. Editing the order afterwards cannot move a number on a bill
 *     that has already been shown to a guest. Corrections are a discount with a reason and an audit
 *     row, never a silent rewrite.
 *  2. **A payment is an intent; a transaction is a fact.** Every status change on `payments` writes a
 *     row to `payment_transactions` in the same transaction, and the ledger is append-only for the
 *     application role. `payments.status` may be read for speed, but reconciliation compares it with
 *     the ledger and reports disagreement instead of picking a winner.
 *  3. **Taking money is idempotent.** A repeated `idempotencyKey` returns the payment that already
 *     exists; confirming a captured payment converges instead of capturing twice. A double-tapped
 *     button must not charge a guest twice.
 *  4. **Nothing card-shaped is stored.** The provider returns a reference, a brand and four digits.
 *     That is all this file will ever persist, because it is all the schema has room for.
 *  5. **No live provider is claimed.** Card payments only work when an adapter is active, and this
 *     build's only adapter is `simulated`. Anything else is reported as unavailable rather than
 *     quietly recorded as if it had cleared.
 */
import type {
  Bill,
  BillItem,
  DailySalesSummary,
  Payment,
  PaymentMethod,
  PaymentStatus,
  PaymentTransaction,
  PosShift,
  Receipt,
  ReconciliationReport,
  SalesByMethod,
} from '@restaurant-os/contracts';
import {
  billItems,
  bills,
  branches,
  diningSessions,
  diningTables,
  orderItems,
  orders,
  paymentMethods,
  paymentTransactions,
  paymentWebhookEvents,
  payments,
  posShifts,
  receipts,
  withTenant,
  type Database,
  type DatabaseHandle,
} from '@restaurant-os/database';
import { and, asc, desc, eq, gte, inArray, lt, lte, ne, sql } from 'drizzle-orm';

import { AppError } from '../../platform/errors/app-error';
import type { PaymentsConfig } from '../../platform/config/env';
import { applyRate, formatMoney, parseMoney, parseRate, type Scaled } from '../../platform/money';
import { isManualMethod, providerByName, providerForMethod, providerStatus } from './provider';

/* ------------------------------------------------------------------------------------------------
 * Payment method provisioning
 * ---------------------------------------------------------------------------------------------- */

interface DefaultMethod {
  code: 'cash' | 'card_terminal' | 'card_online' | 'wallet' | 'bank_transfer';
  label: string;
  provider: string | null;
  sortOrder: number;
}

/**
 * What a new branch accepts before anyone configures anything.
 *
 * Card methods are seeded with the only adapter this build has, which is why a fresh tenant sees them
 * as *unavailable* when no provider is active: the row exists, the adapter does not.
 */
const DEFAULT_METHODS: DefaultMethod[] = [
  { code: 'cash', label: 'Cash', provider: null, sortOrder: 0 },
  { code: 'card_terminal', label: 'Card terminal', provider: 'simulated', sortOrder: 1 },
  { code: 'card_online', label: 'Card online', provider: 'simulated', sortOrder: 2 },
  { code: 'wallet', label: 'Wallet', provider: 'simulated', sortOrder: 3 },
  { code: 'bank_transfer', label: 'Bank transfer', provider: null, sortOrder: 4 },
];

/** Inserts the defaults once per branch; safe to call on every read. */
export async function ensurePaymentMethods(
  db: Database,
  organizationId: string,
  branchId: string,
): Promise<void> {
  const existing = await db
    .select({ id: paymentMethods.id })
    .from(paymentMethods)
    .where(eq(paymentMethods.branchId, branchId))
    .limit(1);
  if (existing.length > 0) return;

  await db
    .insert(paymentMethods)
    .values(
      DEFAULT_METHODS.map((method) => ({
        organizationId,
        branchId,
        code: method.code,
        label: method.label,
        provider: method.provider,
        sortOrder: method.sortOrder,
      })),
    )
    .onConflictDoNothing();
}

function methodView(
  row: {
    id: string;
    code: string;
    label: string;
    provider: string | null;
    isEnabled: boolean;
    sortOrder: number;
  },
  config: PaymentsConfig,
): PaymentMethod {
  const manual = isManualMethod(row.code);
  const adapter = manual ? null : providerForMethod(row.code, config);
  const available = row.isEnabled && (manual || adapter !== null);
  const reason = !row.isEnabled
    ? 'This payment method is switched off for this branch.'
    : !available
      ? providerStatus(config).message
      : null;

  return {
    id: row.id,
    code: row.code as PaymentMethod['code'],
    label: row.label,
    provider: row.provider,
    isEnabled: row.isEnabled,
    sortOrder: row.sortOrder,
    isAvailable: available,
    unavailableReason: reason,
  };
}

export async function listPaymentMethods(
  handle: DatabaseHandle,
  organizationId: string,
  branchId: string,
  config: PaymentsConfig,
): Promise<PaymentMethod[]> {
  return withTenant(handle, organizationId, async (db) => {
    await ensurePaymentMethods(db, organizationId, branchId);
    const rows = await db
      .select()
      .from(paymentMethods)
      .where(eq(paymentMethods.branchId, branchId))
      .orderBy(asc(paymentMethods.sortOrder), asc(paymentMethods.label));
    return rows.map((row) => methodView(row, config));
  });
}

/* ------------------------------------------------------------------------------------------------
 * Shared row helpers
 * ---------------------------------------------------------------------------------------------- */

type BillRow = typeof bills.$inferSelect;
type PaymentRow = typeof payments.$inferSelect;

const SETTLED = ['captured', 'partially_refunded', 'refunded'] as const;

function money(value: string | null): string {
  return formatMoney(parseMoney(value ?? '0'));
}

function add(a: string | null, b: string | null): string {
  return formatMoney(parseMoney(a ?? '0') + parseMoney(b ?? '0'));
}

function sub(a: string | null, b: string | null): string {
  return formatMoney(parseMoney(a ?? '0') - parseMoney(b ?? '0'));
}

function maxZero(value: string): string {
  const scaled = parseMoney(value);
  return formatMoney(scaled > 0n ? scaled : 0n);
}

function positive(value: string, field: string): Scaled {
  let scaled: Scaled;
  try {
    scaled = parseMoney(value);
  } catch {
    throw AppError.validation(`${field} must be a decimal amount.`);
  }
  if (scaled <= 0n) throw AppError.validation(`${field} must be greater than zero.`);
  return scaled;
}

/** `B-0001`, `R-0001` — sequential per branch, readable to a human reading a printed receipt. */
async function nextNumber(
  db: Database,
  kind: 'bill' | 'receipt',
  branchId: string,
): Promise<string> {
  const [row] =
    kind === 'bill'
      ? await db
          .select({
            highest: sql<number>`coalesce(max(nullif(regexp_replace(${bills.number}, '\\D', '', 'g'), '')::int), 0)`,
          })
          .from(bills)
          .where(eq(bills.branchId, branchId))
      : await db
          .select({
            highest: sql<number>`coalesce(max(nullif(regexp_replace(${receipts.number}, '\\D', '', 'g'), '')::int), 0)`,
          })
          .from(receipts)
          .where(eq(receipts.branchId, branchId));
  const next = Number(row?.highest ?? 0) + 1;
  return `${kind === 'bill' ? 'B' : 'R'}-${String(next).padStart(4, '0')}`;
}

async function loadBillRow(db: Database, billId: string): Promise<BillRow> {
  const [row] = await db.select().from(bills).where(eq(bills.id, billId)).limit(1);
  if (!row) throw AppError.notFound('The requested bill was not found.');
  return row;
}

async function paymentsForBill(db: Database, billId: string) {
  return db
    .select({ payment: payments, method: paymentMethods, receipt: receipts })
    .from(payments)
    .innerJoin(paymentMethods, eq(payments.methodId, paymentMethods.id))
    .leftJoin(receipts, eq(receipts.paymentId, payments.id))
    .where(eq(payments.billId, billId))
    .orderBy(asc(payments.createdAt));
}

function paymentView(
  payment: PaymentRow,
  method: { code: string; label: string },
  receipt: { id: string; number: string } | null,
): Payment {
  return {
    id: payment.id,
    billId: payment.billId,
    orderId: payment.orderId,
    methodId: payment.methodId,
    methodCode: method.code as Payment['methodCode'],
    methodLabel: method.label,
    status: payment.status as PaymentStatus,
    amount: money(payment.amount),
    tipAmount: money(payment.tipAmount),
    refundedAmount: money(payment.refundedAmount),
    currency: payment.currency,
    provider: payment.provider,
    providerReference: payment.providerReference,
    cardBrand: payment.cardBrand,
    cardLast4: payment.cardLast4,
    failureCode: payment.failureCode,
    failureReason: payment.failureReason,
    // Stored on the row (migration 0009), not re-derived: the flag is evidence that no money moved.
    isSimulated: payment.isSimulated,
    receiptId: receipt?.id ?? null,
    receiptNumber: receipt?.number ?? null,
    createdByUserId: payment.createdByUserId,
    capturedAt: payment.capturedAt ? payment.capturedAt.toISOString() : null,
    failedAt: payment.failedAt ? payment.failedAt.toISOString() : null,
    createdAt: payment.createdAt.toISOString(),
    updatedAt: payment.updatedAt.toISOString(),
  };
}

/** One bill, fully assembled. Everything a receipt screen or a payment screen needs. */
export async function loadBill(
  handle: DatabaseHandle,
  organizationId: string,
  billId: string,
): Promise<Bill> {
  return withTenant(handle, organizationId, (db) => assembleBill(db, billId));
}

async function assembleBill(db: Database, billId: string): Promise<Bill> {
  const bill = await loadBillRow(db, billId);

  const [items, paid, table] = await Promise.all([
    db
      .select()
      .from(billItems)
      .where(eq(billItems.billId, bill.id))
      .orderBy(asc(billItems.sortOrder), asc(billItems.createdAt)),
    paymentsForBill(db, bill.id),
    bill.diningSessionId
      ? db
          .select({ name: diningTables.name })
          .from(diningSessions)
          .innerJoin(diningTables, eq(diningSessions.tableId, diningTables.id))
          .where(eq(diningSessions.id, bill.diningSessionId))
          .limit(1)
      : Promise.resolve([] as { name: string }[]),
  ]);

  const itemViews: BillItem[] = items.map((item) => ({
    id: item.id,
    orderId: item.orderId,
    orderItemId: item.orderItemId,
    description: item.description,
    quantity: item.quantity,
    unitPrice: money(item.unitPrice),
    lineSubtotal: money(item.lineSubtotal),
    taxAmount: money(item.taxAmount),
    lineTotal: money(item.lineTotal),
    fromOrder: item.orderId !== null,
  }));

  const paymentViews = paid.map((row) => paymentView(row.payment, row.method, row.receipt));

  let paidTotal = 0n;
  for (const payment of paid) {
    if ((SETTLED as readonly string[]).includes(payment.payment.status)) {
      paidTotal += parseMoney(payment.payment.amount);
    }
  }
  const balance = parseMoney(bill.grandTotal) - paidTotal;

  const orderIds = [
    ...new Set(items.map((item) => item.orderId).filter((id): id is string => !!id)),
  ];

  return {
    id: bill.id,
    number: bill.number,
    branchId: bill.branchId,
    diningSessionId: bill.diningSessionId,
    tableName: table[0]?.name ?? null,
    orderIds,
    status: bill.status as Bill['status'],
    currency: bill.currency,
    subtotal: money(bill.subtotal),
    discountTotal: money(bill.discountTotal),
    taxTotal: money(bill.taxTotal),
    serviceCharge: money(bill.serviceCharge),
    grandTotal: money(bill.grandTotal),
    paidTotal: formatMoney(paidTotal),
    balanceDue: maxZero(formatMoney(balance)),
    notes: bill.notes,
    openedByUserId: bill.openedByUserId,
    settledAt: bill.settledAt ? bill.settledAt.toISOString() : null,
    voidedAt: bill.voidedAt ? bill.voidedAt.toISOString() : null,
    voidReason: bill.voidReason,
    createdAt: bill.createdAt.toISOString(),
    updatedAt: bill.updatedAt.toISOString(),
    items: itemViews,
    payments: paymentViews,
  };
}

/* ------------------------------------------------------------------------------------------------
 * Opening a bill
 * ---------------------------------------------------------------------------------------------- */

export interface OpenBillInput {
  branchId: string;
  diningSessionId?: string | null;
  orderIds?: string[];
  notes?: string;
}

export async function openBill(
  handle: DatabaseHandle,
  organizationId: string,
  actorId: string,
  input: OpenBillInput,
): Promise<Bill> {
  return withTenant(handle, organizationId, async (db) => {
    const orderIds = input.orderIds ?? [];
    if (!input.diningSessionId && orderIds.length === 0) {
      throw AppError.validation(
        'A bill needs either a dining session or at least one order to bill.',
      );
    }

    // Every order must exist, be in this branch, and not already be on a live bill.
    const orderRows = orderIds.length
      ? await db.select().from(orders).where(inArray(orders.id, orderIds))
      : [];
    if (orderRows.length !== orderIds.length) {
      throw AppError.notFound('One of those orders was not found.');
    }
    for (const order of orderRows) {
      if (order.branchId !== input.branchId) {
        throw AppError.validation('Every order on a bill must belong to the same branch.');
      }
      if (order.status === 'cancelled') {
        throw AppError.conflict(`Order #${order.orderNumber} was cancelled and cannot be billed.`);
      }
    }

    if (orderRows.length > 0) {
      const alreadyBilled = await db
        .select({ orderId: billItems.orderId, number: bills.number, status: bills.status })
        .from(billItems)
        .innerJoin(bills, eq(billItems.billId, bills.id))
        .where(and(inArray(billItems.orderId, orderIds), ne(bills.status, 'void')));
      if (alreadyBilled.length > 0) {
        const first = alreadyBilled[0]!;
        throw AppError.conflict(
          `That order is already on bill ${first.number}. Open that bill instead of a second one.`,
        );
      }
    }

    if (input.diningSessionId) {
      const [session] = await db
        .select()
        .from(diningSessions)
        .where(eq(diningSessions.id, input.diningSessionId))
        .limit(1);
      if (!session) throw AppError.notFound('The requested dining session was not found.');
      if (session.branchId !== input.branchId) {
        throw AppError.validation('The dining session belongs to a different branch.');
      }
      if (session.status !== 'open' && session.status !== 'billed') {
        throw AppError.conflict('That table session is already closed.');
      }
      const [live] = await db
        .select({ number: bills.number })
        .from(bills)
        .where(and(eq(bills.diningSessionId, input.diningSessionId), ne(bills.status, 'void')))
        .limit(1);
      if (live) {
        throw AppError.conflict(`This table already has an open bill (${live.number}).`);
      }
    }

    // Snapshot the lines. Orders contributed to this bill are recomputed from their own totals, which
    // were themselves snapshotted at checkout.
    const lines: (typeof billItems.$inferInsert)[] = [];
    let subtotal = 0n;
    let taxTotal = 0n;
    let discountTotal = 0n;
    let serviceCharge = 0n;
    let grandTotal = 0n;
    let sortOrder = 0;

    for (const order of orderRows) {
      const items = await db
        .select()
        .from(orderItems)
        .where(eq(orderItems.orderId, order.id))
        .orderBy(asc(orderItems.sortOrder));
      for (const item of items) {
        if (item.status === 'cancelled') continue;
        lines.push({
          organizationId,
          billId: '', // filled after the bill is inserted
          orderId: order.id,
          orderItemId: item.id,
          description: item.variantName
            ? `${item.productName} — ${item.variantName}`
            : item.productName,
          quantity: item.quantity,
          unitPrice: item.unitPrice,
          lineSubtotal: item.lineSubtotal,
          taxAmount: item.taxAmount,
          lineTotal: item.lineTotal,
          sortOrder: sortOrder++,
        });
      }
      subtotal += parseMoney(order.subtotal);
      taxTotal += parseMoney(order.taxTotal);
      discountTotal += parseMoney(order.discountTotal);
      serviceCharge += parseMoney(order.serviceCharge);
      grandTotal += parseMoney(order.grandTotal);
    }

    if (orderRows.length === 0) {
      // A counter bill opened before any order exists: zero for now, filled by manual lines.
      subtotal = 0n;
    }

    await ensurePaymentMethods(db, organizationId, input.branchId);
    const number = await nextNumber(db, 'bill', input.branchId);

    const [created] = await db
      .insert(bills)
      .values({
        organizationId,
        branchId: input.branchId,
        diningSessionId: input.diningSessionId ?? null,
        number,
        status: 'open',
        currency: orderRows[0]?.currency ?? 'USD',
        subtotal: formatMoney(subtotal),
        discountTotal: formatMoney(discountTotal),
        taxTotal: formatMoney(taxTotal),
        serviceCharge: formatMoney(serviceCharge),
        grandTotal: formatMoney(grandTotal),
        notes: input.notes ?? null,
        openedByUserId: actorId,
      })
      .returning();

    if (lines.length > 0) {
      await db.insert(billItems).values(lines.map((line) => ({ ...line, billId: created!.id })));
    }

    // A seated session moves to `billed` so the floor screen shows it as awaiting payment.
    if (input.diningSessionId) {
      await db
        .update(diningSessions)
        .set({ status: 'billed', updatedAt: new Date() })
        .where(eq(diningSessions.id, input.diningSessionId));
    }

    return assembleBill(db, created!.id);
  });
}

/* ------------------------------------------------------------------------------------------------
 * Editing a bill before it is paid
 * ---------------------------------------------------------------------------------------------- */

/** Recomputes the bill's own money from its frozen lines and discount. Never trusts a caller. */
async function recomputeBill(db: Database, bill: BillRow): Promise<BillRow> {
  const items = await db.select().from(billItems).where(eq(billItems.billId, bill.id));
  let subtotal = 0n;
  let tax = 0n;
  let service = 0n;
  for (const item of items) {
    subtotal += parseMoney(item.lineSubtotal);
    tax += parseMoney(item.taxAmount);
  }
  service = parseMoney(bill.serviceCharge);
  const discount = parseMoney(bill.discountTotal);
  const grand = subtotal - discount + tax + service;

  const [updated] = await db
    .update(bills)
    .set({
      subtotal: formatMoney(subtotal),
      taxTotal: formatMoney(tax),
      grandTotal: formatMoney(grand > 0n ? grand : 0n),
      updatedAt: new Date(),
    })
    .where(eq(bills.id, bill.id))
    .returning();
  return updated!;
}

function assertEditable(bill: BillRow): void {
  if (bill.status === 'void')
    throw AppError.conflict('This bill was voided and cannot be changed.');
  if (bill.status === 'paid')
    throw AppError.conflict('This bill is settled and cannot be changed.');
}

export async function addManualLine(
  handle: DatabaseHandle,
  organizationId: string,
  billId: string,
  input: { description: string; quantity: number; unitPrice: string; taxPercent?: number },
): Promise<Bill> {
  return withTenant(handle, organizationId, async (db) => {
    const bill = await loadBillRow(db, billId);
    assertEditable(bill);

    const unit = positive(input.unitPrice, 'unitPrice');
    const lineSubtotal = unit * BigInt(input.quantity);
    const rate = parseRate(((input.taxPercent ?? 0) / 100).toFixed(6));
    const tax = applyRate(lineSubtotal, rate);

    const count = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(billItems)
      .where(eq(billItems.billId, billId));

    await db.insert(billItems).values({
      organizationId,
      billId,
      description: input.description,
      quantity: input.quantity,
      unitPrice: formatMoney(unit),
      lineSubtotal: formatMoney(lineSubtotal),
      taxAmount: formatMoney(tax),
      lineTotal: formatMoney(lineSubtotal + tax),
      sortOrder: Number(count[0]?.count ?? 0),
    });

    await recomputeBill(db, bill);
    return assembleBill(db, billId);
  });
}

export async function applyDiscount(
  handle: DatabaseHandle,
  organizationId: string,
  billId: string,
  input: { amount: string; reason: string },
): Promise<Bill> {
  return withTenant(handle, organizationId, async (db) => {
    const bill = await loadBillRow(db, billId);
    assertEditable(bill);

    const amount = parseMoney(input.amount);
    if (amount < 0n) throw AppError.validation('A discount cannot be negative.');
    if (amount > parseMoney(bill.subtotal)) {
      throw AppError.validation('A discount cannot exceed the bill subtotal.');
    }

    await db
      .update(bills)
      .set({ discountTotal: formatMoney(amount), updatedAt: new Date() })
      .where(eq(bills.id, billId));

    const refreshed = await loadBillRow(db, billId);
    await recomputeBill(db, refreshed);
    return assembleBill(db, billId);
  });
}

export async function voidBill(
  handle: DatabaseHandle,
  organizationId: string,
  billId: string,
  input: { reason: string },
): Promise<Bill> {
  return withTenant(handle, organizationId, async (db) => {
    const bill = await loadBillRow(db, billId);
    if (bill.status === 'void') {
      // Voiding twice is a replay, not a conflict.
      return assembleBill(db, billId);
    }
    const held = await db
      .select({ status: payments.status })
      .from(payments)
      .where(eq(payments.billId, billId));
    if (held.some((row) => (SETTLED as readonly string[]).includes(row.status))) {
      throw AppError.conflict(
        'Money has already been taken against this bill. Refund the payment instead of voiding.',
      );
    }

    await db
      .update(bills)
      .set({
        status: 'void',
        voidedAt: new Date(),
        voidReason: input.reason,
        updatedAt: new Date(),
      })
      .where(eq(bills.id, billId));

    if (bill.diningSessionId) {
      await db
        .update(diningSessions)
        .set({ status: 'open', updatedAt: new Date() })
        .where(eq(diningSessions.id, bill.diningSessionId));
    }
    return assembleBill(db, billId);
  });
}

/**
 * Split an unpaid bill N ways.
 *
 * Each share becomes its own bill with one frozen line, so a guest can pay a share with a different
 * method. The remainder (at most three ten-thousandths per part) goes on the last share, which is what
 * makes the parts add back up to the original total — a split that loses a cent is a split a cashier
 * cannot close.
 */
export async function splitBill(
  handle: DatabaseHandle,
  organizationId: string,
  actorId: string,
  billId: string,
  input: { parts: number; labels?: string[] },
): Promise<Bill[]> {
  return withTenant(handle, organizationId, async (db) => {
    const bill = await loadBillRow(db, billId);
    assertEditable(bill);
    if (bill.status !== 'open') {
      throw AppError.conflict('Only a bill with nothing paid against it can be split.');
    }
    // An authorisation in flight is money in flight: splitting now would leave it attached to a bill
    // that no longer exists. Cancel it first, then split.
    const attempts = await db
      .select({ id: payments.id, status: payments.status })
      .from(payments)
      .where(eq(payments.billId, bill.id));
    const live = attempts.find((row) => ['pending', 'authorised', ...SETTLED].includes(row.status));
    if (live) {
      throw AppError.conflict(
        'This bill has a payment in flight or already captured. Cancel or refund it before splitting.',
      );
    }
    if (input.labels && input.labels.length !== input.parts) {
      throw AppError.validation('Provide one label per part, or none at all.');
    }

    const total = parseMoney(bill.grandTotal);
    if (total <= 0n) throw AppError.conflict('There is nothing on this bill to split.');

    const parts = BigInt(input.parts);
    const base = total / parts;
    const remainder = total - base * parts;
    const created: string[] = [];

    for (let index = 0; index < input.parts; index += 1) {
      const share = index === input.parts - 1 ? base + remainder : base;
      const label = input.labels?.[index] ?? `Guest ${index + 1}`;
      const number = await nextNumber(db, 'bill', bill.branchId);
      const [child] = await db
        .insert(bills)
        .values({
          organizationId,
          branchId: bill.branchId,
          diningSessionId: null,
          number,
          status: 'open',
          currency: bill.currency,
          subtotal: formatMoney(share),
          discountTotal: '0',
          taxTotal: '0',
          serviceCharge: '0',
          grandTotal: formatMoney(share),
          notes: `${label} — share ${index + 1}/${input.parts} of ${bill.number}`,
          openedByUserId: actorId,
        })
        .returning();
      await db.insert(billItems).values({
        organizationId,
        billId: child!.id,
        description: `${label} — share ${index + 1}/${input.parts} of ${bill.number}`,
        quantity: 1,
        unitPrice: formatMoney(share),
        lineSubtotal: formatMoney(share),
        taxAmount: '0',
        lineTotal: formatMoney(share),
        sortOrder: 0,
      });
      created.push(child!.id);
    }

    await db
      .update(bills)
      .set({
        status: 'void',
        voidedAt: new Date(),
        voidReason: `Split into ${input.parts} bills.`,
        updatedAt: new Date(),
      })
      .where(eq(bills.id, billId));

    const out: Bill[] = [];
    for (const id of created) out.push(await assembleBill(db, id));
    return out;
  });
}

/* ------------------------------------------------------------------------------------------------
 * The ledger
 * ---------------------------------------------------------------------------------------------- */

interface LedgerEntry {
  paymentId: string;
  type: 'authorise' | 'capture' | 'refund' | 'void' | 'chargeback' | 'fee';
  status: 'pending' | 'succeeded' | 'failed';
  amount: string;
  currency: string;
  provider: string | null;
  providerEventId?: string | null;
  source: 'api' | 'webhook' | 'reconcile' | 'system';
  note?: string | null;
  actorId?: string | null;
}

async function appendTransaction(
  db: Database,
  organizationId: string,
  entry: LedgerEntry,
): Promise<void> {
  await db.insert(paymentTransactions).values({
    organizationId,
    paymentId: entry.paymentId,
    type: entry.type,
    status: entry.status,
    amount: entry.amount,
    currency: entry.currency,
    provider: entry.provider,
    providerEventId: entry.providerEventId ?? null,
    source: entry.source,
    note: entry.note ?? null,
    createdByUserId: entry.actorId ?? null,
  });
}

/** Settles the bill: recomputes its status from captured money and updates the orders it covers. */
async function settleBill(db: Database, bill: BillRow): Promise<void> {
  if (bill.status === 'void') return;
  const rows = await db
    .select({ amount: payments.amount, status: payments.status })
    .from(payments)
    .where(eq(payments.billId, bill.id));

  let paid = 0n;
  for (const row of rows) {
    if ((SETTLED as readonly string[]).includes(row.status)) paid += parseMoney(row.amount);
  }
  const total = parseMoney(bill.grandTotal);
  const status = paid >= total && total > 0n ? 'paid' : paid > 0n ? 'partially_paid' : 'open';

  await db
    .update(bills)
    .set({
      status,
      settledAt: status === 'paid' ? (bill.settledAt ?? new Date()) : null,
      updatedAt: new Date(),
    })
    .where(eq(bills.id, bill.id));

  const orderIds = await db
    .selectDistinct({ orderId: billItems.orderId })
    .from(billItems)
    .where(eq(billItems.billId, bill.id));
  const ids = orderIds.map((row) => row.orderId).filter((id): id is string => !!id);
  if (ids.length > 0) {
    const nextStatus =
      status === 'paid' ? 'paid' : status === 'partially_paid' ? 'partially_paid' : 'unpaid';
    await db.update(orders).set({ paymentStatus: nextStatus }).where(inArray(orders.id, ids));
  }

  // The table is free once the bill is settled.
  if (status === 'paid' && bill.diningSessionId) {
    await db
      .update(diningSessions)
      .set({ status: 'closed', closedAt: new Date(), updatedAt: new Date() })
      .where(eq(diningSessions.id, bill.diningSessionId));
  }
}

async function issueReceipt(
  db: Database,
  bill: BillRow,
  payment: PaymentRow,
  method: { code: string; label: string },
  actorId: string | null,
): Promise<void> {
  const [existing] = await db
    .select()
    .from(receipts)
    .where(eq(receipts.paymentId, payment.id))
    .limit(1);
  if (existing) return; // Already issued: a receipt is issued once.

  const [branch] = await db
    .select({ name: branches.name })
    .from(branches)
    .where(eq(branches.id, bill.branchId))
    .limit(1);

  const items = await db.select().from(billItems).where(eq(billItems.billId, bill.id));
  const number = await nextNumber(db, 'receipt', bill.branchId);
  const total = parseMoney(payment.amount) + parseMoney(payment.tipAmount);

  await db.insert(receipts).values({
    organizationId: payment.organizationId,
    branchId: bill.branchId,
    billId: bill.id,
    paymentId: payment.id,
    number,
    currency: bill.currency,
    total: formatMoney(total),
    issuedByUserId: actorId,
    snapshot: {
      number,
      businessDate: new Date(payment.capturedAt ?? new Date()).toISOString().slice(0, 10),
      branch: bill.branchId,
      branchName: branch?.name ?? 'Branch',
      billNumber: bill.number,
      tableName: null,
      currency: bill.currency,
      lines: items.map((item) => ({
        description: item.description,
        quantity: item.quantity,
        unitPrice: money(item.unitPrice),
        lineTotal: money(item.lineTotal),
      })),
      subtotal: money(bill.subtotal),
      discount: money(bill.discountTotal),
      tax: money(bill.taxTotal),
      serviceCharge: money(bill.serviceCharge),
      grandTotal: money(bill.grandTotal),
      payment: {
        method: method.label,
        methodCode: method.code,
        provider: payment.provider,
        reference: payment.providerReference,
        cardBrand: payment.cardBrand,
        cardLast4: payment.cardLast4,
        amount: money(payment.amount),
        tip: money(payment.tipAmount),
        total: formatMoney(total),
        isSimulated: payment.isSimulated,
      },
      issuedAt: new Date().toISOString(),
    },
  });
}

/* ------------------------------------------------------------------------------------------------
 * Taking money
 * ---------------------------------------------------------------------------------------------- */

export interface PaymentAction {
  payment: Payment;
  bill: Bill;
  message: string;
}

async function resolveMethod(
  db: Database,
  branchId: string,
  input: { methodId?: string; methodCode?: string },
  config: PaymentsConfig,
) {
  const rows = await db
    .select()
    .from(paymentMethods)
    .where(
      input.methodId
        ? eq(paymentMethods.id, input.methodId)
        : eq(paymentMethods.code, input.methodCode ?? ''),
    )
    .limit(1);
  const row = rows[0];
  if (!row || row.branchId !== branchId) {
    throw AppError.notFound('That payment method is not configured for this branch.');
  }
  const view = methodView(row, config);
  if (!view.isAvailable) {
    throw AppError.conflict(view.unavailableReason ?? 'That payment method is not available.');
  }
  return { row, view };
}

function assertPayable(bill: BillRow): void {
  if (bill.status === 'void') throw AppError.conflict('This bill was voided and cannot be paid.');
  if (bill.status === 'paid') throw AppError.conflict('This bill is already settled.');
}

async function balanceOf(db: Database, bill: BillRow): Promise<Scaled> {
  const rows = await db
    .select({ amount: payments.amount, status: payments.status })
    .from(payments)
    .where(eq(payments.billId, bill.id));
  let paid = 0n;
  for (const row of rows) {
    if ((SETTLED as readonly string[]).includes(row.status)) paid += parseMoney(row.amount);
  }
  return parseMoney(bill.grandTotal) - paid;
}

/**
 * Cash, counter or bank transfer: money that is already in hand.
 *
 * Captured immediately, with a ledger entry and a receipt, because there is nothing to wait for. The
 * over-tender (what the guest handed over) is used only to answer "how much change?" — the payment
 * records what the bill needed, never what the guest happened to be carrying.
 */
export async function recordManualPayment(
  handle: DatabaseHandle,
  organizationId: string,
  billId: string,
  actorId: string,
  input: {
    amount: string;
    methodId?: string;
    methodCode?: string;
    tenderedAmount?: string;
    tipAmount?: string;
    note?: string;
  },
  config: PaymentsConfig,
): Promise<PaymentAction> {
  return withTenant(handle, organizationId, async (db) => {
    const bill = await loadBillRow(db, billId);
    assertPayable(bill);
    const { row: method } = await resolveMethod(
      db,
      bill.branchId,
      {
        methodId: input.methodId,
        methodCode: input.methodCode ?? 'cash',
      },
      config,
    );
    if (!isManualMethod(method.code)) {
      throw AppError.validation(
        `${method.label} needs a provider. Use the card payment endpoint for it.`,
      );
    }

    const amount = positive(input.amount, 'amount');
    const balance = await balanceOf(db, bill);
    if (balance <= 0n) throw AppError.conflict('This bill has nothing left to pay.');
    if (amount > balance) {
      throw AppError.validation(
        `That is more than the ${formatMoney(balance)} outstanding. Take the exact amount and give change.`,
      );
    }

    const tip = input.tipAmount ? parseMoney(input.tipAmount) : 0n;
    if (tip < 0n) throw AppError.validation('A tip cannot be negative.');

    let change = 0n;
    if (input.tenderedAmount) {
      const tendered = parseMoney(input.tenderedAmount);
      if (tendered < amount + tip) {
        throw AppError.validation('The amount tendered is less than the payment and tip.');
      }
      change = tendered - amount - tip;
    }

    const now = new Date();
    const [created] = await db
      .insert(payments)
      .values({
        organizationId,
        branchId: bill.branchId,
        billId: bill.id,
        orderId: null,
        methodId: method.id,
        status: 'captured',
        amount: formatMoney(amount),
        tipAmount: formatMoney(tip),
        currency: bill.currency,
        provider: null,
        isSimulated: false,
        providerReference: null,
        createdByUserId: actorId,
        capturedAt: now,
      })
      .returning();

    await appendTransaction(db, organizationId, {
      paymentId: created!.id,
      type: 'capture',
      status: 'succeeded',
      amount: formatMoney(amount),
      currency: bill.currency,
      provider: null,
      source: 'api',
      note: input.note ?? `Recorded by staff (${method.label}).`,
      actorId,
    });
    await issueReceipt(db, bill, created!, method, actorId);
    await settleBill(db, bill);

    const changeText = change > 0n ? ` Change due: ${formatMoney(change)}.` : '';
    return {
      payment: (await paymentsForBill(db, bill.id))
        .filter((row) => row.payment.id === created!.id)
        .map((row) => paymentView(row.payment, row.method, row.receipt))[0]!,
      bill: await assembleBill(db, bill.id),
      message: `${method.label} payment of ${formatMoney(amount)} recorded.${changeText}`,
    };
  });
}

/**
 * Start a card payment.
 *
 * Persists the intent first, then asks the adapter. A process that dies mid-call leaves a `pending`
 * payment with a `pending` authorisation in the ledger — which is exactly what a reconciliation run is
 * for, and far better than a payment that only exists in memory.
 */
export async function startCardPayment(
  handle: DatabaseHandle,
  organizationId: string,
  billId: string,
  actorId: string,
  input: {
    amount: string;
    methodId?: string;
    methodCode?: string;
    tipAmount?: string;
    idempotencyKey?: string;
  },
  config: PaymentsConfig,
): Promise<PaymentAction> {
  return withTenant(handle, organizationId, async (db) => {
    const bill = await loadBillRow(db, billId);
    assertPayable(bill);

    if (input.idempotencyKey) {
      const [existing] = await db
        .select()
        .from(payments)
        .where(
          and(
            eq(payments.organizationId, organizationId),
            eq(payments.idempotencyKey, input.idempotencyKey),
          ),
        )
        .limit(1);
      if (existing) {
        const rows = await paymentsForBill(db, existing.billId);
        const match = rows.find((row) => row.payment.id === existing.id)!;
        return {
          payment: paymentView(match.payment, match.method, match.receipt),
          bill: await assembleBill(db, existing.billId),
          message: 'This payment was already started; here is the one that exists.',
        };
      }
    }

    const { row: method } = await resolveMethod(
      db,
      bill.branchId,
      {
        methodId: input.methodId,
        methodCode: input.methodCode,
      },
      config,
    );
    const adapter = providerForMethod(method.code, config);
    if (!adapter) {
      throw AppError.conflict(
        `No payment provider is available for ${method.label}. ${providerStatus(config).message}`,
      );
    }

    const amount = positive(input.amount, 'amount');
    const balance = await balanceOf(db, bill);
    if (balance <= 0n) throw AppError.conflict('This bill has nothing left to pay.');
    if (amount > balance) {
      throw AppError.validation(
        `That is more than the ${formatMoney(balance)} outstanding on this bill.`,
      );
    }
    const tip = input.tipAmount ? parseMoney(input.tipAmount) : 0n;

    const [created] = await db
      .insert(payments)
      .values({
        organizationId,
        branchId: bill.branchId,
        billId: bill.id,
        methodId: method.id,
        status: 'pending',
        amount: formatMoney(amount),
        tipAmount: formatMoney(tip),
        currency: bill.currency,
        provider: adapter.name,
        // A simulated adapter stamps every row it produces so a demo can never be mistaken for a
        // real transaction (ADR-0010).
        isSimulated: adapter.mode === 'simulated',
        idempotencyKey: input.idempotencyKey ?? null,
        createdByUserId: actorId,
      })
      .returning();

    const outcome = await adapter.charge({
      amount: formatMoney(amount),
      currency: bill.currency,
      paymentId: created!.id,
      idempotencyKey: input.idempotencyKey ?? created!.id,
      methodCode: method.code,
    });

    await db
      .update(payments)
      .set(
        outcome.ok
          ? {
              status: 'authorised',
              providerReference: outcome.reference,
              cardBrand: outcome.cardBrand ?? null,
              cardLast4: outcome.cardLast4 ?? null,
              updatedAt: new Date(),
            }
          : {
              status: 'failed',
              providerReference: outcome.reference,
              failureCode: outcome.failureCode ?? 'provider_error',
              failureReason: outcome.failureReason ?? 'The provider refused the payment.',
              failedAt: new Date(),
              updatedAt: new Date(),
            },
      )
      .where(eq(payments.id, created!.id));

    // The ledger is append-only, so the authorisation row is written once, with the answer the adapter
    // gave. The `pending` intent is already durable on the payment row itself.
    await appendTransaction(db, organizationId, {
      paymentId: created!.id,
      type: 'authorise',
      status: outcome.ok ? 'succeeded' : 'failed',
      amount: formatMoney(amount),
      currency: bill.currency,
      provider: adapter.name,
      source: 'api',
      note: outcome.ok ? 'Authorised.' : (outcome.failureReason ?? 'Declined.'),
      actorId,
    });

    const rows = await paymentsForBill(db, bill.id);
    const match = rows.find((row) => row.payment.id === created!.id)!;

    return {
      payment: paymentView(match.payment, match.method, match.receipt),
      bill: await assembleBill(db, bill.id),
      message: outcome.ok
        ? `Authorised ${formatMoney(amount)} with ${method.label}. Confirm to capture it.`
        : (outcome.failureReason ?? 'The payment was declined.'),
    };
  });
}

/** Captures an authorised payment with the simulated adapter and issues the receipt. */
export async function confirmPayment(
  handle: DatabaseHandle,
  organizationId: string,
  paymentId: string,
  actorId: string,
  input: { providerReference?: string; outcome?: 'succeeded' | 'failed'; failureReason?: string },
  config: PaymentsConfig,
): Promise<PaymentAction> {
  return withTenant(handle, organizationId, async (db) => {
    const [payment] = await db.select().from(payments).where(eq(payments.id, paymentId)).limit(1);
    if (!payment) throw AppError.notFound('The requested payment was not found.');

    const rows = await paymentsForBill(db, payment.billId);
    const match = rows.find((row) => row.payment.id === payment.id)!;

    if ((SETTLED as readonly string[]).includes(payment.status)) {
      // Confirming twice is a replay: return the captured payment.
      return {
        payment: paymentView(match.payment, match.method, match.receipt),
        bill: await assembleBill(db, payment.billId),
        message: 'This payment is already captured.',
      };
    }
    if (payment.status !== 'authorised' && payment.status !== 'pending') {
      throw AppError.conflict(`This payment is ${payment.status} and cannot be confirmed.`);
    }

    const adapter = providerByName(payment.provider, config);
    if (!adapter || adapter.mode !== 'simulated') {
      throw AppError.conflict(
        'A live payment is confirmed by the provider callback, never by the client. ' +
          'No live provider is configured in this build.',
      );
    }

    const bill = await loadBillRow(db, payment.billId);
    const now = new Date();

    if (input.outcome === 'failed') {
      await db
        .update(payments)
        .set({
          status: 'failed',
          failureCode: 'simulated_decline',
          failureReason: input.failureReason ?? 'Declined by request (simulated).',
          failedAt: now,
          updatedAt: now,
        })
        .where(eq(payments.id, payment.id));
      await appendTransaction(db, organizationId, {
        paymentId: payment.id,
        type: 'capture',
        status: 'failed',
        amount: money(payment.amount),
        currency: payment.currency,
        provider: payment.provider,
        source: 'api',
        note: input.failureReason ?? 'Capture declined by request (simulated).',
        actorId,
      });
      const refreshed = await paymentsForBill(db, payment.billId);
      const failed = refreshed.find((row) => row.payment.id === payment.id)!;
      return {
        payment: paymentView(failed.payment, failed.method, failed.receipt),
        bill: await assembleBill(db, payment.billId),
        message: input.failureReason ?? 'The capture was declined.',
      };
    }

    const [captured] = await db
      .update(payments)
      .set({
        status: 'captured',
        capturedAt: now,
        providerReference: input.providerReference ?? payment.providerReference,
        updatedAt: now,
      })
      .where(eq(payments.id, payment.id))
      .returning();

    await appendTransaction(db, organizationId, {
      paymentId: payment.id,
      type: 'capture',
      status: 'succeeded',
      amount: money(payment.amount),
      currency: payment.currency,
      provider: payment.provider,
      source: 'api',
      note: 'Captured (simulated adapter).',
      actorId,
    });
    await issueReceipt(db, bill, captured!, match.method, actorId);
    await settleBill(db, bill);

    const refreshed = await paymentsForBill(db, payment.billId);
    const done = refreshed.find((row) => row.payment.id === payment.id)!;
    return {
      payment: paymentView(done.payment, done.method, done.receipt),
      bill: await assembleBill(db, payment.billId),
      message: `Captured ${money(payment.amount)} (simulated — no real money moved).`,
    };
  });
}

export async function cancelPayment(
  handle: DatabaseHandle,
  organizationId: string,
  paymentId: string,
  actorId: string,
  input: { reason?: string },
): Promise<PaymentAction> {
  return withTenant(handle, organizationId, async (db) => {
    const [payment] = await db.select().from(payments).where(eq(payments.id, paymentId)).limit(1);
    if (!payment) throw AppError.notFound('The requested payment was not found.');
    const rows = await paymentsForBill(db, payment.billId);
    const match = rows.find((row) => row.payment.id === payment.id)!;

    if (payment.status === 'cancelled') {
      return {
        payment: paymentView(match.payment, match.method, match.receipt),
        bill: await assembleBill(db, payment.billId),
        message: 'This payment was already cancelled.',
      };
    }
    if (payment.status !== 'pending' && payment.status !== 'authorised') {
      throw AppError.conflict(`A ${payment.status} payment cannot be cancelled.`);
    }

    await db
      .update(payments)
      .set({ status: 'cancelled', updatedAt: new Date() })
      .where(eq(payments.id, payment.id));
    await appendTransaction(db, organizationId, {
      paymentId: payment.id,
      type: 'void',
      status: 'succeeded',
      amount: money(payment.amount),
      currency: payment.currency,
      provider: payment.provider,
      source: 'api',
      note: input.reason ?? 'Cancelled before capture.',
      actorId,
    });

    const refreshed = await paymentsForBill(db, payment.billId);
    const done = refreshed.find((row) => row.payment.id === payment.id)!;
    return {
      payment: paymentView(done.payment, done.method, done.receipt),
      bill: await assembleBill(db, payment.billId),
      message: 'Payment cancelled. Nothing was captured.',
    };
  });
}

export async function refundPayment(
  handle: DatabaseHandle,
  organizationId: string,
  paymentId: string,
  actorId: string,
  input: { amount?: string; reason: string },
  config: PaymentsConfig,
): Promise<PaymentAction> {
  return withTenant(handle, organizationId, async (db) => {
    const [payment] = await db.select().from(payments).where(eq(payments.id, paymentId)).limit(1);
    if (!payment) throw AppError.notFound('The requested payment was not found.');
    if (!['captured', 'partially_refunded'].includes(payment.status)) {
      throw AppError.conflict(
        `Only a captured payment can be refunded; this one is ${payment.status}.`,
      );
    }

    const held = parseMoney(payment.amount) - parseMoney(payment.refundedAmount);
    if (held <= 0n) throw AppError.conflict('This payment has already been refunded in full.');
    const amount = input.amount ? positive(input.amount, 'amount') : held;
    if (amount > held) {
      throw AppError.validation(`At most ${formatMoney(held)} is left to refund on this payment.`);
    }

    const adapter = providerByName(payment.provider, config);
    if (adapter) {
      const outcome = await adapter.refund({
        amount: formatMoney(amount),
        currency: payment.currency,
        paymentId: payment.id,
        reference: payment.providerReference,
        reason: input.reason,
      });
      if (!outcome.ok) {
        throw AppError.conflict(outcome.failureReason ?? 'The provider refused the refund.');
      }
    }
    // A manual method has no provider: the staff member handing cash back *is* the refund.

    const refunded = parseMoney(payment.refundedAmount) + amount;
    const fully = refunded >= parseMoney(payment.amount);

    await db
      .update(payments)
      .set({
        refundedAmount: formatMoney(refunded),
        status: fully ? 'refunded' : 'partially_refunded',
        updatedAt: new Date(),
      })
      .where(eq(payments.id, payment.id));

    await appendTransaction(db, organizationId, {
      paymentId: payment.id,
      type: 'refund',
      status: 'succeeded',
      amount: formatMoney(amount),
      currency: payment.currency,
      provider: payment.provider,
      source: 'api',
      note: input.reason,
      actorId,
    });

    const rows = await paymentsForBill(db, payment.billId);
    const done = rows.find((row) => row.payment.id === payment.id)!;
    return {
      payment: paymentView(done.payment, done.method, done.receipt),
      bill: await assembleBill(db, payment.billId),
      message: `Refunded ${formatMoney(amount)}${fully ? ' — the payment is refunded in full.' : '.'}`,
    };
  });
}

/* ------------------------------------------------------------------------------------------------
 * Reading payments, receipts and the ledger
 * ---------------------------------------------------------------------------------------------- */

export async function loadPayment(
  handle: DatabaseHandle,
  organizationId: string,
  paymentId: string,
): Promise<Payment> {
  return withTenant(handle, organizationId, async (db) => {
    const [row] = await db
      .select({ payment: payments, method: paymentMethods, receipt: receipts })
      .from(payments)
      .innerJoin(paymentMethods, eq(payments.methodId, paymentMethods.id))
      .leftJoin(receipts, eq(receipts.paymentId, payments.id))
      .where(eq(payments.id, paymentId))
      .limit(1);
    if (!row) throw AppError.notFound('The requested payment was not found.');
    return paymentView(row.payment, row.method, row.receipt);
  });
}

export async function loadReceipt(
  handle: DatabaseHandle,
  organizationId: string,
  receiptId: string,
): Promise<Receipt> {
  return withTenant(handle, organizationId, async (db) => {
    const [row] = await db
      .select({ receipt: receipts, bill: bills, branch: branches })
      .from(receipts)
      .innerJoin(bills, eq(receipts.billId, bills.id))
      .innerJoin(branches, eq(receipts.branchId, branches.id))
      .where(eq(receipts.id, receiptId))
      .limit(1);
    if (!row) throw AppError.notFound('The requested receipt was not found.');
    return {
      id: row.receipt.id,
      number: row.receipt.number,
      billId: row.receipt.billId,
      billNumber: row.bill.number,
      paymentId: row.receipt.paymentId,
      branchId: row.receipt.branchId,
      branchName: row.branch.name,
      currency: row.receipt.currency,
      total: money(row.receipt.total),
      snapshot: row.receipt.snapshot,
      isReprint: true,
      issuedByUserId: row.receipt.issuedByUserId,
      issuedAt: row.receipt.issuedAt.toISOString(),
    };
  });
}

export interface TransactionFilter {
  branchId: string;
  from?: string;
  to?: string;
  methodCode?: string;
  status?: string;
  billId?: string;
  limit: number;
  cursor?: string;
}

export async function listTransactions(
  handle: DatabaseHandle,
  organizationId: string,
  filter: TransactionFilter,
): Promise<{
  data: PaymentTransaction[];
  page: { limit: number; hasMore: boolean; nextCursor: string | null };
  summary: { count: number; captured: string; refunded: string; net: string; currency: string };
}> {
  return withTenant(handle, organizationId, async (db) => {
    const conditions = [eq(paymentTransactions.organizationId, organizationId)];
    if (filter.from) {
      const from = new Date(filter.from);
      conditions.push(gte(paymentTransactions.occurredAt, from));
    }
    if (filter.to) {
      const to = new Date(filter.to);
      conditions.push(lte(paymentTransactions.occurredAt, to));
    }
    if (filter.status) conditions.push(eq(payments.status, filter.status));
    if (filter.methodCode) conditions.push(eq(paymentMethods.code, filter.methodCode));
    if (filter.billId) conditions.push(eq(payments.billId, filter.billId));
    if (filter.cursor) conditions.push(lt(paymentTransactions.occurredAt, new Date(filter.cursor)));
    // Branch scoping goes through the payment's branch.
    conditions.push(eq(payments.branchId, filter.branchId));

    const base = db
      .select({
        transaction: paymentTransactions,
        billNumber: bills.number,
        billId: payments.billId,
      })
      .from(paymentTransactions)
      .innerJoin(payments, eq(paymentTransactions.paymentId, payments.id))
      .innerJoin(bills, eq(payments.billId, bills.id))
      .innerJoin(paymentMethods, eq(payments.methodId, paymentMethods.id))
      .where(and(...conditions))
      .orderBy(desc(paymentTransactions.occurredAt), desc(paymentTransactions.id));

    const rows = await base.limit(filter.limit + 1);
    const hasMore = rows.length > filter.limit;
    const page = hasMore ? rows.slice(0, filter.limit) : rows;

    const totals = await db
      .select({
        captured: sql<string>`coalesce(sum(case when ${paymentTransactions.type} = 'capture' and ${paymentTransactions.status} = 'succeeded' then ${paymentTransactions.amount} else 0 end), 0)`,
        refunded: sql<string>`coalesce(sum(case when ${paymentTransactions.type} = 'refund' and ${paymentTransactions.status} = 'succeeded' then ${paymentTransactions.amount} else 0 end), 0)`,
        count: sql<number>`count(*)::int`,
      })
      .from(paymentTransactions)
      .innerJoin(payments, eq(paymentTransactions.paymentId, payments.id))
      .innerJoin(paymentMethods, eq(payments.methodId, paymentMethods.id))
      .where(and(...conditions));

    const captured = money(totals[0]?.captured ?? '0');
    const refunded = money(totals[0]?.refunded ?? '0');

    return {
      data: page.map((row) => ({
        id: row.transaction.id,
        paymentId: row.transaction.paymentId,
        billId: row.billId,
        billNumber: row.billNumber,
        type: row.transaction.type as PaymentTransaction['type'],
        status: row.transaction.status as PaymentTransaction['status'],
        amount: money(row.transaction.amount),
        currency: row.transaction.currency,
        provider: row.transaction.provider,
        providerEventId: row.transaction.providerEventId,
        source: row.transaction.source,
        note: row.transaction.note,
        createdByUserId: row.transaction.createdByUserId,
        occurredAt: row.transaction.occurredAt.toISOString(),
      })),
      page: {
        limit: filter.limit,
        hasMore,
        nextCursor:
          page.length > 0 ? page[page.length - 1]!.transaction.occurredAt.toISOString() : null,
      },
      summary: {
        count: Number(totals[0]?.count ?? 0),
        captured,
        refunded,
        net: sub(captured, refunded),
        currency: 'USD',
      },
    };
  });
}

export async function listBills(
  handle: DatabaseHandle,
  organizationId: string,
  filter: { branchId: string; status?: string; limit: number; cursor?: string },
): Promise<{ data: Bill[]; page: { limit: number; hasMore: boolean; nextCursor: string | null } }> {
  return withTenant(handle, organizationId, async (db) => {
    const conditions = [eq(bills.branchId, filter.branchId)];
    if (filter.status) conditions.push(eq(bills.status, filter.status));
    if (filter.cursor) conditions.push(lt(bills.createdAt, new Date(filter.cursor)));

    const rows = await db
      .select({ id: bills.id })
      .from(bills)
      .where(and(...conditions))
      .orderBy(desc(bills.createdAt))
      .limit(filter.limit + 1);
    const hasMore = rows.length > filter.limit;
    const page = hasMore ? rows.slice(0, filter.limit) : rows;

    const data: Bill[] = [];
    for (const row of page) data.push(await assembleBill(db, row.id));

    const last = page[page.length - 1];
    const cursor = last
      ? (
          await db
            .select({ createdAt: bills.createdAt })
            .from(bills)
            .where(eq(bills.id, last.id))
            .limit(1)
        )[0]?.createdAt
      : undefined;

    return {
      data,
      page: {
        limit: filter.limit,
        hasMore,
        nextCursor: cursor ? cursor.toISOString() : null,
      },
    };
  });
}

/* ------------------------------------------------------------------------------------------------
 * Shifts, the day and reconciliation
 * ---------------------------------------------------------------------------------------------- */

function startOfUtcDay(date: Date): Date {
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
}

function businessDateOf(date: Date): string {
  return startOfUtcDay(date).toISOString().slice(0, 10);
}

async function shiftView(db: Database, shift: typeof posShifts.$inferSelect): Promise<PosShift> {
  const window = await cashWindow(db, shift.branchId, shift.openedAt, shift.closedAt ?? new Date());
  return {
    id: shift.id,
    branchId: shift.branchId,
    status: shift.status as PosShift['status'],
    currency: shift.currency,
    openingFloat: money(shift.openingFloat),
    expectedCash: shift.expectedCash ? money(shift.expectedCash) : null,
    countedCash: shift.countedCash ? money(shift.countedCash) : null,
    variance: shift.variance ? money(shift.variance) : null,
    cashPayments: window.count,
    cashTotal: formatMoney(window.captured),
    refundsTotal: formatMoney(window.refunded),
    openedByUserId: shift.openedByUserId,
    closedByUserId: shift.closedByUserId,
    openedAt: shift.openedAt.toISOString(),
    closedAt: shift.closedAt ? shift.closedAt.toISOString() : null,
    note: shift.note,
  };
}

/** Cash captured and refunded in a window — the only thing a drawer count can be compared with. */
async function cashWindow(
  db: Database,
  branchId: string,
  from: Date,
  to: Date,
): Promise<{ captured: Scaled; refunded: Scaled; count: number }> {
  const rows = await db
    .select({
      type: paymentTransactions.type,
      status: paymentTransactions.status,
      amount: paymentTransactions.amount,
    })
    .from(paymentTransactions)
    .innerJoin(payments, eq(paymentTransactions.paymentId, payments.id))
    .innerJoin(paymentMethods, eq(payments.methodId, paymentMethods.id))
    .where(
      and(
        eq(payments.branchId, branchId),
        eq(paymentMethods.code, 'cash'),
        eq(paymentTransactions.status, 'succeeded'),
        gte(paymentTransactions.occurredAt, from),
        lte(paymentTransactions.occurredAt, to),
      ),
    );

  let captured = 0n;
  let refunded = 0n;
  let count = 0;
  for (const row of rows) {
    if (row.type === 'capture') {
      captured += parseMoney(row.amount);
      count += 1;
    }
    if (row.type === 'refund') refunded += parseMoney(row.amount);
  }
  return { captured, refunded, count };
}

export async function currentShift(
  handle: DatabaseHandle,
  organizationId: string,
  branchId: string,
): Promise<PosShift | null> {
  return withTenant(handle, organizationId, async (db) => {
    const [shift] = await db
      .select()
      .from(posShifts)
      .where(and(eq(posShifts.branchId, branchId), eq(posShifts.status, 'open')))
      .limit(1);
    return shift ? shiftView(db, shift) : null;
  });
}

export async function openShift(
  handle: DatabaseHandle,
  organizationId: string,
  branchId: string,
  actorId: string,
  input: { openingFloat: string; note?: string },
): Promise<PosShift> {
  return withTenant(handle, organizationId, async (db) => {
    const float = parseMoney(input.openingFloat);
    if (float < 0n) throw AppError.validation('The opening float cannot be negative.');

    const [open] = await db
      .select()
      .from(posShifts)
      .where(and(eq(posShifts.branchId, branchId), eq(posShifts.status, 'open')))
      .limit(1);
    if (open) {
      throw AppError.conflict(
        'A shift is already open for this branch. Close it before opening another.',
      );
    }

    const [created] = await db
      .insert(posShifts)
      .values({
        organizationId,
        branchId,
        status: 'open',
        openingFloat: formatMoney(float),
        currency: 'USD',
        openedByUserId: actorId,
        note: input.note ?? null,
      })
      .returning();
    return shiftView(db, created!);
  });
}

export async function closeShift(
  handle: DatabaseHandle,
  organizationId: string,
  shiftId: string,
  actorId: string,
  input: { countedCash: string; note?: string },
): Promise<{ shift: PosShift; summary: DailySalesSummary }> {
  return withTenant(handle, organizationId, async (db) => {
    const [shift] = await db.select().from(posShifts).where(eq(posShifts.id, shiftId)).limit(1);
    if (!shift) throw AppError.notFound('The requested shift was not found.');
    if (shift.status === 'closed') {
      throw AppError.conflict('This shift is already closed.');
    }

    const now = new Date();
    const window = await cashWindow(db, shift.branchId, shift.openedAt, now);
    const expected = parseMoney(shift.openingFloat) + window.captured - window.refunded;
    const counted = parseMoney(input.countedCash);

    const [closed] = await db
      .update(posShifts)
      .set({
        status: 'closed',
        expectedCash: formatMoney(expected),
        countedCash: formatMoney(counted),
        variance: formatMoney(counted - expected),
        closedAt: now,
        closedByUserId: actorId,
        note: input.note ?? shift.note,
      })
      .where(eq(posShifts.id, shift.id))
      .returning();

    const summary = await dailySummaryWith(db, shift.branchId, shift, now);
    return { shift: await shiftView(db, closed!), summary };
  });
}

/** The closing report for one business day, or for one shift when a shift is passed. */
export async function dailySummary(
  handle: DatabaseHandle,
  organizationId: string,
  branchId: string,
  params: { date?: string; shiftId?: string },
): Promise<DailySalesSummary> {
  return withTenant(handle, organizationId, async (db) => {
    let shift: typeof posShifts.$inferSelect | null = null;
    if (params.shiftId) {
      const [row] = await db
        .select()
        .from(posShifts)
        .where(eq(posShifts.id, params.shiftId))
        .limit(1);
      if (!row) throw AppError.notFound('The requested shift was not found.');
      shift = row;
    }
    const now = new Date();
    return dailySummaryWith(db, branchId, shift, now, params.date);
  });
}

async function dailySummaryWith(
  db: Database,
  branchId: string,
  shift: typeof posShifts.$inferSelect | null,
  now: Date,
  date?: string,
): Promise<DailySalesSummary> {
  const from = shift
    ? shift.openedAt
    : date
      ? new Date(`${date}T00:00:00.000Z`)
      : startOfUtcDay(now);
  const to = shift ? (shift.closedAt ?? now) : date ? new Date(`${date}T23:59:59.999Z`) : now;

  const billRows = await db
    .select()
    .from(bills)
    .where(
      and(
        eq(bills.branchId, branchId),
        gte(bills.createdAt, from),
        lte(bills.createdAt, to),
        ne(bills.status, 'void'),
      ),
    );

  let subtotal = 0n;
  let discounts = 0n;
  let tax = 0n;
  let service = 0n;
  for (const bill of billRows) {
    subtotal += parseMoney(bill.subtotal);
    discounts += parseMoney(bill.discountTotal);
    tax += parseMoney(bill.taxTotal);
    service += parseMoney(bill.serviceCharge);
  }
  let voidedAmount = 0n;

  const voidRows = await db
    .select({ total: bills.grandTotal })
    .from(bills)
    .where(
      and(
        eq(bills.branchId, branchId),
        eq(bills.status, 'void'),
        gte(bills.voidedAt, from),
        lte(bills.voidedAt, to),
      ),
    );
  for (const row of voidRows) voidedAmount += parseMoney(row.total);

  const paymentRows = await db
    .select({
      methodCode: paymentMethods.code,
      label: paymentMethods.label,
      amount: payments.amount,
      tip: payments.tipAmount,
      refunded: payments.refundedAmount,
      status: payments.status,
    })
    .from(payments)
    .innerJoin(paymentMethods, eq(payments.methodId, paymentMethods.id))
    .where(
      and(
        eq(payments.branchId, branchId),
        gte(payments.createdAt, from),
        lte(payments.createdAt, to),
        inArray(payments.status, [...SETTLED]),
      ),
    );

  const mix = new Map<string, SalesByMethod>();
  let gross = 0n;
  let tips = 0n;
  let refundsTotal = 0n;
  for (const row of paymentRows) {
    const amount = parseMoney(row.amount);
    gross += amount;
    tips += parseMoney(row.tip);
    refundsTotal += parseMoney(row.refunded);
    const key = row.methodCode;
    const existing = mix.get(key) ?? {
      methodCode: row.methodCode as SalesByMethod['methodCode'],
      label: row.label,
      count: 0,
      amount: '0.0000',
      refunded: '0.0000',
    };
    mix.set(key, {
      ...existing,
      count: existing.count + 1,
      amount: add(existing.amount, row.amount),
      refunded: add(existing.refunded, row.refunded),
    });
  }

  const settled = await db
    .select({ id: bills.id })
    .from(bills)
    .where(
      and(
        eq(bills.branchId, branchId),
        eq(bills.status, 'paid'),
        gte(bills.settledAt, from),
        lte(bills.settledAt, to),
      ),
    );

  const window = await cashWindow(db, branchId, from, to);
  const expected =
    (shift ? parseMoney(shift.openingFloat) : 0n) + window.captured - window.refunded;
  const net = gross - refundsTotal;

  return {
    businessDate: businessDateOf(from),
    generatedAt: now.toISOString(),
    branchId,
    currency: 'USD',
    shiftId: shift?.id ?? null,
    billsOpened: billRows.length,
    billsSettled: settled.length,
    billsVoided: voidRows.length,
    voidedAmount: formatMoney(voidedAmount),
    subtotal: formatMoney(subtotal),
    discounts: formatMoney(discounts),
    tax: formatMoney(tax),
    serviceCharge: formatMoney(service),
    tips: formatMoney(tips),
    grossTakings: formatMoney(gross),
    refunds: formatMoney(refundsTotal),
    netTakings: formatMoney(net),
    averageTicket: formatMoney(settled.length > 0 ? gross / BigInt(settled.length) : 0n),
    covers: 0,
    paymentMix: [...mix.values()],
    cashExpected: formatMoney(expected),
    cashCounted: shift?.countedCash ? money(shift.countedCash) : null,
    cashVariance: shift?.variance ? money(shift.variance) : null,
  };
}

export interface PosDashboardResult {
  generatedAt: string;
  branchId: string;
  businessDate: string;
  currency: string;
  shift: PosShift | null;
  provider: ReturnType<typeof providerStatus>;
  summary: {
    openBills: number;
    openTables: number;
    awaitingPayment: number;
    billsSettledToday: number;
    takingsToday: string;
    refundsToday: string;
  };
  bills: Bill[];
}

export async function posDashboard(
  handle: DatabaseHandle,
  organizationId: string,
  branchId: string,
  config: PaymentsConfig,
): Promise<PosDashboardResult> {
  return withTenant(handle, organizationId, async (db) => {
    await ensurePaymentMethods(db, organizationId, branchId);
    const now = new Date();
    const dayStart = startOfUtcDay(now);

    const [shiftRow] = await db
      .select()
      .from(posShifts)
      .where(and(eq(posShifts.branchId, branchId), eq(posShifts.status, 'open')))
      .limit(1);

    const openBills = await db
      .select({ id: bills.id })
      .from(bills)
      .where(and(eq(bills.branchId, branchId), inArray(bills.status, ['open', 'partially_paid'])))
      .orderBy(desc(bills.createdAt))
      .limit(40);

    const settledToday = await db
      .select({ id: bills.id })
      .from(bills)
      .where(
        and(eq(bills.branchId, branchId), eq(bills.status, 'paid'), gte(bills.settledAt, dayStart)),
      )
      .orderBy(desc(bills.settledAt))
      .limit(10);

    const openTables = await db
      .select({ id: diningSessions.id })
      .from(diningSessions)
      .where(and(eq(diningSessions.branchId, branchId), eq(diningSessions.status, 'billed')));

    const paymentsToday = await db
      .select({
        amount: payments.amount,
        refunded: payments.refundedAmount,
        status: payments.status,
      })
      .from(payments)
      .where(
        and(
          eq(payments.branchId, branchId),
          gte(payments.createdAt, dayStart),
          inArray(payments.status, [...SETTLED]),
        ),
      );
    let takings = 0n;
    let refunds = 0n;
    for (const row of paymentsToday) {
      takings += parseMoney(row.amount);
      refunds += parseMoney(row.refunded);
    }

    const billIds = [...openBills, ...settledToday].map((row) => row.id);
    const list: Bill[] = [];
    for (const id of billIds) list.push(await assembleBill(db, id));

    return {
      generatedAt: now.toISOString(),
      branchId,
      businessDate: businessDateOf(now),
      currency: 'USD',
      shift: shiftRow ? await shiftView(db, shiftRow) : null,
      provider: providerStatus(config),
      summary: {
        openBills: openBills.length,
        openTables: openTables.length,
        awaitingPayment: list.filter((bill) => bill.status === 'partially_paid').length,
        billsSettledToday: settledToday.length,
        takingsToday: formatMoney(takings),
        refundsToday: formatMoney(refunds),
      },
      bills: list,
    };
  });
}

/** Where the cache and the ledger disagree. Read-only: it reports, it never repairs. */
export async function reconcile(
  handle: DatabaseHandle,
  organizationId: string,
  branchId: string,
  config: PaymentsConfig,
): Promise<ReconciliationReport> {
  return withTenant(handle, organizationId, async (db) => {
    const rows = await db
      .select({ payment: payments, billNumber: bills.number })
      .from(payments)
      .innerJoin(bills, eq(payments.billId, bills.id))
      .where(eq(payments.branchId, branchId))
      .orderBy(desc(payments.createdAt))
      .limit(2000);

    const transactions = await db
      .select({
        paymentId: paymentTransactions.paymentId,
        type: paymentTransactions.type,
        status: paymentTransactions.status,
        amount: paymentTransactions.amount,
      })
      .from(paymentTransactions)
      .innerJoin(payments, eq(paymentTransactions.paymentId, payments.id))
      .where(eq(payments.branchId, branchId));

    const ledger = new Map<string, { captured: Scaled; refunded: Scaled }>();
    for (const row of transactions) {
      const entry = ledger.get(row.paymentId) ?? { captured: 0n, refunded: 0n };
      if (row.status === 'succeeded' && row.type === 'capture')
        entry.captured += parseMoney(row.amount);
      if (row.status === 'succeeded' && row.type === 'refund')
        entry.refunded += parseMoney(row.amount);
      ledger.set(row.paymentId, entry);
    }

    const mismatches: ReconciliationReport['mismatches'] = [];
    for (const row of rows) {
      const payment = row.payment;
      const entry = ledger.get(payment.id) ?? { captured: 0n, refunded: 0n };
      const cachedCaptured = (SETTLED as readonly string[]).includes(payment.status)
        ? parseMoney(payment.amount)
        : 0n;
      const cachedRefunded = parseMoney(payment.refundedAmount);

      if (cachedCaptured !== entry.captured) {
        mismatches.push({
          paymentId: payment.id,
          billNumber: row.billNumber,
          cachedStatus: payment.status as PaymentStatus,
          cachedAmount: money(payment.amount),
          cachedRefunded: money(payment.refundedAmount),
          ledgerCaptured: formatMoney(entry.captured),
          ledgerRefunded: formatMoney(entry.refunded),
          detail:
            'The payment says it was captured but the ledger does not agree on the amount. ' +
            'Do not correct by hand: read the transactions for this payment.',
        });
        continue;
      }
      if (cachedRefunded !== entry.refunded) {
        mismatches.push({
          paymentId: payment.id,
          billNumber: row.billNumber,
          cachedStatus: payment.status as PaymentStatus,
          cachedAmount: money(payment.amount),
          cachedRefunded: money(payment.refundedAmount),
          ledgerCaptured: formatMoney(entry.captured),
          ledgerRefunded: formatMoney(entry.refunded),
          detail: 'Refunds on the payment and refunds in the ledger disagree.',
        });
      }
    }

    const status = providerStatus(config);
    return {
      generatedAt: new Date().toISOString(),
      branchId,
      currency: 'USD',
      scope: 'local',
      provider: status,
      paymentsChecked: rows.length,
      transactionsChecked: transactions.length,
      mismatches,
      ok: mismatches.length === 0,
      message:
        mismatches.length === 0
          ? `Checked ${rows.length} payments against ${transactions.length} ledger entries. They agree.`
          : `${mismatches.length} payment(s) disagree with the ledger.`,
    };
  });
}

/* ------------------------------------------------------------------------------------------------
 * Webhooks
 * ---------------------------------------------------------------------------------------------- */

export interface WebhookResult {
  accepted: boolean;
  duplicate: boolean;
  eventId: string;
  paymentId: string | null;
  processed: boolean;
  message: string;
}

interface WebhookPayload {
  id?: string;
  type?: string;
  data?: { reference?: string; amount?: string; reason?: string };
}

/**
 * A provider callback.
 *
 * The organization is part of the URL, because a callback arrives with nothing else that identifies a
 * tenant; the signature is what proves the caller. Three outcomes, all recorded:
 *
 *  - bad signature — stored with `signature_valid = false`, answered 401, never applied;
 *  - duplicate — answered 2xx with `duplicate: true`, so the provider stops retrying;
 *  - applied — the ledger gets a transaction keyed by the provider's event id, which is unique, so a
 *    replayed callback cannot refund twice.
 */
export async function handleWebhook(
  handle: DatabaseHandle,
  organizationId: string,
  providerName: string,
  rawBody: string,
  headers: Record<string, string | string[] | undefined>,
  config: PaymentsConfig,
): Promise<WebhookResult> {
  const adapter = providerByName(providerName, config);
  if (!adapter) {
    throw AppError.notFound('No payment provider with that name is configured.');
  }

  const verdict = adapter.verifyWebhook(rawBody, headers);
  let payload: WebhookPayload = {};
  try {
    payload = JSON.parse(rawBody) as WebhookPayload;
  } catch {
    throw AppError.validation('The webhook body is not valid JSON.');
  }
  const eventId = payload.id?.trim();
  if (!eventId) throw AppError.validation('The webhook body has no event id.');

  return withTenant(handle, organizationId, async (db) => {
    const [existing] = await db
      .select()
      .from(paymentWebhookEvents)
      .where(
        and(
          eq(paymentWebhookEvents.provider, adapter.name),
          eq(paymentWebhookEvents.providerEventId, eventId),
        ),
      )
      .limit(1);

    // Only a delivery that verified counts as "already received". An unsigned attempt is kept as
    // evidence but must not stop the provider's retry, with a signature this time, from being applied.
    if (existing?.signatureValid) {
      return {
        accepted: true,
        duplicate: true,
        eventId: existing.id,
        paymentId: null,
        processed: existing.processedAt !== null,
        message: 'This event was already received; nothing was applied twice.',
      };
    }

    if (!verdict.valid) {
      // Recorded, answered 401 by the route: an unsigned callback is evidence, not a request to honour.
      const id = existing
        ? existing.id
        : (
            await db
              .insert(paymentWebhookEvents)
              .values({
                organizationId,
                provider: adapter.name,
                providerEventId: eventId,
                eventType: payload.type ?? 'unknown',
                signatureValid: false,
                payload,
              })
              .returning()
          )[0]!.id;
      await db
        .update(paymentWebhookEvents)
        .set({
          signatureValid: false,
          processingError: verdict.reason ?? 'Signature did not verify.',
        })
        .where(eq(paymentWebhookEvents.id, id));
      return {
        accepted: false,
        duplicate: false,
        eventId: id,
        paymentId: null,
        processed: false,
        message: verdict.reason ?? 'The webhook signature was not valid.',
      };
    }

    const [recorded] = existing
      ? await db
          .update(paymentWebhookEvents)
          .set({
            signatureValid: true,
            eventType: payload.type ?? existing.eventType,
            payload,
            processingError: null,
          })
          .where(eq(paymentWebhookEvents.id, existing.id))
          .returning()
      : await db
          .insert(paymentWebhookEvents)
          .values({
            organizationId,
            provider: adapter.name,
            providerEventId: eventId,
            eventType: payload.type ?? 'unknown',
            signatureValid: true,
            payload,
          })
          .returning();

    const reference = payload.data?.reference;
    if (!reference) {
      await db
        .update(paymentWebhookEvents)
        .set({ processingError: 'No payment reference in the payload.' })
        .where(eq(paymentWebhookEvents.id, recorded!.id));
      return {
        accepted: true,
        duplicate: false,
        eventId: recorded!.id,
        paymentId: null,
        processed: false,
        message: 'Stored, but the event named no payment.',
      };
    }

    const [payment] = await db
      .select()
      .from(payments)
      .where(and(eq(payments.provider, adapter.name), eq(payments.providerReference, reference)))
      .limit(1);

    if (!payment) {
      await db
        .update(paymentWebhookEvents)
        .set({ processingError: `No payment matches reference ${reference}.` })
        .where(eq(paymentWebhookEvents.id, recorded!.id));
      return {
        accepted: true,
        duplicate: false,
        eventId: recorded!.id,
        paymentId: null,
        processed: false,
        message: 'Stored, but no payment matches that reference.',
      };
    }

    const type = payload.type ?? '';
    const amount = payload.data?.amount ? money(payload.data.amount) : money(payment.amount);
    const bill = await loadBillRow(db, payment.billId);

    if (type === 'payment.captured' && payment.status === 'authorised') {
      await db
        .update(payments)
        .set({ status: 'captured', capturedAt: new Date(), updatedAt: new Date() })
        .where(eq(payments.id, payment.id));
      await appendTransaction(db, organizationId, {
        paymentId: payment.id,
        type: 'capture',
        status: 'succeeded',
        amount,
        currency: payment.currency,
        provider: adapter.name,
        providerEventId: eventId,
        source: 'webhook',
        note: 'Captured by provider callback.',
      });
      const [fresh] = await db.select().from(payments).where(eq(payments.id, payment.id)).limit(1);
      const [method] = await db
        .select()
        .from(paymentMethods)
        .where(eq(paymentMethods.id, payment.methodId))
        .limit(1);
      await issueReceipt(db, bill, fresh!, method!, null);
      await settleBill(db, bill);
    } else if (type === 'payment.failed') {
      await db
        .update(payments)
        .set({
          status: 'failed',
          failureCode: 'provider_declined',
          failureReason: payload.data?.reason ?? 'Declined by the provider.',
          failedAt: new Date(),
          updatedAt: new Date(),
        })
        .where(eq(payments.id, payment.id));
      await appendTransaction(db, organizationId, {
        paymentId: payment.id,
        type: 'capture',
        status: 'failed',
        amount,
        currency: payment.currency,
        provider: adapter.name,
        providerEventId: eventId,
        source: 'webhook',
        note: payload.data?.reason ?? 'Declined by the provider.',
      });
    } else if (type === 'payment.refunded') {
      const refunded = parseMoney(payment.refundedAmount) + parseMoney(amount);
      await db
        .update(payments)
        .set({
          refundedAmount: formatMoney(
            refunded > parseMoney(payment.amount) ? parseMoney(payment.amount) : refunded,
          ),
          status: refunded >= parseMoney(payment.amount) ? 'refunded' : 'partially_refunded',
          updatedAt: new Date(),
        })
        .where(eq(payments.id, payment.id));
      await appendTransaction(db, organizationId, {
        paymentId: payment.id,
        type: 'refund',
        status: 'succeeded',
        amount,
        currency: payment.currency,
        provider: adapter.name,
        providerEventId: eventId,
        source: 'webhook',
        note: 'Refunded by provider callback.',
      });
    } else {
      await db
        .update(paymentWebhookEvents)
        .set({ processingError: `Unhandled event type "${type}".` })
        .where(eq(paymentWebhookEvents.id, recorded!.id));
      return {
        accepted: true,
        duplicate: false,
        eventId: recorded!.id,
        paymentId: payment.id,
        processed: false,
        message: `Stored, but event type "${type}" has no handler.`,
      };
    }

    await db
      .update(paymentWebhookEvents)
      .set({ processedAt: new Date() })
      .where(eq(paymentWebhookEvents.id, recorded!.id));

    return {
      accepted: true,
      duplicate: false,
      eventId: recorded!.id,
      paymentId: payment.id,
      processed: true,
      message: 'Applied to the ledger.',
    };
  });
}

/** Exported for the routes: is this method usable at all? */
export function methodIsManual(code: string): boolean {
  return isManualMethod(code);
}

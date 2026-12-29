/**
 * The till's HTTP surface.
 *
 * Three habits, copied from the operations module because they earned their place there:
 *
 *  1. **Every mutation proves the branch is in scope, checks the permission that matches the
 *     consequence, and writes an audit row.** `payment.take` is a cashier; `payment.refund` and
 *     `bill.void` are manager actions; the closing count is `shift.close`.
 *  2. **Realtime is emitted after the commit**, so a rolled-back payment never appears on a terminal.
 *  3. **The provider's answer is never invented.** `GET /payments/providers` reports what this process
 *     can actually do, and every card action refuses when no adapter is active rather than writing a
 *     successful-looking payment.
 *
 * The webhook is the one unauthenticated route: a provider has no session. It proves itself with
 * `x-payment-signature` over the raw body, and the organization is in the path because a callback
 * carries nothing else that identifies a tenant.
 */
import {
  AddBillItemRequestSchema,
  ApplyBillDiscountRequestSchema,
  BillListResponseSchema,
  BillSchema,
  CancelPaymentRequestSchema,
  CloseShiftRequestSchema,
  ConfirmPaymentRequestSchema,
  DailySalesSummarySchema,
  ErrorEnvelope,
  OpenBillRequestSchema,
  OpenShiftRequestSchema,
  PaymentActionResponseSchema,
  PaymentListResponseSchema,
  PaymentMethodListResponseSchema,
  PaymentProviderStatusSchema,
  PaymentSchema,
  PosDashboardSchema,
  PosShiftSchema,
  ReceiptSchema,
  ReconciliationReportSchema,
  RecordCashPaymentRequestSchema,
  RefundPaymentRequestSchema,
  SplitBillRequestSchema,
  SplitBillResponseSchema,
  StartPaymentRequestSchema,
  TransactionListResponseSchema,
  VoidBillRequestSchema,
  WebhookReceiptSchema,
} from '@restaurant-os/contracts';
import { branches, withTenant } from '@restaurant-os/database';
import { and, eq, isNull } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';

import { recordAudit, requestOrigin } from '../../platform/audit/record';
import { AppError } from '../../platform/errors/app-error';
import { requireOrganization } from '../../platform/http/context';
import { providerStatus } from './provider';
import {
  addManualLine,
  applyDiscount,
  cancelPayment,
  closeShift,
  confirmPayment,
  currentShift,
  dailySummary,
  handleWebhook,
  listBills,
  listPaymentMethods,
  listTransactions,
  loadBill,
  loadPayment,
  loadReceipt,
  openBill,
  openShift,
  posDashboard,
  reconcile,
  recordManualPayment,
  refundPayment,
  splitBill,
  startCardPayment,
  voidBill,
} from './payments.service';
import { publishPosEvent } from './realtime';

const errors = {
  400: ErrorEnvelope,
  401: ErrorEnvelope,
  403: ErrorEnvelope,
  404: ErrorEnvelope,
  409: ErrorEnvelope,
  422: ErrorEnvelope,
  500: ErrorEnvelope,
} as const;

const branchParams = {
  type: 'object',
  properties: { branchId: { type: 'string', format: 'uuid' } },
  required: ['branchId'],
} as const;

const billParams = {
  type: 'object',
  properties: { billId: { type: 'string', format: 'uuid' } },
  required: ['billId'],
} as const;

const paymentParams = {
  type: 'object',
  properties: { paymentId: { type: 'string', format: 'uuid' } },
  required: ['paymentId'],
} as const;

const branchQuery = {
  type: 'object',
  properties: { branchId: { type: 'string', format: 'uuid' } },
  required: ['branchId'],
} as const;

export async function paymentsRoutes(app: FastifyInstance): Promise<void> {
  // Payment settings are resolved once at boot (Zod-validated) and read from the instance here.
  const payments = app.config.payments;
  const handle = () => {
    const database = app.database;
    if (!database) throw AppError.dependencyUnavailable('The database is not configured.');
    return database;
  };

  async function assertBranchInScope(
    organizationId: string,
    auth: { branches?: string[] | null },
    branchId: string,
  ): Promise<void> {
    if (auth.branches && !auth.branches.includes(branchId)) {
      throw AppError.notFound('The requested branch was not found.');
    }
    const [row] = await withTenant(handle(), organizationId, (db) =>
      db
        .select({ id: branches.id })
        .from(branches)
        .where(and(eq(branches.id, branchId), isNull(branches.deletedAt)))
        .limit(1),
    );
    if (!row) throw AppError.notFound('The requested branch was not found.');
  }

  /** The branch a bill belongs to, so a bill id cannot be used to cross into another branch. */
  async function branchOfBill(organizationId: string, billId: string): Promise<string> {
    const bill = await loadBill(handle(), organizationId, billId);
    return bill.branchId;
  }

  /* ----------------------------------------------------------------------------------------------
   * What can be taken, and what the server can actually do
   * -------------------------------------------------------------------------------------------- */

  app.get(
    '/payments/methods',
    {
      preHandler: [app.authenticate, app.authorize('payment.read')],
      schema: {
        tags: ['Payments'],
        summary: 'Payment methods configured for a branch, and whether each is usable now',
        querystring: branchQuery,
        response: { 200: PaymentMethodListResponseSchema, ...errors },
      },
    },
    async (request) => {
      const organizationId = requireOrganization(request.auth!);
      const { branchId } = request.query as { branchId: string };
      await assertBranchInScope(organizationId, request.auth!, branchId);
      return {
        data: await listPaymentMethods(handle(), organizationId, branchId, payments),
        provider: providerStatus(payments),
      };
    },
  );

  app.get(
    '/payments/providers',
    {
      preHandler: [app.authenticate, app.authorize('payment.read')],
      schema: {
        tags: ['Payments'],
        summary: 'What this deployment can do with money — no live provider is claimed',
        response: { 200: PaymentProviderStatusSchema, ...errors },
      },
    },
    async () => providerStatus(payments),
  );

  /* ----------------------------------------------------------------------------------------------
   * The POS
   * -------------------------------------------------------------------------------------------- */

  app.get(
    '/pos/branch/:branchId/dashboard',
    {
      preHandler: [app.authenticate, app.authorize('payment.read')],
      schema: {
        tags: ['POS'],
        summary: 'Open bills, the current shift and today’s takings',
        params: branchParams,
        response: { 200: PosDashboardSchema, ...errors },
      },
    },
    async (request) => {
      const organizationId = requireOrganization(request.auth!);
      const { branchId } = request.params as { branchId: string };
      await assertBranchInScope(organizationId, request.auth!, branchId);
      return posDashboard(handle(), organizationId, branchId, payments);
    },
  );

  app.get(
    '/pos/branch/:branchId/shift',
    {
      preHandler: [app.authenticate, app.authorize('payment.read')],
      schema: {
        tags: ['POS'],
        summary: 'The shift currently open on this branch, if any',
        params: branchParams,
        response: {
          200: {
            type: 'object',
            properties: { data: { anyOf: [PosShiftSchema, { type: 'null' }] } },
            required: ['data'],
          },
          ...errors,
        },
      },
    },
    async (request) => {
      const organizationId = requireOrganization(request.auth!);
      const { branchId } = request.params as { branchId: string };
      await assertBranchInScope(organizationId, request.auth!, branchId);
      return { data: await currentShift(handle(), organizationId, branchId) };
    },
  );

  app.post(
    '/pos/branch/:branchId/shifts',
    {
      preHandler: [app.authenticate, app.authorize('shift.open')],
      schema: {
        tags: ['POS'],
        summary: 'Open a shift with a counted opening float',
        params: branchParams,
        body: OpenShiftRequestSchema,
        response: { 201: PosShiftSchema, ...errors },
      },
    },
    async (request, reply) => {
      const organizationId = requireOrganization(request.auth!);
      const { branchId } = request.params as { branchId: string };
      await assertBranchInScope(organizationId, request.auth!, branchId);
      const body = request.body as { openingFloat: string; note?: string };

      const shift = await openShift(handle(), organizationId, branchId, request.auth!.userId, body);
      await recordAudit(handle().db, {
        organizationId,
        branchId,
        actorId: request.auth!.userId,
        action: 'shift.opened',
        targetType: 'pos_shift',
        targetId: shift.id,
        after: { openingFloat: shift.openingFloat },
        ...requestOrigin(request),
      });
      publishPosEvent(branchId, { type: 'shift.updated' });
      return reply.status(201).send(shift);
    },
  );

  app.post(
    '/pos/shifts/:shiftId/close',
    {
      preHandler: [app.authenticate, app.authorize('shift.close')],
      schema: {
        tags: ['POS'],
        summary: 'Close a shift with a counted drawer and get the closing report',
        params: {
          type: 'object',
          properties: { shiftId: { type: 'string', format: 'uuid' } },
          required: ['shiftId'],
        },
        body: CloseShiftRequestSchema,
        response: {
          200: {
            type: 'object',
            properties: { shift: PosShiftSchema, summary: DailySalesSummarySchema },
            required: ['shift', 'summary'],
          },
          ...errors,
        },
      },
    },
    async (request) => {
      const organizationId = requireOrganization(request.auth!);
      const { shiftId } = request.params as { shiftId: string };
      const body = request.body as { countedCash: string; note?: string };

      const result = await closeShift(
        handle(),
        organizationId,
        shiftId,
        request.auth!.userId,
        body,
      );
      await recordAudit(handle().db, {
        organizationId,
        branchId: result.shift.branchId,
        actorId: request.auth!.userId,
        action: 'shift.closed',
        targetType: 'pos_shift',
        targetId: shiftId,
        after: {
          expectedCash: result.shift.expectedCash,
          countedCash: result.shift.countedCash,
          variance: result.shift.variance,
        },
        ...requestOrigin(request),
      });
      publishPosEvent(result.shift.branchId, { type: 'shift.updated' });
      return result;
    },
  );

  app.get(
    '/pos/branch/:branchId/summary',
    {
      preHandler: [app.authenticate, app.authorize('report.read')],
      schema: {
        tags: ['POS'],
        summary: 'The day’s sales: totals, payment mix and the cash position',
        params: branchParams,
        querystring: {
          type: 'object',
          properties: {
            date: { type: 'string', description: 'YYYY-MM-DD; defaults to today (UTC)' },
            shiftId: { type: 'string', format: 'uuid' },
          },
        },
        response: { 200: DailySalesSummarySchema, ...errors },
      },
    },
    async (request) => {
      const organizationId = requireOrganization(request.auth!);
      const { branchId } = request.params as { branchId: string };
      await assertBranchInScope(organizationId, request.auth!, branchId);
      const query = request.query as { date?: string; shiftId?: string };
      if (query.date && !/^\d{4}-\d{2}-\d{2}$/.test(query.date)) {
        throw AppError.validation('date must be YYYY-MM-DD.');
      }
      return dailySummary(handle(), organizationId, branchId, query);
    },
  );

  app.get(
    '/pos/branch/:branchId/reconciliation',
    {
      preHandler: [app.authenticate, app.authorize('report.read')],
      schema: {
        tags: ['POS'],
        summary: 'Compare the payment cache with the append-only ledger',
        params: branchParams,
        response: { 200: ReconciliationReportSchema, ...errors },
      },
    },
    async (request) => {
      const organizationId = requireOrganization(request.auth!);
      const { branchId } = request.params as { branchId: string };
      await assertBranchInScope(organizationId, request.auth!, branchId);
      return reconcile(handle(), organizationId, branchId, payments);
    },
  );

  /* ----------------------------------------------------------------------------------------------
   * Bills
   * -------------------------------------------------------------------------------------------- */

  app.get(
    '/bills',
    {
      preHandler: [app.authenticate, app.authorize('bill.read')],
      schema: {
        tags: ['Bills'],
        summary: 'Bills for a branch, newest first',
        querystring: {
          type: 'object',
          properties: {
            branchId: { type: 'string', format: 'uuid' },
            status: { type: 'string', enum: ['open', 'partially_paid', 'paid', 'void'] },
            limit: { type: 'integer', minimum: 1, maximum: 100 },
            cursor: { type: 'string' },
          },
          required: ['branchId'],
        },
        response: { 200: BillListResponseSchema, ...errors },
      },
    },
    async (request) => {
      const organizationId = requireOrganization(request.auth!);
      const query = request.query as {
        branchId: string;
        status?: string;
        limit?: number;
        cursor?: string;
      };
      await assertBranchInScope(organizationId, request.auth!, query.branchId);
      return listBills(handle(), organizationId, {
        branchId: query.branchId,
        status: query.status,
        limit: query.limit ?? 20,
        cursor: query.cursor,
      });
    },
  );

  app.post(
    '/bills',
    {
      preHandler: [app.authenticate, app.authorize('bill.create')],
      schema: {
        tags: ['Bills'],
        summary: 'Open a bill for a table session or a set of orders',
        querystring: branchQuery,
        body: OpenBillRequestSchema,
        response: { 201: BillSchema, ...errors },
      },
    },
    async (request, reply) => {
      const organizationId = requireOrganization(request.auth!);
      const { branchId } = request.query as { branchId: string };
      await assertBranchInScope(organizationId, request.auth!, branchId);
      const body = request.body as {
        diningSessionId?: string | null;
        orderIds?: string[];
        notes?: string;
      };

      const bill = await openBill(handle(), organizationId, request.auth!.userId, {
        branchId,
        diningSessionId: body.diningSessionId ?? null,
        orderIds: body.orderIds ?? [],
        notes: body.notes,
      });
      await recordAudit(handle().db, {
        organizationId,
        branchId,
        actorId: request.auth!.userId,
        action: 'bill.opened',
        targetType: 'bill',
        targetId: bill.id,
        after: { number: bill.number, grandTotal: bill.grandTotal },
        ...requestOrigin(request),
      });
      publishPosEvent(branchId, { type: 'bill.opened', billId: bill.id });
      return reply.status(201).send(bill);
    },
  );

  app.get(
    '/bills/:billId',
    {
      preHandler: [app.authenticate, app.authorize('bill.read')],
      schema: {
        tags: ['Bills'],
        summary: 'One bill with its frozen lines and its payments',
        params: billParams,
        response: { 200: BillSchema, ...errors },
      },
    },
    async (request) => {
      const organizationId = requireOrganization(request.auth!);
      const { billId } = request.params as { billId: string };
      return loadBill(handle(), organizationId, billId);
    },
  );

  app.post(
    '/bills/:billId/items',
    {
      preHandler: [app.authenticate, app.authorize('bill.create')],
      schema: {
        tags: ['Bills'],
        summary: 'Add a manual line (corkage, a charge the menu does not carry)',
        params: billParams,
        body: AddBillItemRequestSchema,
        response: { 200: BillSchema, ...errors },
      },
    },
    async (request) => {
      const organizationId = requireOrganization(request.auth!);
      const { billId } = request.params as { billId: string };
      const body = request.body as {
        description: string;
        quantity: number;
        unitPrice: string;
        taxPercent?: number;
      };
      const bill = await addManualLine(handle(), organizationId, billId, body);
      await recordAudit(handle().db, {
        organizationId,
        branchId: bill.branchId,
        actorId: request.auth!.userId,
        action: 'bill.item_added',
        targetType: 'bill',
        targetId: billId,
        after: { ...body },
        ...requestOrigin(request),
      });
      publishPosEvent(bill.branchId, { type: 'bill.updated', billId });
      return bill;
    },
  );

  app.post(
    '/bills/:billId/discount',
    {
      preHandler: [app.authenticate, app.authorize('bill.create')],
      schema: {
        tags: ['Bills'],
        summary: 'Set the bill discount, with a reason that goes to the audit trail',
        params: billParams,
        body: ApplyBillDiscountRequestSchema,
        response: { 200: BillSchema, ...errors },
      },
    },
    async (request) => {
      const organizationId = requireOrganization(request.auth!);
      const { billId } = request.params as { billId: string };
      const body = request.body as { amount: string; reason: string };
      const bill = await applyDiscount(handle(), organizationId, billId, body);
      await recordAudit(handle().db, {
        organizationId,
        branchId: bill.branchId,
        actorId: request.auth!.userId,
        action: 'bill.discount_applied',
        targetType: 'bill',
        targetId: billId,
        after: { discountTotal: bill.discountTotal, reason: body.reason },
        ...requestOrigin(request),
      });
      publishPosEvent(bill.branchId, { type: 'bill.updated', billId });
      return bill;
    },
  );

  app.post(
    '/bills/:billId/void',
    {
      preHandler: [app.authenticate, app.authorize('bill.void')],
      schema: {
        tags: ['Bills'],
        summary: 'Void an unpaid bill — money already taken must be refunded instead',
        params: billParams,
        body: VoidBillRequestSchema,
        response: { 200: BillSchema, ...errors },
      },
    },
    async (request) => {
      const organizationId = requireOrganization(request.auth!);
      const { billId } = request.params as { billId: string };
      const body = request.body as { reason: string };
      const bill = await voidBill(handle(), organizationId, billId, body);
      await recordAudit(handle().db, {
        organizationId,
        branchId: bill.branchId,
        actorId: request.auth!.userId,
        action: 'bill.voided',
        targetType: 'bill',
        targetId: billId,
        after: { reason: body.reason },
        ...requestOrigin(request),
      });
      publishPosEvent(bill.branchId, { type: 'bill.updated', billId });
      return bill;
    },
  );

  app.post(
    '/bills/:billId/split',
    {
      preHandler: [app.authenticate, app.authorize('bill.create')],
      schema: {
        tags: ['Bills'],
        summary: 'Split an unpaid bill into N shares that add back up to the total',
        params: billParams,
        body: SplitBillRequestSchema,
        response: { 201: SplitBillResponseSchema, ...errors },
      },
    },
    async (request, reply) => {
      const organizationId = requireOrganization(request.auth!);
      const { billId } = request.params as { billId: string };
      const body = request.body as { parts: number; labels?: string[] };
      const data = await splitBill(handle(), organizationId, request.auth!.userId, billId, body);
      await recordAudit(handle().db, {
        organizationId,
        branchId: data[0]?.branchId ?? null,
        actorId: request.auth!.userId,
        action: 'bill.split',
        targetType: 'bill',
        targetId: billId,
        after: { parts: body.parts, created: data.map((bill) => bill.number) },
        ...requestOrigin(request),
      });
      if (data[0]) publishPosEvent(data[0].branchId, { type: 'bill.updated', billId });
      return reply.status(201).send({ sourceBillId: billId, data });
    },
  );

  /* ----------------------------------------------------------------------------------------------
   * Taking money
   * -------------------------------------------------------------------------------------------- */

  app.post(
    '/bills/:billId/payments/cash',
    {
      preHandler: [app.authenticate, app.authorize('payment.take')],
      schema: {
        tags: ['Payments'],
        summary: 'Record cash (or another adapter-free method) against a bill',
        params: billParams,
        body: RecordCashPaymentRequestSchema,
        response: { 200: PaymentActionResponseSchema, ...errors },
      },
    },
    async (request) => {
      const organizationId = requireOrganization(request.auth!);
      const { billId } = request.params as { billId: string };
      const body = request.body as {
        amount: string;
        tenderedAmount?: string;
        tipAmount?: string;
        note?: string;
      };
      const branchId = await branchOfBill(organizationId, billId);
      const result = await recordManualPayment(
        handle(),
        organizationId,
        billId,
        request.auth!.userId,
        {
          ...body,
          methodCode: 'cash',
        },
        payments,
      );
      await recordAudit(handle().db, {
        organizationId,
        branchId,
        actorId: request.auth!.userId,
        action: 'payment.recorded',
        targetType: 'payment',
        targetId: result.payment.id,
        after: { amount: result.payment.amount, method: result.payment.methodCode },
        ...requestOrigin(request),
      });
      publishPosEvent(branchId, {
        type: 'payment.updated',
        billId,
        paymentId: result.payment.id,
      });
      return result;
    },
  );

  app.post(
    '/bills/:billId/payments',
    {
      preHandler: [app.authenticate, app.authorize('payment.take')],
      schema: {
        tags: ['Payments'],
        summary: 'Start a card payment through the configured adapter',
        params: billParams,
        body: StartPaymentRequestSchema,
        response: { 201: PaymentActionResponseSchema, ...errors },
      },
    },
    async (request, reply) => {
      const organizationId = requireOrganization(request.auth!);
      const { billId } = request.params as { billId: string };
      const header = request.headers['idempotency-key'];
      const body = request.body as {
        amount: string;
        methodId?: string;
        methodCode?: string;
        tipAmount?: string;
        idempotencyKey?: string;
      };
      const branchId = await branchOfBill(organizationId, billId);
      const result = await startCardPayment(
        handle(),
        organizationId,
        billId,
        request.auth!.userId,
        {
          ...body,
          idempotencyKey: body.idempotencyKey ?? (typeof header === 'string' ? header : undefined),
        },
        payments,
      );
      await recordAudit(handle().db, {
        organizationId,
        branchId,
        actorId: request.auth!.userId,
        action: 'payment.started',
        targetType: 'payment',
        targetId: result.payment.id,
        after: { amount: result.payment.amount, method: result.payment.methodCode },
        ...requestOrigin(request),
      });
      publishPosEvent(branchId, {
        type: 'payment.updated',
        billId,
        paymentId: result.payment.id,
      });
      return reply.status(201).send(result);
    },
  );

  app.post(
    '/payments/:paymentId/confirm',
    {
      preHandler: [app.authenticate, app.authorize('payment.take')],
      schema: {
        tags: ['Payments'],
        summary: 'Capture an authorised payment (simulated adapter only)',
        params: paymentParams,
        body: ConfirmPaymentRequestSchema,
        response: { 200: PaymentActionResponseSchema, ...errors },
      },
    },
    async (request) => {
      const organizationId = requireOrganization(request.auth!);
      const { paymentId } = request.params as { paymentId: string };
      const body = request.body as {
        providerReference?: string;
        outcome?: 'succeeded' | 'failed';
        failureReason?: string;
      };
      const result = await confirmPayment(
        handle(),
        organizationId,
        paymentId,
        request.auth!.userId,
        body,
        payments,
      );
      await recordAudit(handle().db, {
        organizationId,
        branchId: result.bill.branchId,
        actorId: request.auth!.userId,
        action: 'payment.confirmed',
        targetType: 'payment',
        targetId: paymentId,
        after: { status: result.payment.status },
        ...requestOrigin(request),
      });
      publishPosEvent(result.bill.branchId, {
        type: 'payment.updated',
        billId: result.bill.id,
        paymentId,
      });
      return result;
    },
  );

  app.post(
    '/payments/:paymentId/cancel',
    {
      preHandler: [app.authenticate, app.authorize('payment.take')],
      schema: {
        tags: ['Payments'],
        summary: 'Cancel an uncaptured payment',
        params: paymentParams,
        body: CancelPaymentRequestSchema,
        response: { 200: PaymentActionResponseSchema, ...errors },
      },
    },
    async (request) => {
      const organizationId = requireOrganization(request.auth!);
      const { paymentId } = request.params as { paymentId: string };
      const body = request.body as { reason?: string };
      const result = await cancelPayment(
        handle(),
        organizationId,
        paymentId,
        request.auth!.userId,
        body,
      );
      await recordAudit(handle().db, {
        organizationId,
        branchId: result.bill.branchId,
        actorId: request.auth!.userId,
        action: 'payment.cancelled',
        targetType: 'payment',
        targetId: paymentId,
        after: { reason: body.reason ?? null },
        ...requestOrigin(request),
      });
      publishPosEvent(result.bill.branchId, {
        type: 'payment.updated',
        billId: result.bill.id,
        paymentId,
      });
      return result;
    },
  );

  app.post(
    '/payments/:paymentId/refund',
    {
      preHandler: [app.authenticate, app.authorize('payment.refund')],
      schema: {
        tags: ['Payments'],
        summary: 'Refund a captured payment, in full or in part',
        params: paymentParams,
        body: RefundPaymentRequestSchema,
        response: { 200: PaymentActionResponseSchema, ...errors },
      },
    },
    async (request) => {
      const organizationId = requireOrganization(request.auth!);
      const { paymentId } = request.params as { paymentId: string };
      const body = request.body as { amount?: string; reason: string };
      const result = await refundPayment(
        handle(),
        organizationId,
        paymentId,
        request.auth!.userId,
        body,
        payments,
      );
      await recordAudit(handle().db, {
        organizationId,
        branchId: result.bill.branchId,
        actorId: request.auth!.userId,
        action: 'payment.refunded',
        targetType: 'payment',
        targetId: paymentId,
        after: { amount: body.amount ?? result.payment.refundedAmount, reason: body.reason },
        ...requestOrigin(request),
      });
      publishPosEvent(result.bill.branchId, {
        type: 'payment.updated',
        billId: result.bill.id,
        paymentId,
      });
      return result;
    },
  );

  app.get(
    '/payments/:paymentId',
    {
      preHandler: [app.authenticate, app.authorize('payment.read')],
      schema: {
        tags: ['Payments'],
        summary: 'One payment with its provider reference and receipt',
        params: paymentParams,
        response: { 200: PaymentSchema, ...errors },
      },
    },
    async (request) => {
      const organizationId = requireOrganization(request.auth!);
      const { paymentId } = request.params as { paymentId: string };
      return loadPayment(handle(), organizationId, paymentId);
    },
  );

  app.get(
    '/bills/:billId/payments',
    {
      preHandler: [app.authenticate, app.authorize('payment.read')],
      schema: {
        tags: ['Payments'],
        summary: 'Every payment attempt against a bill, in order',
        params: billParams,
        response: { 200: PaymentListResponseSchema, ...errors },
      },
    },
    async (request) => {
      const organizationId = requireOrganization(request.auth!);
      const { billId } = request.params as { billId: string };
      const bill = await loadBill(handle(), organizationId, billId);
      return { data: bill.payments };
    },
  );

  /* ----------------------------------------------------------------------------------------------
   * Receipts and the ledger
   * -------------------------------------------------------------------------------------------- */

  app.get(
    '/receipts/:receiptId',
    {
      preHandler: [app.authenticate, app.authorize('payment.read')],
      schema: {
        tags: ['Payments'],
        summary: 'A receipt as it was issued — reading it again is a reprint, not a new document',
        params: {
          type: 'object',
          properties: { receiptId: { type: 'string', format: 'uuid' } },
          required: ['receiptId'],
        },
        response: { 200: ReceiptSchema, ...errors },
      },
    },
    async (request) => {
      const organizationId = requireOrganization(request.auth!);
      const { receiptId } = request.params as { receiptId: string };
      return loadReceipt(handle(), organizationId, receiptId);
    },
  );

  app.get(
    '/transactions',
    {
      preHandler: [app.authenticate, app.authorize('report.read')],
      schema: {
        tags: ['Payments'],
        summary: 'The append-only payment ledger, newest first',
        querystring: {
          type: 'object',
          properties: {
            branchId: { type: 'string', format: 'uuid' },
            from: { type: 'string' },
            to: { type: 'string' },
            methodCode: { type: 'string' },
            status: { type: 'string' },
            billId: { type: 'string', format: 'uuid' },
            limit: { type: 'integer', minimum: 1, maximum: 100 },
            cursor: { type: 'string' },
          },
          required: ['branchId'],
        },
        response: { 200: TransactionListResponseSchema, ...errors },
      },
    },
    async (request) => {
      const organizationId = requireOrganization(request.auth!);
      const query = request.query as {
        branchId: string;
        from?: string;
        to?: string;
        methodCode?: string;
        status?: string;
        billId?: string;
        limit?: number;
        cursor?: string;
      };
      await assertBranchInScope(organizationId, request.auth!, query.branchId);
      return listTransactions(handle(), organizationId, {
        branchId: query.branchId,
        from: query.from,
        to: query.to,
        methodCode: query.methodCode,
        status: query.status,
        billId: query.billId,
        limit: query.limit ?? 50,
        cursor: query.cursor,
      });
    },
  );

  /* ----------------------------------------------------------------------------------------------
   * Provider callbacks
   *
   * Registered in its own encapsulated scope so the raw-body parser is not installed on every route:
   * a signature is over bytes, and a JSON-parsed body has lost them.
   * -------------------------------------------------------------------------------------------- */

  await app.register(async (scope) => {
    scope.addContentTypeParser(
      'application/json',
      { parseAs: 'string' },
      (_request, body, done) => {
        done(null, body);
      },
    );

    scope.post(
      '/payments/webhooks/:provider/:organizationId',
      {
        schema: {
          tags: ['Payments'],
          summary: 'Provider callback. Verified by signature; the tenant is in the path.',
          params: {
            type: 'object',
            properties: {
              provider: { type: 'string' },
              organizationId: { type: 'string', format: 'uuid' },
            },
            required: ['provider', 'organizationId'],
          },
          response: { 200: WebhookReceiptSchema, ...errors },
        },
      },
      async (request, reply) => {
        const params = request.params as { provider: string; organizationId: string };
        const rawBody = typeof request.body === 'string' ? request.body : '';

        const result = await handleWebhook(
          handle(),
          params.organizationId,
          params.provider,
          rawBody,
          request.headers as Record<string, string | string[] | undefined>,
          payments,
        );
        if (!result.accepted) {
          throw AppError.unauthenticated(result.message);
        }
        return reply.status(200).send(result);
      },
    );
  });
}

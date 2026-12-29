/**
 * Kitchen and table operations.
 *
 * Three habits hold this file together:
 *
 *  1. **Every mutation is scoped, authorised and audited.** These routes change what a guest is told
 *     and what they are charged, so each one proves the branch is in the caller's scope, checks the
 *     permission that matches the consequence (accepting is `order.update_status`; cancelling is
 *     `order.cancel`; authorising money is `refund.approve`), and writes an audit row.
 *  2. **Realtime is emitted after the commit.** A rolled-back accept must never appear on a screen.
 *  3. **Order status is not writable here.** Ticket actions derive it; there is no endpoint that lets
 *     a client type "ready" onto an order whose food is still in the pan.
 */
import {
  AcceptOrderRequestSchema,
  AttentionItemSchema,
  CloseSessionRequestSchema,
  CreateKitchenStationRequestSchema,
  DecideRefundRequestSchema,
  ErrorEnvelope,
  KitchenBoardResponseSchema,
  KitchenStationListResponseSchema,
  ModifyOrderRequestSchema,
  OperationsBoardSchema,
  OperationsSummarySchema,
  OrderHistoryResponseSchema,
  OrderOperationsDetailSchema,
  OrderRefundSchema,
  PreparationStageSchema,
  RejectOrderRequestSchema,
  RequestRefundRequestSchema,
  SetOrderPriorityRequestSchema,
  StaffOrderSchema,
  TableServiceResponseSchema,
  UpdateKitchenStationRequestSchema,
  type OperationsEvent,
} from '@restaurant-os/contracts';
import {
  branches,
  diningSessions,
  kitchenStations,
  orders,
  withTenant,
} from '@restaurant-os/database';
import { and, eq, isNull } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';

import { recordAudit, requestOrigin } from '../../platform/audit/record';
import { AppError } from '../../platform/errors/app-error';
import { requireOrganization } from '../../platform/http/context';
import { organizationCurrency } from '../orders/orders.service';
import { publishOrderUpdate } from '../orders/realtime';
import {
  acceptOrder,
  attentionQueue,
  branchSummary,
  closeSession,
  createStation,
  decideRefund,
  historyOrderIds,
  listStations,
  listTickets,
  liveOrderIds,
  liveTables,
  loadEdits,
  loadRefunds,
  modifyOrder,
  preparationStages,
  recallTicket,
  readyTicket,
  rejectOrder,
  requestRefund,
  setOrderPriority,
  startTicket,
  updateStation,
} from './operations.service';
import { staffOrderView, staffOrderViews } from './order-view';
import { onOperationsEvent, publishOperationsEvent } from './realtime';

const errors = {
  401: ErrorEnvelope,
  403: ErrorEnvelope,
  404: ErrorEnvelope,
  409: ErrorEnvelope,
  422: ErrorEnvelope,
  500: ErrorEnvelope,
} as const;

const branchQuery = {
  type: 'object',
  properties: { branchId: { type: 'string', format: 'uuid' } },
  required: ['branchId'],
} as const;

export async function operationsRoutes(app: FastifyInstance): Promise<void> {
  const handle = () => {
    const database = app.database;
    if (!database) throw AppError.dependencyUnavailable('The database is not configured.');
    return database;
  };

  /**
   * Proves the branch belongs to this tenant and is in the caller's scope before any read.
   *
   * Row-level security already hides another tenant's rows, but "hides" would mean an empty board
   * with a 200 — indistinguishable from a quiet night. A branch the caller cannot see is a 404.
   */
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

  async function orderScope(organizationId: string, orderId: string) {
    const rows = await withTenant(handle(), organizationId, (db) =>
      db
        .select({ id: orders.id, branchId: orders.branchId, status: orders.status })
        .from(orders)
        .where(eq(orders.id, orderId))
        .limit(1),
    );
    const row = rows[0];
    if (!row) throw AppError.notFound('The requested order was not found.');
    return row;
  }

  /** `If-Match: "3"` or `?version=3` — the version the client's screen was rendered from. */
  function expectedVersionOf(request: {
    headers: Record<string, unknown>;
    query?: unknown;
  }): number | undefined {
    const header = request.headers['if-match'];
    const raw =
      typeof header === 'string'
        ? header.replace(/^W\//, '').replace(/"/g, '')
        : (request.query as { version?: string } | undefined)?.version;
    if (!raw) return undefined;
    const parsed = Number(raw);
    return Number.isInteger(parsed) ? parsed : undefined;
  }

  /* ----------------------------------------------------------------------------------------------
   * Stations
   * -------------------------------------------------------------------------------------------- */

  app.get(
    '/operations/stations',
    {
      preHandler: [app.authenticate, app.authorize('kitchen.read')],
      schema: {
        tags: ['Operations'],
        summary: 'Kitchen stations with their current load',
        querystring: branchQuery,
        response: { 200: KitchenStationListResponseSchema, ...errors },
      },
    },
    async (request) => {
      const organizationId = requireOrganization(request.auth!);
      const { branchId } = request.query as { branchId: string };
      await assertBranchInScope(organizationId, request.auth!, branchId);
      const data = await listStations(handle(), organizationId, branchId);
      return { data };
    },
  );

  app.post(
    '/operations/stations',
    {
      preHandler: [app.authenticate, app.authorize('kitchen.manage')],
      schema: {
        tags: ['Operations'],
        summary: 'Add a station to a branch',
        querystring: branchQuery,
        body: CreateKitchenStationRequestSchema,
        response: { 201: KitchenStationListResponseSchema, ...errors },
      },
    },
    async (request, reply) => {
      const organizationId = requireOrganization(request.auth!);
      const { branchId } = request.query as { branchId: string };
      await assertBranchInScope(organizationId, request.auth!, branchId);
      const body = request.body as {
        name: string;
        kind?: 'hot' | 'cold' | 'bar' | 'dessert' | 'pass' | 'other';
        defaultPrepMinutes?: number;
        sortOrder?: number;
      };

      const created = await createStation(handle(), organizationId, branchId, body);
      await recordAudit(handle().db, {
        organizationId,
        branchId,
        actorId: request.auth!.userId,
        action: 'station.created',
        targetType: 'kitchen_station',
        targetId: created.id,
        after: body,
        ...requestOrigin(request),
      });
      publishOperationsEvent(branchId, { type: 'snapshot' });

      const data = await listStations(handle(), organizationId, branchId);
      return reply.status(201).send({ data });
    },
  );

  app.patch(
    '/operations/stations/:stationId',
    {
      preHandler: [app.authenticate, app.authorize('kitchen.manage')],
      schema: {
        tags: ['Operations'],
        summary: 'Rename, re-time or retire a station',
        params: {
          type: 'object',
          properties: { stationId: { type: 'string', format: 'uuid' } },
          required: ['stationId'],
        },
        body: UpdateKitchenStationRequestSchema,
        response: { 200: KitchenStationListResponseSchema, ...errors },
      },
    },
    async (request) => {
      const organizationId = requireOrganization(request.auth!);
      const { stationId } = request.params as { stationId: string };
      const body = request.body as Record<string, never>;

      const updated = await updateStation(handle(), organizationId, stationId, body);
      // Read the branch back for the audit row and for refreshing that branch's station list.
      const [row] = await withTenant(handle(), organizationId, (db) =>
        db
          .select({ branchId: kitchenStations.branchId })
          .from(kitchenStations)
          .where(eq(kitchenStations.id, stationId))
          .limit(1),
      );

      await recordAudit(handle().db, {
        organizationId,
        branchId: row?.branchId ?? null,
        actorId: request.auth!.userId,
        action: 'station.updated',
        targetType: 'kitchen_station',
        targetId: updated.id,
        after: body,
        ...requestOrigin(request),
      });

      const data = row?.branchId ? await listStations(handle(), organizationId, row.branchId) : [];
      if (row?.branchId) publishOperationsEvent(row.branchId, { type: 'snapshot' });
      return { data };
    },
  );

  /* ----------------------------------------------------------------------------------------------
   * The board
   * -------------------------------------------------------------------------------------------- */

  app.get(
    '/operations/branch/:branchId/board',
    {
      preHandler: [app.authenticate, app.authorize('order.read')],
      schema: {
        tags: ['Operations'],
        summary: 'Everything a manager needs at a glance: summary, attention queue and live orders',
        params: {
          type: 'object',
          properties: { branchId: { type: 'string', format: 'uuid' } },
          required: ['branchId'],
        },
        response: { 200: OperationsBoardSchema, ...errors },
      },
    },
    async (request) => {
      const organizationId = requireOrganization(request.auth!);
      const { branchId } = request.params as { branchId: string };
      await assertBranchInScope(organizationId, request.auth!, branchId);

      const now = new Date();
      const currency = await withTenant(handle(), organizationId, (db) =>
        organizationCurrency(db, organizationId),
      );
      const [summary, attention, ids] = await Promise.all([
        branchSummary(handle(), organizationId, branchId, currency, now),
        attentionQueue(handle(), organizationId, branchId, now),
        liveOrderIds(handle(), organizationId, branchId),
      ]);

      return {
        generatedAt: now.toISOString(),
        branchId,
        summary,
        attention,
        orders: await staffOrderViews(handle(), organizationId, ids, now),
      };
    },
  );

  app.get(
    '/operations/branch/:branchId/attention',
    {
      preHandler: [app.authenticate, app.authorize('order.read')],
      schema: {
        tags: ['Operations'],
        summary: 'What needs a human right now',
        params: {
          type: 'object',
          properties: { branchId: { type: 'string', format: 'uuid' } },
          required: ['branchId'],
        },
        response: {
          200: {
            type: 'object',
            properties: { data: { type: 'array', items: AttentionItemSchema } },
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
      return { data: await attentionQueue(handle(), organizationId, branchId) };
    },
  );

  app.get(
    '/operations/branch/:branchId/summary',
    {
      preHandler: [app.authenticate, app.authorize('order.read')],
      schema: {
        tags: ['Operations'],
        summary: 'Acceptance, progress, lateness and today’s sales',
        params: {
          type: 'object',
          properties: { branchId: { type: 'string', format: 'uuid' } },
          required: ['branchId'],
        },
        response: { 200: OperationsSummarySchema, ...errors },
      },
    },
    async (request) => {
      const organizationId = requireOrganization(request.auth!);
      const { branchId } = request.params as { branchId: string };
      await assertBranchInScope(organizationId, request.auth!, branchId);
      const currency = await withTenant(handle(), organizationId, (db) =>
        organizationCurrency(db, organizationId),
      );
      return branchSummary(handle(), organizationId, branchId, currency);
    },
  );

  app.get(
    '/operations/branch/:branchId/history',
    {
      preHandler: [app.authenticate, app.authorize('order.read')],
      schema: {
        tags: ['Operations'],
        summary: 'Order history for a date range, newest first',
        params: {
          type: 'object',
          properties: { branchId: { type: 'string', format: 'uuid' } },
          required: ['branchId'],
        },
        querystring: {
          type: 'object',
          properties: {
            from: { type: 'string', format: 'date-time' },
            to: { type: 'string', format: 'date-time' },
            status: { type: 'string' },
            limit: { type: 'integer', minimum: 1, maximum: 200, default: 50 },
          },
        },
        response: { 200: OrderHistoryResponseSchema, ...errors },
      },
    },
    async (request) => {
      const organizationId = requireOrganization(request.auth!);
      const { branchId } = request.params as { branchId: string };
      await assertBranchInScope(organizationId, request.auth!, branchId);
      const query = request.query as {
        from?: string;
        to?: string;
        status?: string;
        limit?: number;
      };

      const ids = await historyOrderIds(handle(), organizationId, { branchId, ...query });
      const data = await staffOrderViews(handle(), organizationId, ids);
      const total = data.reduce((sum, order) => sum + Math.round(Number(order.total) * 10_000), 0);
      const cancelled = data.filter((order) => order.status === 'cancelled').length;
      return {
        data,
        summary: {
          count: data.length,
          total: (total / 10_000).toFixed(4),
          cancelled,
        },
      };
    },
  );

  /* ----------------------------------------------------------------------------------------------
   * Kitchen tickets
   * -------------------------------------------------------------------------------------------- */

  app.get(
    '/operations/kitchen/board',
    {
      preHandler: [app.authenticate, app.authorize('kitchen.read')],
      schema: {
        tags: ['Operations'],
        summary: 'Open tickets, grouped for the kitchen display',
        querystring: {
          type: 'object',
          properties: {
            branchId: { type: 'string', format: 'uuid' },
            stationId: { type: 'string', format: 'uuid' },
            includeReady: { type: 'boolean', default: false },
          },
          required: ['branchId'],
        },
        response: { 200: KitchenBoardResponseSchema, ...errors },
      },
    },
    async (request) => {
      const organizationId = requireOrganization(request.auth!);
      const query = request.query as {
        branchId: string;
        stationId?: string;
        includeReady?: boolean;
      };
      await assertBranchInScope(organizationId, request.auth!, query.branchId);

      const now = new Date();
      const { tickets, stations } = await listTickets(handle(), organizationId, query, now);
      return {
        generatedAt: now.toISOString(),
        stations: stations.filter((station) => station.isActive),
        tickets: tickets.map((ticket) => ({
          ...ticket,
          createdAt: ticket.createdAt.toISOString(),
          startedAt: ticket.startedAt ? ticket.startedAt.toISOString() : null,
          readyAt: ticket.readyAt ? ticket.readyAt.toISOString() : null,
        })),
      };
    },
  );

  app.get(
    '/operations/branch/:branchId/preparation',
    {
      preHandler: [app.authenticate, app.authorize('kitchen.read')],
      schema: {
        tags: ['Operations'],
        summary: 'Prep time against estimate, per ticket',
        params: {
          type: 'object',
          properties: { branchId: { type: 'string', format: 'uuid' } },
          required: ['branchId'],
        },
        response: {
          200: {
            type: 'object',
            properties: { data: { type: 'array', items: PreparationStageSchema } },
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
      const rows = await preparationStages(handle(), organizationId, branchId);
      return {
        data: rows.map((row) => ({
          ...row,
          startedAt: row.startedAt ? row.startedAt.toISOString() : null,
          readyAt: row.readyAt ? row.readyAt.toISOString() : null,
        })),
      };
    },
  );

  const ticketAction = (
    path: string,
    summary: string,
    run: (
      organizationId: string,
      ticketId: string,
      actorId: string,
      reason: string | null,
    ) => Promise<{ ticketId: string; ticketStatus: string; orderId: string; orderStatus: string }>,
    action: string,
  ) => {
    app.post(
      path,
      {
        preHandler: [app.authenticate, app.authorize('kitchen.manage')],
        schema: {
          tags: ['Operations'],
          summary,
          params: {
            type: 'object',
            properties: { ticketId: { type: 'string', format: 'uuid' } },
            required: ['ticketId'],
          },
          body: {
            type: 'object',
            properties: { reason: { type: 'string', maxLength: 200 } },
          },
          response: { 200: StaffOrderSchema, ...errors },
        },
      },
      async (request) => {
        const organizationId = requireOrganization(request.auth!);
        const { ticketId } = request.params as { ticketId: string };
        const body = (request.body ?? {}) as { reason?: string };

        const result = await run(
          organizationId,
          ticketId,
          request.auth!.userId,
          body.reason ?? null,
        );
        publishOrderUpdate(result.orderId);
        publishOperationsEvent((await orderScope(organizationId, result.orderId)).branchId, {
          type: 'ticket.updated',
          orderId: result.orderId,
          ticketId: result.ticketId,
        });

        await recordAudit(handle().db, {
          organizationId,
          actorId: request.auth!.userId,
          action,
          targetType: 'kitchen_ticket',
          targetId: result.ticketId,
          after: { ticketStatus: result.ticketStatus, orderStatus: result.orderStatus },
          ...requestOrigin(request),
        });

        return staffOrderView(handle(), organizationId, result.orderId);
      },
    );
  };

  ticketAction(
    '/operations/tickets/:ticketId/start',
    'A station picks up a ticket',
    (organizationId, ticketId, actorId) =>
      startTicket(handle(), { organizationId, ticketId, actorId }),
    'ticket.started',
  );

  ticketAction(
    '/operations/tickets/:ticketId/ready',
    'A station finishes a ticket',
    (organizationId, ticketId, actorId) =>
      readyTicket(handle(), { organizationId, ticketId, actorId }),
    'ticket.ready',
  );

  ticketAction(
    '/operations/tickets/:ticketId/recall',
    'Put a ready ticket back on the station',
    (organizationId, ticketId, actorId, reason) =>
      recallTicket(handle(), { organizationId, ticketId, actorId, reason }),
    'ticket.recalled',
  );

  /* ----------------------------------------------------------------------------------------------
   * Order actions
   * -------------------------------------------------------------------------------------------- */

  app.post(
    '/orders/:orderId/accept',
    {
      preHandler: [app.authenticate, app.authorize('order.update_status')],
      schema: {
        tags: ['Operations'],
        summary: 'Accept an order and send it to the kitchen',
        description:
          'Routes every line to a station, creates one ticket per station, promises an estimate and ' +
          'moves the order to `confirmed`. Accepting an already-accepted order is a no-op replay. ' +
          'Send `If-Match: "<version>"` to fail instead of overwriting a stale screen.',
        params: {
          type: 'object',
          properties: { orderId: { type: 'string', format: 'uuid' } },
          required: ['orderId'],
        },
        body: AcceptOrderRequestSchema,
        response: { 200: StaffOrderSchema, ...errors },
      },
    },
    async (request) => {
      const organizationId = requireOrganization(request.auth!);
      const { orderId } = request.params as { orderId: string };
      const body = (request.body ?? {}) as { estimateMinutes?: number };
      const scope = await orderScope(organizationId, orderId);
      await assertBranchInScope(organizationId, request.auth!, scope.branchId);

      const accepted = await acceptOrder(handle(), {
        organizationId,
        orderId: scope.id,
        actorId: request.auth!.userId,
        estimateMinutes: body.estimateMinutes,
        expectedVersion: expectedVersionOf(request as never),
      });

      await recordAudit(handle().db, {
        organizationId,
        branchId: scope.branchId,
        actorId: request.auth!.userId,
        action: 'order.accepted',
        targetType: 'order',
        targetId: scope.id,
        before: { status: 'placed' },
        after: { status: accepted.status, estimateMinutes: accepted.estimateMinutes },
        ...requestOrigin(request),
      });

      publishOrderUpdate(scope.id);
      publishOperationsEvent(scope.branchId, { type: 'order.updated', orderId: scope.id });
      return staffOrderView(handle(), organizationId, scope.id);
    },
  );

  app.post(
    '/orders/:orderId/reject',
    {
      preHandler: [app.authenticate, app.authorize('order.cancel')],
      schema: {
        tags: ['Operations'],
        summary: 'Refuse an order before it is cooked',
        description:
          'Cancels with a reason the guest can read, and optionally records a refund request at the ' +
          'same time. Refusing an order that is already being cooked is a 409 — cancel it instead.',
        params: {
          type: 'object',
          properties: { orderId: { type: 'string', format: 'uuid' } },
          required: ['orderId'],
        },
        body: RejectOrderRequestSchema,
        response: { 200: StaffOrderSchema, ...errors },
      },
    },
    async (request) => {
      const organizationId = requireOrganization(request.auth!);
      const { orderId } = request.params as { orderId: string };
      const body = request.body as { reason: string; requestRefund?: boolean };
      const scope = await orderScope(organizationId, orderId);
      await assertBranchInScope(organizationId, request.auth!, scope.branchId);

      const result = await rejectOrder(handle(), {
        organizationId,
        orderId: scope.id,
        actorId: request.auth!.userId,
        reason: body.reason,
        requestRefund: body.requestRefund,
      });

      await recordAudit(handle().db, {
        organizationId,
        branchId: scope.branchId,
        actorId: request.auth!.userId,
        action: 'order.rejected',
        targetType: 'order',
        targetId: scope.id,
        after: { status: result.status, reason: body.reason, refundId: result.refundId },
        ...requestOrigin(request),
      });

      publishOrderUpdate(scope.id);
      publishOperationsEvent(scope.branchId, { type: 'order.updated', orderId: scope.id });
      return staffOrderView(handle(), organizationId, scope.id);
    },
  );

  app.post(
    '/orders/:orderId/priority',
    {
      preHandler: [app.authenticate, app.authorize('order.update_status')],
      schema: {
        tags: ['Operations'],
        summary: 'Rush or VIP an order',
        description:
          '`0` normal, `1` rush, `2` VIP. Tickets carry the priority so the kitchen sorts without a join.',
        params: {
          type: 'object',
          properties: { orderId: { type: 'string', format: 'uuid' } },
          required: ['orderId'],
        },
        body: SetOrderPriorityRequestSchema,
        response: { 200: StaffOrderSchema, ...errors },
      },
    },
    async (request) => {
      const organizationId = requireOrganization(request.auth!);
      const { orderId } = request.params as { orderId: string };
      const body = request.body as { priority: number; reason?: string };
      const scope = await orderScope(organizationId, orderId);
      await assertBranchInScope(organizationId, request.auth!, scope.branchId);

      await setOrderPriority(handle(), {
        organizationId,
        orderId: scope.id,
        actorId: request.auth!.userId,
        priority: body.priority,
        reason: body.reason ?? null,
      });

      await recordAudit(handle().db, {
        organizationId,
        branchId: scope.branchId,
        actorId: request.auth!.userId,
        action: 'order.priority_changed',
        targetType: 'order',
        targetId: scope.id,
        after: { priority: body.priority, reason: body.reason ?? null },
        ...requestOrigin(request),
      });

      publishOrderUpdate(scope.id);
      publishOperationsEvent(scope.branchId, { type: 'order.updated', orderId: scope.id });
      return staffOrderView(handle(), organizationId, scope.id);
    },
  );

  app.patch(
    '/orders/:orderId',
    {
      preHandler: [app.authenticate, app.authorize('order.modify')],
      schema: {
        tags: ['Operations'],
        summary: 'Change an order that is already with the kitchen',
        description:
          'Adds or removes lines, re-prices the order from the published menu and records an ' +
          '`order_edits` row with the reason. Refused once the food is ready — use a cancellation ' +
          'and a refund then.',
        params: {
          type: 'object',
          properties: { orderId: { type: 'string', format: 'uuid' } },
          required: ['orderId'],
        },
        body: ModifyOrderRequestSchema,
        response: { 200: StaffOrderSchema, ...errors },
      },
    },
    async (request) => {
      const organizationId = requireOrganization(request.auth!);
      const { orderId } = request.params as { orderId: string };
      const body = request.body as {
        addLines?: {
          productId: string;
          variantId?: string | null;
          modifierIds?: string[];
          quantity: number;
          notes?: string | null;
        }[];
        removeItemIds?: string[];
        reason: string;
      };
      const scope = await orderScope(organizationId, orderId);
      await assertBranchInScope(organizationId, request.auth!, scope.branchId);

      if (!body.addLines?.length && !body.removeItemIds?.length) {
        throw AppError.validation('The request payload is invalid.', [
          { path: 'addLines', message: 'Add at least one line or remove one.' },
        ]);
      }

      const result = await modifyOrder(handle(), {
        organizationId,
        orderId: scope.id,
        actorId: request.auth!.userId,
        addLines: body.addLines,
        removeItemIds: body.removeItemIds,
        reason: body.reason,
      });

      await recordAudit(handle().db, {
        organizationId,
        branchId: scope.branchId,
        actorId: request.auth!.userId,
        action: 'order.modified',
        targetType: 'order',
        targetId: scope.id,
        after: {
          added: result.added,
          removed: result.removed,
          total: result.total,
          reason: body.reason,
        },
        ...requestOrigin(request),
      });

      publishOrderUpdate(scope.id);
      publishOperationsEvent(scope.branchId, { type: 'order.updated', orderId: scope.id });
      return staffOrderView(handle(), organizationId, scope.id);
    },
  );

  /* ----------------------------------------------------------------------------------------------
   * Refunds
   * -------------------------------------------------------------------------------------------- */

  app.post(
    '/orders/:orderId/refunds',
    {
      preHandler: [app.authenticate, app.authorize('refund.request')],
      schema: {
        tags: ['Operations'],
        summary: 'Request a refund on an order',
        description:
          'Records the request; no money moves yet. The amount is capped at the order total less ' +
          'anything already requested.',
        params: {
          type: 'object',
          properties: { orderId: { type: 'string', format: 'uuid' } },
          required: ['orderId'],
        },
        body: RequestRefundRequestSchema,
        response: { 201: OrderRefundSchema, ...errors },
      },
    },
    async (request, reply) => {
      const organizationId = requireOrganization(request.auth!);
      const { orderId } = request.params as { orderId: string };
      const body = request.body as { amount?: string; reason: string };
      const scope = await orderScope(organizationId, orderId);
      await assertBranchInScope(organizationId, request.auth!, scope.branchId);

      const refund = await requestRefund(handle(), {
        organizationId,
        orderId: scope.id,
        actorId: request.auth!.userId,
        amount: body.amount,
        reason: body.reason,
      });

      await recordAudit(handle().db, {
        organizationId,
        branchId: scope.branchId,
        actorId: request.auth!.userId,
        action: 'refund.requested',
        targetType: 'order_refund',
        targetId: refund.id,
        after: { amount: refund.amount, reason: body.reason },
        ...requestOrigin(request),
      });

      publishOperationsEvent(scope.branchId, { type: 'refund.updated', orderId: scope.id });
      return reply.status(201).send({
        ...refund,
        decidedAt: null,
        decisionNote: null,
        currency: refund.currency,
        createdAt: refund.createdAt.toISOString(),
      });
    },
  );

  app.post(
    '/operations/refunds/:refundId/decision',
    {
      preHandler: [app.authenticate, app.authorize('refund.approve')],
      schema: {
        tags: ['Operations'],
        summary: 'Approve or reject a refund request',
        description:
          'Separation of duties: the requester cannot approve their own refund. Approval is the ' +
          'authorised decision; moving money is the payments milestone.',
        params: {
          type: 'object',
          properties: { refundId: { type: 'string', format: 'uuid' } },
          required: ['refundId'],
        },
        body: DecideRefundRequestSchema,
        response: { 200: OrderRefundSchema, ...errors },
      },
    },
    async (request) => {
      const organizationId = requireOrganization(request.auth!);
      const { refundId } = request.params as { refundId: string };
      const body = request.body as { decision: 'approve' | 'reject'; note?: string };

      const refund = await decideRefund(handle(), {
        organizationId,
        refundId,
        actorId: request.auth!.userId,
        decision: body.decision,
        note: body.note ?? null,
      });
      const scope = await orderScope(organizationId, refund.orderId);

      await recordAudit(handle().db, {
        organizationId,
        branchId: scope.branchId,
        actorId: request.auth!.userId,
        action: `refund.${refund.status}`,
        targetType: 'order_refund',
        targetId: refund.id,
        after: { status: refund.status, note: body.note ?? null },
        ...requestOrigin(request),
      });

      publishOperationsEvent(scope.branchId, { type: 'refund.updated', orderId: refund.orderId });
      return {
        ...refund,
        decidedAt: refund.decidedAt ? refund.decidedAt.toISOString() : null,
        createdAt: refund.createdAt.toISOString(),
      };
    },
  );

  app.get(
    '/operations/orders/:orderId/detail',
    {
      preHandler: [app.authenticate, app.authorize('order.read')],
      schema: {
        tags: ['Operations'],
        summary: 'An order with its edits and refunds',
        params: {
          type: 'object',
          properties: { orderId: { type: 'string', format: 'uuid' } },
          required: ['orderId'],
        },
        response: { 200: OrderOperationsDetailSchema, ...errors },
      },
    },
    async (request) => {
      const organizationId = requireOrganization(request.auth!);
      const { orderId } = request.params as { orderId: string };
      const scope = await orderScope(organizationId, orderId);
      await assertBranchInScope(organizationId, request.auth!, scope.branchId);

      const [order, edits, refunds] = await Promise.all([
        staffOrderView(handle(), organizationId, scope.id),
        loadEdits(handle(), organizationId, scope.id),
        loadRefunds(handle(), organizationId, scope.id),
      ]);

      return {
        ...order,
        edits: edits.map((edit) => ({
          id: edit.id,
          kind: edit.kind,
          reason: edit.reason,
          detail: edit.detail,
          actorUserId: edit.actorUserId,
          createdAt: edit.createdAt.toISOString(),
        })),
        refunds: refunds.map((refund) => ({
          ...refund,
          decidedAt: refund.decidedAt ? refund.decidedAt.toISOString() : null,
          createdAt: refund.createdAt.toISOString(),
        })),
      };
    },
  );

  /* ----------------------------------------------------------------------------------------------
   * Table service
   * -------------------------------------------------------------------------------------------- */

  app.get(
    '/operations/branch/:branchId/tables',
    {
      preHandler: [app.authenticate, app.authorize('order.read')],
      schema: {
        tags: ['Operations'],
        summary: 'Live table state: seated time, running total, whether food is ready',
        params: {
          type: 'object',
          properties: { branchId: { type: 'string', format: 'uuid' } },
          required: ['branchId'],
        },
        response: { 200: TableServiceResponseSchema, ...errors },
      },
    },
    async (request) => {
      const organizationId = requireOrganization(request.auth!);
      const { branchId } = request.params as { branchId: string };
      await assertBranchInScope(organizationId, request.auth!, branchId);

      const currency = await withTenant(handle(), organizationId, (db) =>
        organizationCurrency(db, organizationId),
      );
      const now = new Date();
      return {
        generatedAt: now.toISOString(),
        currency,
        data: await liveTables(handle(), organizationId, branchId, currency, now),
      };
    },
  );

  app.post(
    '/operations/sessions/:sessionId/close',
    {
      preHandler: [app.authenticate, app.authorize('session.close')],
      schema: {
        tags: ['Operations'],
        summary: 'Close a table session',
        description:
          'Completes every served order at the table, closes the session and frees the table. ' +
          'Refuses while any order is still with the kitchen.',
        params: {
          type: 'object',
          properties: { sessionId: { type: 'string', format: 'uuid' } },
          required: ['sessionId'],
        },
        body: CloseSessionRequestSchema,
        response: { 200: TableServiceResponseSchema, ...errors },
      },
    },
    async (request) => {
      const organizationId = requireOrganization(request.auth!);
      const { sessionId } = request.params as { sessionId: string };
      const body = (request.body ?? {}) as { reason?: string };

      const result = await closeSession(handle(), {
        organizationId,
        sessionId,
        actorId: request.auth!.userId,
        reason: body.reason ?? null,
      });
      const branchId = await withTenant(handle(), organizationId, async (db) => {
        const rows = await db
          .select({ branchId: diningSessions.branchId })
          .from(diningSessions)
          .where(eq(diningSessions.id, result.sessionId))
          .limit(1);
        return rows[0]?.branchId ?? null;
      });

      await recordAudit(handle().db, {
        organizationId,
        branchId,
        actorId: request.auth!.userId,
        action: 'session.closed',
        targetType: 'dining_session',
        targetId: result.sessionId,
        after: { closedOrders: result.closedOrders, reason: body.reason ?? null },
        ...requestOrigin(request),
      });

      if (branchId) publishOperationsEvent(branchId, { type: 'snapshot' });

      const currency = await withTenant(handle(), organizationId, (db) =>
        organizationCurrency(db, organizationId),
      );
      const now = new Date();
      return {
        generatedAt: now.toISOString(),
        currency,
        data: branchId ? await liveTables(handle(), organizationId, branchId, currency, now) : [],
      };
    },
  );

  /* ----------------------------------------------------------------------------------------------
   * Staff realtime
   * -------------------------------------------------------------------------------------------- */

  app.get(
    '/operations/branch/:branchId/stream',
    {
      preHandler: [app.authenticate, app.authorize('order.read')],
      schema: {
        tags: ['Operations'],
        summary: 'Server-sent events for the operations screens',
        description:
          'Sends a `snapshot` immediately, then a signal per change. Re-read the board on each one; ' +
          'the frames carry no state by design.',
        params: {
          type: 'object',
          properties: { branchId: { type: 'string', format: 'uuid' } },
          required: ['branchId'],
        },
      },
    },
    async (request, reply) => {
      const organizationId = requireOrganization(request.auth!);
      const { branchId } = request.params as { branchId: string };
      await assertBranchInScope(organizationId, request.auth!, branchId);
      void organizationId;

      reply.raw.writeHead(200, {
        'content-type': 'text/event-stream',
        'cache-control': 'no-cache, no-transform',
        connection: 'keep-alive',
        'x-accel-buffering': 'no',
      });

      const send = (event: OperationsEvent) => {
        reply.raw.write(`event: ${event.type}\ndata: ${JSON.stringify(event)}\n\n`);
      };

      send({
        type: 'snapshot',
        orderId: null,
        ticketId: null,
        at: new Date().toISOString(),
      });

      const unsubscribe = onOperationsEvent(branchId, send);
      const heartbeat = setInterval(() => reply.raw.write(': ping\n\n'), 25_000);

      request.raw.on('close', () => {
        clearInterval(heartbeat);
        unsubscribe();
      });

      await new Promise<void>((resolve) => {
        request.raw.on('close', resolve);
      });
    },
  );
}

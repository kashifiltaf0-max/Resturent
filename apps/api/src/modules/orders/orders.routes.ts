/**
 * Staff side of ordering: the live board a manager watches, and the transitions that move an order.
 *
 * The guest surface is read-mostly; this is where state actually changes, so every route here is
 * permission-gated, branch-scoped and audited. A transition writes the order, the history row and the
 * outbox event together, then emits to any guest watching.
 */
import {
  ErrorEnvelope,
  StaffOrderListResponseSchema,
  StaffOrderSchema,
  StaffReviewListResponseSchema,
  TransitionOrderRequestSchema,
  type OrderStatus,
} from '@restaurant-os/contracts';
import {
  branches,
  diningTables,
  orders,
  queryRows,
  reviews,
  withTenant,
} from '@restaurant-os/database';
import { and, desc, eq, inArray, isNull, sql } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';

import { recordAudit, requestOrigin } from '../../platform/audit/record';
import { AppError } from '../../platform/errors/app-error';
import { requireOrganization } from '../../platform/http/context';
import { loadOrder, transitionOrder } from './orders.service';
import { serialiseStaffOrder, type OrderPlace } from './orders.serializer';
import { publishOrderUpdate } from './realtime';

const errors = {
  401: ErrorEnvelope,
  403: ErrorEnvelope,
  404: ErrorEnvelope,
  409: ErrorEnvelope,
  422: ErrorEnvelope,
  500: ErrorEnvelope,
} as const;

const orderParams = {
  type: 'object',
  properties: { orderId: { type: 'string', format: 'uuid' } },
  required: ['orderId'],
} as const;

const listQuery = {
  type: 'object',
  properties: {
    branchId: { type: 'string', format: 'uuid' },
    status: { type: 'string' },
    limit: { type: 'integer', minimum: 1, maximum: 100, default: 50 },
  },
  required: ['branchId'],
} as const;

export async function orderRoutes(app: FastifyInstance): Promise<void> {
  const handle = () => {
    const database = app.database;
    if (!database) throw AppError.dependencyUnavailable('The database is not configured.');
    return database;
  };

  /** Proves the order exists in the tenant and, for branch-scoped roles, in their branch. */
  async function orderInScope(organizationId: string, orderId: string) {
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

  async function placeFor(
    organizationId: string,
    branchId: string,
    tableId: string | null,
  ): Promise<OrderPlace> {
    return withTenant(handle(), organizationId, async (db) => {
      const [branch] = await db
        .select({ name: branches.name, city: branches.city })
        .from(branches)
        .where(and(eq(branches.id, branchId), isNull(branches.deletedAt)))
        .limit(1);
      const table = tableId
        ? (
            await db
              .select({ name: diningTables.name, code: diningTables.code })
              .from(diningTables)
              .where(eq(diningTables.id, tableId))
              .limit(1)
          )[0]
        : undefined;
      return {
        branchName: branch?.name ?? 'Branch',
        branchCity: branch?.city ?? null,
        tableName: table?.name ?? 'Takeaway',
        tableCode: table?.code ?? '',
      };
    });
  }

  app.get(
    '/orders',
    {
      preHandler: [app.authenticate, app.authorize('order.read')],
      schema: {
        tags: ['Orders'],
        summary: 'Orders in a branch, newest first',
        querystring: listQuery,
        response: { 200: StaffOrderListResponseSchema, ...errors },
      },
    },
    async (request) => {
      const organizationId = requireOrganization(request.auth!);
      const query = request.query as { branchId: string; status?: string; limit?: number };
      if (request.auth!.branches && !request.auth!.branches.includes(query.branchId)) {
        throw AppError.notFound('The requested branch was not found.');
      }

      const ids = await withTenant(handle(), organizationId, (db) =>
        db
          .select({ id: orders.id })
          .from(orders)
          .where(
            and(
              eq(orders.branchId, query.branchId),
              query.status
                ? inArray(
                    orders.status,
                    query.status.split(',').map((value) => value.trim()),
                  )
                : undefined,
            ),
          )
          .orderBy(desc(orders.placedAt))
          .limit(query.limit ?? 50),
      );

      const data = [];
      for (const row of ids) {
        const loaded = await loadOrder(handle(), organizationId, row.id);
        const place = await placeFor(organizationId, loaded.order.branchId, loaded.order.tableId);
        data.push(serialiseStaffOrder(loaded, { place, canReview: false }));
      }
      return { data };
    },
  );

  app.get(
    '/orders/:orderId',
    {
      preHandler: [app.authenticate, app.authorize('order.read')],
      schema: {
        tags: ['Orders'],
        summary: 'One order, with its history',
        params: orderParams,
        response: { 200: StaffOrderSchema, ...errors },
      },
    },
    async (request) => {
      const organizationId = requireOrganization(request.auth!);
      const { orderId } = request.params as { orderId: string };
      const scope = await orderInScope(organizationId, orderId);
      const loaded = await loadOrder(handle(), organizationId, scope.id);
      const place = await placeFor(organizationId, loaded.order.branchId, loaded.order.tableId);
      return serialiseStaffOrder(loaded, { place, canReview: false });
    },
  );

  app.post(
    '/orders/:orderId/status',
    {
      preHandler: [app.authenticate, app.authorize('order.update_status')],
      schema: {
        tags: ['Orders'],
        summary: 'Move an order to the next status',
        description:
          'Legal moves only: `placed → confirmed → preparing → ready → served → completed`; cancellation before service needs `order.cancel` and a reason.',
        params: orderParams,
        body: TransitionOrderRequestSchema,
        response: { 200: StaffOrderSchema, ...errors },
      },
    },
    async (request) => {
      const organizationId = requireOrganization(request.auth!);
      const { orderId } = request.params as { orderId: string };
      const body = request.body as { status: OrderStatus; reason?: string | null };

      const scope = await orderInScope(organizationId, orderId);
      if (request.auth!.branches && !request.auth!.branches.includes(scope.branchId)) {
        throw AppError.notFound('The requested order was not found.');
      }

      // Cancellation is a separate permission: it has money attached, so it cannot be a side effect
      // of holding the "bump a ticket" permission.
      if (body.status === 'cancelled' && !request.auth!.permissions.includes('order.cancel')) {
        throw AppError.forbidden('Cancelling an order requires the order.cancel permission.');
      }

      const result = await transitionOrder(handle(), {
        organizationId,
        orderId: scope.id,
        to: body.status,
        actorId: request.auth!.userId,
        reason: body.reason ?? null,
      });

      await recordAudit(handle().db, {
        organizationId,
        branchId: scope.branchId,
        actorId: request.auth!.userId,
        action: `order.${result.to}`,
        targetType: 'order',
        targetId: result.orderId,
        before: { status: result.from },
        after: { status: result.to, reason: body.reason ?? null },
        ...requestOrigin(request),
      });

      // Outside the transaction on purpose: a rolled-back move must not reach a guest's phone.
      publishOrderUpdate(result.orderId);

      const loaded = await loadOrder(handle(), organizationId, result.orderId);
      const place = await placeFor(organizationId, loaded.order.branchId, loaded.order.tableId);
      return serialiseStaffOrder(loaded, { place, canReview: false });
    },
  );

  /** Small operational count for the dashboard: how many orders are open in a branch right now. */
  /**
   * Reviews are the other half of ordering: the guest leaves one on the tracking screen, and the
   * restaurant needs to see it next to the order it is about. Read-only here — resolving a complaint
   * is a workflow of its own and is not part of this milestone.
   */
  app.get(
    '/reviews',
    {
      preHandler: [app.authenticate, app.authorize('review.read')],
      schema: {
        tags: ['Orders'],
        summary: 'Guest reviews for a branch, newest first',
        querystring: {
          type: 'object',
          properties: {
            branchId: { type: 'string', format: 'uuid' },
            limit: { type: 'integer', minimum: 1, maximum: 100, default: 50 },
          },
          required: ['branchId'],
        },
        response: { 200: StaffReviewListResponseSchema, ...errors },
      },
    },
    async (request) => {
      const organizationId = requireOrganization(request.auth!);
      const query = request.query as { branchId: string; limit?: number };
      if (request.auth!.branches && !request.auth!.branches.includes(query.branchId)) {
        throw AppError.notFound('The requested branch was not found.');
      }

      const rows = await withTenant(handle(), organizationId, (db) =>
        db
          .select({
            id: reviews.id,
            orderId: reviews.orderId,
            branchId: reviews.branchId,
            rating: reviews.rating,
            foodRating: reviews.foodRating,
            serviceRating: reviews.serviceRating,
            comment: reviews.comment,
            complaintCategory: reviews.complaintCategory,
            createdAt: reviews.createdAt,
            orderNumber: orders.orderNumber,
            tableName: diningTables.name,
          })
          .from(reviews)
          .innerJoin(orders, eq(orders.id, reviews.orderId))
          .leftJoin(diningTables, eq(diningTables.id, orders.tableId))
          .where(eq(reviews.branchId, query.branchId))
          .orderBy(desc(reviews.createdAt))
          .limit(query.limit ?? 50),
      );

      const data = rows.map((row) => ({
        id: row.id,
        orderId: row.orderId,
        branchId: row.branchId,
        orderNumber: row.orderNumber,
        tableName: row.tableName ?? 'Takeaway',
        rating: row.rating,
        foodRating: row.foodRating,
        serviceRating: row.serviceRating,
        comment: row.comment,
        complaintCategory: row.complaintCategory,
        createdAt: row.createdAt.toISOString(),
      }));

      const average = data.length
        ? (data.reduce((sum, row) => sum + row.rating, 0) / data.length).toFixed(2)
        : null;

      return { data, summary: { count: data.length, averageRating: average } };
    },
  );

  app.get(
    '/orders/:branchId/summary',
    {
      preHandler: [app.authenticate, app.authorize('order.read')],
      schema: {
        tags: ['Orders'],
        summary: 'Open orders in a branch',
        params: {
          type: 'object',
          properties: { branchId: { type: 'string', format: 'uuid' } },
          required: ['branchId'],
        },
        response: {
          200: {
            type: 'object',
            properties: {
              open: { type: 'integer' },
              byStatus: {
                type: 'object',
                additionalProperties: { type: 'integer' },
              },
            },
            required: ['open', 'byStatus'],
          },
          ...errors,
        },
      },
    },
    async (request) => {
      const organizationId = requireOrganization(request.auth!);
      const { branchId } = request.params as { branchId: string };
      if (request.auth!.branches && !request.auth!.branches.includes(branchId)) {
        throw AppError.notFound('The requested branch was not found.');
      }

      const rows = await withTenant(handle(), organizationId, (db) =>
        queryRows<{ status: string; total: string }>(
          db,
          sql`select status, count(*)::text as total
                from app.orders
               where branch_id = ${branchId}::uuid
                 and status in ('placed','confirmed','preparing','ready')
               group by status`,
        ),
      );

      const byStatus: Record<string, number> = {};
      let open = 0;
      for (const row of rows) {
        byStatus[row.status] = Number(row.total);
        open += Number(row.total);
      }
      return { open, byStatus };
    },
  );
}

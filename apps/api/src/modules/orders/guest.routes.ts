/**
 * The guest ordering surface. No session cookie, no bearer token: the table token printed on the QR
 * code is the credential, and it grants access to exactly one restaurant, one branch and one table.
 *
 * Every route here resolves that token first, binds the tenant it names, and only then touches data.
 * That is what makes a guest request subject to the same row-level security as a staff request.
 */
import {
  ErrorEnvelope,
  GuestOrderListResponseSchema,
  GuestOrderSchema,
  GuestQuoteRequestSchema,
  GuestQuoteResponseSchema,
  GuestTableContextSchema,
  CreateGuestOrderRequestSchema,
  type OrderEvent,
  ReviewSchema,
  SubmitReviewRequestSchema,
} from '@restaurant-os/contracts';
import {
  branchSettings,
  branches,
  diningTables,
  orders as ordersTable,
  queryRows,
  reviews,
  withTenant,
  type DatabaseHandle,
} from '@restaurant-os/database';
import { and, eq, isNull, sql } from 'drizzle-orm';
import type { FastifyInstance, FastifyReply } from 'fastify';

import { AppError } from '../../platform/errors/app-error';
import { formatMoney } from '../../platform/money';
import { isOpenNowFor } from '../menus/opening-hours';
import { priceResolvedLines } from '../menus/pricing';
import {
  createGuestOrder,
  findOrderIdByTrackingToken,
  loadOrder,
  loadPricingContext,
  loadServedMenu,
  loadSessionOrders,
  openGuestSession,
  organizationCurrency,
  resolveBasket,
  type GuestContext,
  type LoadedOrder,
} from './orders.service';
import { onOrderUpdate } from './realtime';
import { serialiseGuestOrder, type OrderPlace } from './orders.serializer';

const errors = {
  404: ErrorEnvelope,
  409: ErrorEnvelope,
  422: ErrorEnvelope,
  500: ErrorEnvelope,
} as const;

const tokenParams = {
  type: 'object',
  properties: { token: { type: 'string', minLength: 8, maxLength: 128 } },
  required: ['token'],
} as const;

const sessionOrderParams = {
  type: 'object',
  properties: {
    token: { type: 'string', minLength: 8, maxLength: 128 },
    orderId: { type: 'string', format: 'uuid' },
  },
  required: ['token', 'orderId'],
} as const;

const trackingParams = {
  type: 'object',
  properties: { trackingToken: { type: 'string', minLength: 8, maxLength: 128 } },
  required: ['trackingToken'],
} as const;

/** Everything a guest needs to know about the table, and nothing about the tenant. */
async function describeTable(
  handle: DatabaseHandle,
  context: GuestContext,
): Promise<{
  sessionId: string;
  sessionStartedAt: string;
  restaurant: {
    id: string;
    name: string;
    slug: string;
    cuisine: string | null;
    description: string | null;
    logoUrl: string | null;
  };
  branch: {
    id: string;
    name: string;
    city: string | null;
    timezone: string;
    isOpenNow: boolean;
    acceptsDineIn: boolean;
    acceptsTakeaway: boolean;
    qrOrderingEnabled: boolean;
    currency: string;
  };
  table: { id: string; name: string; code: string; seats: number; area: string | null };
  hasOrders: boolean;
}> {
  return withTenant(handle, context.organizationId, async (db) => {
    const hours = await queryRows<{
      day_of_week: number;
      is_closed: boolean;
      opens_at: string | null;
      closes_at: string | null;
    }>(
      db,
      sql`select day_of_week, is_closed, opens_at::text as opens_at, closes_at::text as closes_at
            from app.branch_operating_hours where branch_id = ${context.branchId}::uuid`,
    );

    const [settings] = await db
      .select()
      .from(branchSettings)
      .where(eq(branchSettings.branchId, context.branchId))
      .limit(1);

    const [restaurantRow] = await queryRows<{
      cuisine: string | null;
      description: string | null;
      logo_asset_id: string | null;
    }>(
      db,
      sql`select cuisine, description, logo_asset_id from app.restaurants where id = ${context.restaurantId}::uuid`,
    );

    const currency = await organizationCurrency(db, context.organizationId);
    // Read with the transaction we already hold: opening a second one on the same connection while
    // this one is in flight would deadlock the embedded driver.
    const sessionOrders = await db
      .select({ id: ordersTable.id })
      .from(ordersTable)
      .where(eq(ordersTable.diningSessionId, context.sessionId))
      .limit(1);

    return {
      sessionId: context.sessionId,
      sessionStartedAt: context.sessionOpenedAt,
      restaurant: {
        id: context.restaurantId,
        name: context.restaurantName,
        slug: context.restaurantSlug,
        cuisine: restaurantRow?.cuisine ?? null,
        description: restaurantRow?.description ?? null,
        logoUrl: restaurantRow?.logo_asset_id
          ? `/api/v1/assets/${restaurantRow.logo_asset_id}`
          : null,
      },
      branch: {
        id: context.branchId,
        name: context.branchName,
        city: context.branchCity,
        timezone: context.branchTimezone,
        isOpenNow: isOpenNowFor(
          hours.map((row) => ({
            dayOfWeek: Number(row.day_of_week),
            isClosed: row.is_closed,
            opensAt: row.opens_at,
            closesAt: row.closes_at,
          })),
          context.branchTimezone,
        ),
        acceptsDineIn: settings?.acceptsDineIn ?? true,
        acceptsTakeaway: settings?.acceptsTakeaway ?? true,
        qrOrderingEnabled: settings?.qrOrderingEnabled ?? true,
        currency,
      },
      table: {
        id: context.tableId,
        name: context.tableName,
        code: context.tableCode,
        seats: context.tableSeats,
        area: context.seatingArea,
      },
      hasOrders: sessionOrders.length > 0,
    };
  });
}

async function placeFor(
  handle: DatabaseHandle,
  organizationId: string,
  branchId: string,
  tableId: string | null,
): Promise<OrderPlace> {
  return withTenant(handle, organizationId, async (db) => {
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
      branchName: branch?.name ?? 'Restaurant',
      branchCity: branch?.city ?? null,
      tableName: table?.name ?? 'Takeaway',
      tableCode: table?.code ?? '',
    };
  });
}

async function hasReview(
  handle: DatabaseHandle,
  organizationId: string,
  orderId: string,
): Promise<boolean> {
  return withTenant(handle, organizationId, async (db) => {
    const [row] = await db
      .select({ id: reviews.id })
      .from(reviews)
      .where(eq(reviews.orderId, orderId))
      .limit(1);
    return Boolean(row);
  });
}

async function presentGuestOrder(
  handle: DatabaseHandle,
  organizationId: string,
  loaded: LoadedOrder,
  options: { trackingToken?: string } = {},
) {
  const place = await placeFor(handle, organizationId, loaded.order.branchId, loaded.order.tableId);
  const reviewed = await hasReview(handle, organizationId, loaded.order.id);
  const reviewable = ['served', 'completed'].includes(loaded.order.status) && !reviewed;
  return serialiseGuestOrder(loaded, { place, canReview: reviewable, ...options });
}

export async function guestOrderRoutes(app: FastifyInstance): Promise<void> {
  const handle = () => {
    const database = app.database;
    if (!database) throw AppError.dependencyUnavailable('The database is not configured.');
    return database;
  };

  app.post(
    '/public/tables/:token/session',
    {
      schema: {
        tags: ['Public ordering'],
        summary: 'Open or resume the dining session at this table',
        description:
          'Resolves the printed code to its restaurant, branch and table, then joins the table’s open session or starts one. An idle session is expired first, so a table that emptied overnight does not leak yesterday’s orders into today.',
        params: tokenParams,
        response: { 200: GuestTableContextSchema, ...errors },
      },
    },
    async (request) => {
      const { token } = request.params as { token: string };
      const context = await openGuestSession(handle(), token);
      return describeTable(handle(), context);
    },
  );

  app.post(
    '/public/tables/:token/quote',
    {
      schema: {
        tags: ['Public ordering'],
        summary: 'Price a basket for this table (authoritative)',
        description:
          'Every price in the response is resolved server-side from the published menu. The request carries choices only — there is nowhere to send a total.',
        params: tokenParams,
        body: GuestQuoteRequestSchema,
        response: { 200: GuestQuoteResponseSchema, ...errors },
      },
    },
    async (request) => {
      const { token } = request.params as { token: string };
      const body = request.body as {
        lines: Parameters<typeof resolveBasket>[3];
        orderType?: string;
      };
      const context = await openGuestSession(handle(), token);

      return withTenant(handle(), context.organizationId, async (db) => {
        const menu = await loadServedMenu(db, context.branchId);
        if (!menu) throw AppError.conflict('This restaurant has not published a menu yet.');

        const currency = await organizationCurrency(db, context.organizationId);
        const resolved = await resolveBasket(db, menu, context.branchId, body.lines, currency);
        const pricing = await loadPricingContext(
          db,
          context.organizationId,
          context.restaurantId,
          context.branchId,
          currency,
        );
        const priced = priceResolvedLines(resolved.lines, pricing);

        return {
          currency,
          lines: priced.lines.map((line: (typeof priced.lines)[number]) => ({
            productId: line.productId,
            variantId: line.variantId,
            name: line.name,
            variantName: line.variantName,
            quantity: line.quantity,
            unitPrice: formatMoney(line.unitPrice),
            lineTotal: formatMoney(line.lineSubtotal),
            modifiers: line.modifiers.map((modifier: (typeof line.modifiers)[number]) => ({
              id: modifier.id,
              name: modifier.name,
              priceDelta: formatMoney(modifier.priceDelta),
            })),
          })),
          subtotal: formatMoney(priced.subtotal),
          serviceCharge: formatMoney(priced.serviceCharge),
          tax: formatMoney(priced.tax),
          total: formatMoney(priced.total),
          taxRateName: pricing.taxRateName,
          taxRate: pricing.taxRate,
          serviceChargeRate: pricing.serviceChargeRate,
        };
      });
    },
  );

  app.post(
    '/public/tables/:token/orders',
    {
      schema: {
        tags: ['Public ordering'],
        summary: 'Place an order at this table',
        description:
          'Prices are re-resolved from the published menu inside the transaction — the totals in this request do not exist. Replaying the same `idempotencyKey` returns the original order instead of creating a second one.',
        params: tokenParams,
        body: CreateGuestOrderRequestSchema,
        response: { 201: GuestOrderSchema, ...errors },
      },
    },
    async (request, reply) => {
      const { token } = request.params as { token: string };
      const body = request.body as {
        idempotencyKey: string;
        orderType?: 'dine_in' | 'takeaway';
        guestNotes?: string | null;
        lines: Parameters<typeof resolveBasket>[3];
      };

      const context = await openGuestSession(handle(), token);

      const created = await createGuestOrder(handle(), context, {
        lines: body.lines,
        orderType: body.orderType ?? 'dine_in',
        guestNotes: body.guestNotes ?? null,
        idempotencyKey: body.idempotencyKey,
      });

      const loaded = await loadOrder(handle(), context.organizationId, created.orderId);
      const order = await presentGuestOrder(handle(), context.organizationId, loaded, {
        // The token exists in the client's hands exactly once. A replay cannot re-issue it.
        ...(created.replayed ? {} : { trackingToken: created.trackingToken }),
      });

      reply.code(201);
      reply.header('cache-control', 'no-store');
      if (created.replayed) reply.header('x-idempotent-replay', 'true');
      return order;
    },
  );

  app.get(
    '/public/tables/:token/orders',
    {
      schema: {
        tags: ['Public ordering'],
        summary: 'Orders placed at this table in the current session',
        params: tokenParams,
        response: { 200: GuestOrderListResponseSchema, ...errors },
      },
    },
    async (request) => {
      const { token } = request.params as { token: string };
      const context = await openGuestSession(handle(), token);
      const rows = await loadSessionOrders(handle(), context.organizationId, context.sessionId);

      const data = [];
      for (const row of rows) {
        const loaded = await loadOrder(handle(), context.organizationId, row.id);
        data.push(await presentGuestOrder(handle(), context.organizationId, loaded));
      }
      return { data };
    },
  );

  /**
   * An order addressed by the token issued at checkout.
   *
   * The token is an opaque secret, not a database id: it survives a phone restart, it can be shared
   * with the table, and it cannot be guessed by walking ids.
   */
  const resolveByToken = async (trackingToken: string) => {
    const found = await findOrderIdByTrackingToken(handle(), trackingToken);
    if (!found) throw AppError.notFound('This order link is no longer valid.');
    return found;
  };

  /**
   * An order addressed through the table it was placed at.
   *
   * This is the path the in-restaurant screens take, because a guest who reloads the page, switches
   * browsers or hands the phone to a friend should still reach their order. It grants nothing extra:
   * membership of the current session is checked against the same table token, and the session list
   * already exposes these orders.
   */
  const resolveFromSession = async (token: string, orderId: string) => {
    const context = await openGuestSession(handle(), token);
    const rows = await loadSessionOrders(handle(), context.organizationId, context.sessionId);
    if (!rows.some((row) => row.id === orderId)) {
      throw AppError.notFound('That order does not belong to this table.');
    }
    return { organizationId: context.organizationId, orderId };
  };

  const reviewTarget = async (organizationId: string, orderId: string) => {
    const loaded = await loadOrder(handle(), organizationId, orderId);
    if (!['served', 'completed'].includes(loaded.order.status)) {
      throw AppError.conflict('You can review an order once it has been served.');
    }
    return loaded;
  };

  const createReview = async (
    organizationId: string,
    loaded: LoadedOrder,
    body: {
      rating: number;
      foodRating?: number | null;
      serviceRating?: number | null;
      comment?: string | null;
      complaintCategory?: string | null;
    },
    reply: FastifyReply,
  ) => {
    const created = await withTenant(handle(), organizationId, async (db) => {
      const [existing] = await db
        .select({ id: reviews.id })
        .from(reviews)
        .where(eq(reviews.orderId, loaded.order.id))
        .limit(1);
      if (existing) throw AppError.conflict('This order has already been reviewed.');

      const [row] = await db
        .insert(reviews)
        .values({
          organizationId,
          branchId: loaded.order.branchId,
          orderId: loaded.order.id,
          rating: body.rating,
          foodRating: body.foodRating ?? null,
          serviceRating: body.serviceRating ?? null,
          comment: body.comment ?? null,
          complaintCategory: body.complaintCategory ?? null,
        })
        .returning();
      if (!row) throw new Error('The review was not saved.');
      return row;
    });

    reply.code(201);
    return {
      id: created.id,
      orderId: created.orderId,
      rating: created.rating,
      foodRating: created.foodRating,
      serviceRating: created.serviceRating,
      comment: created.comment,
      createdAt: created.createdAt.toISOString(),
    };
  };

  app.get(
    '/public/orders/:trackingToken',
    {
      schema: {
        tags: ['Public ordering'],
        summary: 'Track an order',
        description: 'Addressed by the opaque token issued at checkout; unknown tokens are a 404.',
        params: trackingParams,
        response: { 200: GuestOrderSchema, ...errors },
      },
    },
    async (request) => {
      const { trackingToken } = request.params as { trackingToken: string };
      const found = await resolveByToken(trackingToken);
      const loaded = await loadOrder(handle(), found.organizationId, found.orderId);
      return presentGuestOrder(handle(), found.organizationId, loaded);
    },
  );

  app.get(
    '/public/tables/:token/orders/:orderId',
    {
      schema: {
        tags: ['Public ordering'],
        summary: 'One order from this table’s current session',
        params: sessionOrderParams,
        response: { 200: GuestOrderSchema, ...errors },
      },
    },
    async (request) => {
      const { token, orderId } = request.params as { token: string; orderId: string };
      const found = await resolveFromSession(token, orderId);
      const loaded = await loadOrder(handle(), found.organizationId, found.orderId);
      return presentGuestOrder(handle(), found.organizationId, loaded);
    },
  );

  /**
   * Server-sent events: one-way push of the order's current state.
   *
   * A snapshot is sent immediately so the page renders from the stream alone; after that an event is
   * pushed whenever the kitchen moves the order. A slow re-read every 10 s converges the client if an
   * in-process emit was missed, and a comment every 20 s keeps proxies from closing an idle socket.
   */
  const streamSchema = {
    tags: ['Public ordering'],
    summary: 'Live order status (SSE)',
    description:
      'Sends `snapshot` on connect, then `status` frames as the order moves. Reconnect-safe: every frame is the full order.',
    response: { 200: { type: 'string' }, ...errors },
  } as const;

  app.get(
    '/public/orders/:trackingToken/stream',
    { schema: { ...streamSchema, params: trackingParams } },
    async (request, reply) => {
      const { trackingToken } = request.params as { trackingToken: string };
      const found = await resolveByToken(trackingToken);
      await streamOrder(app, reply, found.organizationId, found.orderId);
    },
  );

  app.get(
    '/public/tables/:token/orders/:orderId/stream',
    { schema: { ...streamSchema, params: sessionOrderParams } },
    async (request, reply) => {
      const { token, orderId } = request.params as { token: string; orderId: string };
      const found = await resolveFromSession(token, orderId);
      await streamOrder(app, reply, found.organizationId, found.orderId);
    },
  );

  const reviewSchema = {
    tags: ['Public ordering'],
    summary: 'Review a served order',
    description: 'Only a served or completed order can be reviewed, and only once.',
    body: SubmitReviewRequestSchema,
    response: { 201: ReviewSchema, ...errors },
  } as const;

  app.post(
    '/public/orders/:trackingToken/review',
    { schema: { ...reviewSchema, params: trackingParams } },
    async (request, reply) => {
      const { trackingToken } = request.params as { trackingToken: string };
      const found = await resolveByToken(trackingToken);
      const loaded = await reviewTarget(found.organizationId, found.orderId);
      return createReview(found.organizationId, loaded, request.body as never, reply);
    },
  );

  app.post(
    '/public/tables/:token/orders/:orderId/review',
    { schema: { ...reviewSchema, params: sessionOrderParams } },
    async (request, reply) => {
      const { token, orderId } = request.params as { token: string; orderId: string };
      const found = await resolveFromSession(token, orderId);
      const loaded = await reviewTarget(found.organizationId, found.orderId);
      return createReview(found.organizationId, loaded, request.body as never, reply);
    },
  );
}

/** Writes the SSE frames. Shared by the guest stream and any staff stream added later. */
export async function streamOrder(
  app: FastifyInstance,
  reply: FastifyReply,
  organizationId: string,
  orderId: string,
): Promise<void> {
  const handle = app.database;
  if (!handle) throw AppError.dependencyUnavailable('The database is not configured.');

  const load = async () => {
    const loaded = await loadOrder(handle, organizationId, orderId);
    const place = await placeFor(
      handle,
      organizationId,
      loaded.order.branchId,
      loaded.order.tableId,
    );
    const reviewed = await hasReview(handle, organizationId, loaded.order.id);
    const reviewable = ['served', 'completed'].includes(loaded.order.status) && !reviewed;
    return serialiseGuestOrder(loaded, { place, canReview: reviewable });
  };

  reply.hijack();
  const raw = reply.raw;
  raw.writeHead(200, {
    'content-type': 'text/event-stream; charset=utf-8',
    'cache-control': 'no-cache, no-transform',
    connection: 'keep-alive',
    // Proxies that buffer would defeat the point of streaming.
    'x-accel-buffering': 'no',
  });

  let closed = false;
  let lastStatus = '';

  const send = (type: 'snapshot' | 'status', order: Awaited<ReturnType<typeof load>>) => {
    // The frame is the contract shape; `EventSource` leaves validation to us.
    const event: OrderEvent = { type, order };
    raw.write(`event: ${type}\n`);
    raw.write(`data: ${JSON.stringify(event)}\n\n`);
  };

  const push = async () => {
    if (closed) return;
    try {
      const order = await load();
      if (order.status === lastStatus) return;
      const type = lastStatus === '' ? 'snapshot' : 'status';
      lastStatus = order.status;
      send(type, order);
    } catch {
      // A transient read failure must not kill the stream; the next tick retries.
    }
  };

  const unsubscribe = onOrderUpdate(orderId, () => void push());
  // Convergence net: if an emit was missed, this still delivers the change within 10 s.
  const poll = setInterval(() => void push(), 10_000);
  // Keeps intermediary proxies from treating the quiet connection as dead.
  const heartbeat = setInterval(() => {
    if (!closed) raw.write(': keep-alive\n\n');
  }, 20_000);

  const cleanup = () => {
    if (closed) return;
    closed = true;
    clearInterval(poll);
    clearInterval(heartbeat);
    unsubscribe();
    raw.end();
  };

  reply.raw.on('close', cleanup);
  reply.raw.on('error', cleanup);

  await push();
}

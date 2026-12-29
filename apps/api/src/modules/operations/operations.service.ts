/**
 * Kitchen and order operations.
 *
 * The ordering service answers "what did the guest order and what does it cost". This one answers
 * "who is cooking it, in what order, and how long is it taking" — and it owns the only code path that
 * moves an order after it has been placed.
 *
 * Four rules, each of which exists because of a way service actually goes wrong:
 *
 *  1. **The order status is derived, never typed.** A cook marks a ticket ready; the order becomes
 *     ready when its last ticket does. Nobody can set "ready" on an order whose food is not on the
 *     pass, and the guest's screen cannot disagree with the kitchen board.
 *  2. **Every transition is conditional on the version it read.** Two managers tapping "Accept" on
 *     the same order produce one acceptance and one 409, not two sets of tickets.
 *  3. **Work is idempotent under replay.** Starting a ticket twice is not an error; it converges.
 *  4. **Money changes only with a reason.** Edits and refunds append to their tables; nothing that
 *     was billed is silently rewritten.
 */
import type { OrderStatus, StationKind } from '@restaurant-os/contracts';
import { orderStatusTransitions } from '@restaurant-os/contracts';
import {
  branches,
  diningSessions,
  diningTables,
  kitchenStations,
  kitchenTicketItems,
  kitchenTickets,
  orderEdits,
  orderItemModifiers,
  orderItems,
  orderRefunds,
  orders,
  orderStatusHistory,
  outboxEvents,
  products,
  seatingAreas,
  withTenant,
  type Database,
  type DatabaseHandle,
} from '@restaurant-os/database';
import { and, asc, desc, eq, gte, inArray, isNull, lt, sql } from 'drizzle-orm';

import { AppError } from '../../platform/errors/app-error';
import { applyRate, formatMoney, parseMoney, parseRate } from '../../platform/money';
import { allocateProportionally, priceResolvedLines } from '../menus/pricing';
import {
  assertTransition,
  loadPricingContext,
  loadServedMenu,
  organizationCurrency,
  resolveBasket,
} from '../orders/orders.service';

export const STATION_KINDS: StationKind[] = ['hot', 'cold', 'bar', 'dessert', 'pass', 'other'];

const minutes = (value: number) => `${value} minutes`;
const MINUTE = 60_000;

function minutesBetween(from: Date, to: Date): number {
  return Math.max(0, Math.floor((to.getTime() - from.getTime()) / MINUTE));
}

/* ------------------------------------------------------------------------------------------------
 * Stations
 * ---------------------------------------------------------------------------------------------- */

export interface StationWithLoad {
  id: string;
  name: string;
  kind: string;
  defaultPrepMinutes: number;
  sortOrder: number;
  isActive: boolean;
  openTickets: number;
  oldestQueuedAt: Date | null;
}

export async function listStations(
  handle: DatabaseHandle,
  organizationId: string,
  branchId: string,
): Promise<StationWithLoad[]> {
  return withTenant(handle, organizationId, async (db) => {
    const stations = await db
      .select()
      .from(kitchenStations)
      .where(and(eq(kitchenStations.branchId, branchId), isNull(kitchenStations.deletedAt)))
      .orderBy(asc(kitchenStations.sortOrder), asc(kitchenStations.name));

    const load = await db
      .select({
        stationId: kitchenTickets.stationId,
        open: sql<number>`count(*)::int`,
        oldest: sql<string | null>`min(${kitchenTickets.createdAt})::text`,
      })
      .from(kitchenTickets)
      .where(
        and(
          eq(kitchenTickets.branchId, branchId),
          inArray(kitchenTickets.status, ['queued', 'in_progress']),
        ),
      )
      .groupBy(kitchenTickets.stationId);

    return stations.map((station) => {
      const row = load.find((entry) => entry.stationId === station.id);
      return {
        id: station.id,
        name: station.name,
        kind: station.kind,
        defaultPrepMinutes: station.defaultPrepMinutes,
        sortOrder: station.sortOrder,
        isActive: station.isActive,
        openTickets: Number(row?.open ?? 0),
        oldestQueuedAt: row?.oldest ? new Date(row.oldest) : null,
      };
    });
  });
}

export async function createStation(
  handle: DatabaseHandle,
  organizationId: string,
  branchId: string,
  input: {
    name: string;
    kind?: StationKind;
    defaultPrepMinutes?: number;
    sortOrder?: number;
  },
): Promise<{ id: string }> {
  return withTenant(handle, organizationId, async (db) => {
    const [existing] = await db
      .select({ id: kitchenStations.id })
      .from(kitchenStations)
      .where(
        and(
          eq(kitchenStations.branchId, branchId),
          sql`lower(${kitchenStations.name}) = lower(${input.name})`,
          isNull(kitchenStations.deletedAt),
        ),
      )
      .limit(1);
    if (existing) {
      throw AppError.conflict(`This branch already has a station called "${input.name}".`);
    }

    const [row] = await db
      .insert(kitchenStations)
      .values({
        organizationId,
        branchId,
        name: input.name.trim(),
        kind: input.kind ?? 'hot',
        defaultPrepMinutes: input.defaultPrepMinutes ?? 10,
        sortOrder: input.sortOrder ?? 0,
      })
      .returning({ id: kitchenStations.id });
    if (!row) throw new Error('The station was not created.');
    return { id: row.id };
  });
}

export async function updateStation(
  handle: DatabaseHandle,
  organizationId: string,
  stationId: string,
  patch: {
    name?: string;
    kind?: StationKind;
    defaultPrepMinutes?: number;
    sortOrder?: number;
    isActive?: boolean;
  },
): Promise<{ id: string }> {
  return withTenant(handle, organizationId, async (db) => {
    const [row] = await db
      .update(kitchenStations)
      .set({
        ...(patch.name !== undefined ? { name: patch.name.trim() } : {}),
        ...(patch.kind !== undefined ? { kind: patch.kind } : {}),
        ...(patch.defaultPrepMinutes !== undefined
          ? { defaultPrepMinutes: patch.defaultPrepMinutes }
          : {}),
        ...(patch.sortOrder !== undefined ? { sortOrder: patch.sortOrder } : {}),
        ...(patch.isActive !== undefined ? { isActive: patch.isActive } : {}),
      })
      .where(and(eq(kitchenStations.id, stationId), isNull(kitchenStations.deletedAt)))
      .returning({ id: kitchenStations.id });
    if (!row) throw AppError.notFound('The requested station was not found.');
    return { id: row.id };
  });
}

/**
 * Finds the station that cooks a given kind of work, creating a sensible default the first time.
 *
 * A branch that has configured nothing still has to be able to accept an order — refusing service
 * because nobody created a station is the wrong failure. The fallback is created deliberately and
 * once, then it is just another station an operator can rename.
 */
async function stationForKind(
  db: Database,
  organizationId: string,
  branchId: string,
  kind: string,
): Promise<{ id: string; name: string; defaultPrepMinutes: number }> {
  const pick = async (condition?: ReturnType<typeof and>) => {
    const [row] = await db
      .select({
        id: kitchenStations.id,
        name: kitchenStations.name,
        defaultPrepMinutes: kitchenStations.defaultPrepMinutes,
      })
      .from(kitchenStations)
      .where(
        and(
          eq(kitchenStations.branchId, branchId),
          eq(kitchenStations.isActive, true),
          isNull(kitchenStations.deletedAt),
          condition,
        ),
      )
      .orderBy(asc(kitchenStations.sortOrder))
      .limit(1);
    return row;
  };

  const matching = await pick(eq(kitchenStations.kind, kind));
  if (matching) return matching;

  const any = await pick();
  if (any) return any;

  const [created] = await db
    .insert(kitchenStations)
    .values({
      organizationId,
      branchId,
      name: 'Kitchen',
      kind: 'hot',
      defaultPrepMinutes: 12,
      sortOrder: 0,
    })
    .returning({
      id: kitchenStations.id,
      name: kitchenStations.name,
      defaultPrepMinutes: kitchenStations.defaultPrepMinutes,
    });
  if (!created) throw new Error('The default station was not created.');
  return created;
}

/* ------------------------------------------------------------------------------------------------
 * Status derivation
 * ---------------------------------------------------------------------------------------------- */

/**
 * Walks an order to a target status along legal edges, writing one history row per edge.
 *
 * It refuses to skip: an order does not jump from `confirmed` to `ready` because a single-ticket
 * order was bumped twice. That matters for the guest's timeline, which shows each step the food
 * passed through rather than a jump that looks like a bug.
 */
async function advanceOrder(
  db: Database,
  params: {
    orderId: string;
    organizationId: string;
    branchId: string;
    from: OrderStatus;
    to: OrderStatus;
    reason: string;
  },
): Promise<OrderStatus> {
  let current = params.from;
  const stamps: Partial<Record<OrderStatus, Record<string, Date>>> = {
    confirmed: {},
    preparing: { preparingAt: new Date() },
    ready: { readyAt: new Date() },
    served: { servedAt: new Date() },
    completed: { completedAt: new Date() },
  };

  let guard = 0;
  while (current !== params.to) {
    const allowed = orderStatusTransitions[current];
    // Prefer the direct edge; otherwise take the first edge that moves towards the target.
    const next: OrderStatus | undefined = allowed.includes(params.to)
      ? params.to
      : allowed.find((candidate) => candidate !== 'cancelled');
    if (!next) {
      throw AppError.conflict(`An order cannot move from "${current}" to "${params.to}".`);
    }
    if (next === 'cancelled') {
      throw AppError.conflict('An order cannot reach that status without being cancelled.');
    }
    assertTransition(current, next);

    await db
      .update(orders)
      .set({
        status: next,
        version: sql`${orders.version} + 1`,
        ...(stamps[next] ?? {}),
      })
      .where(eq(orders.id, params.orderId));

    await db.insert(orderStatusHistory).values({
      organizationId: params.organizationId,
      branchId: params.branchId,
      orderId: params.orderId,
      fromStatus: current,
      toStatus: next,
      actorType: 'system',
      reason: params.reason,
    });

    await db.insert(outboxEvents).values({
      organizationId: params.organizationId,
      branchId: params.branchId,
      name: `order.${next}`,
      aggregateType: 'order',
      aggregateId: params.orderId,
      actorType: 'system',
      payload: { orderId: params.orderId, from: current, to: next, reason: params.reason },
    });

    current = next;
    guard += 1;
    if (guard > 6) throw new Error('The order status walk did not converge.');
  }

  return current;
}

/* ------------------------------------------------------------------------------------------------
 * Accept / reject
 * ---------------------------------------------------------------------------------------------- */

export interface AcceptedOrder {
  orderId: string;
  status: OrderStatus;
  estimateMinutes: number;
  estimatedReadyAt: string;
  tickets: { id: string; stationId: string; stationName: string; estimateMinutes: number }[];
}

/**
 * Accepts an order: routes every line to a station, creates one ticket per station, tells the guest
 * how long it will be, and moves the order to `confirmed` — all in one transaction.
 *
 * `expectedVersion` is optional but honoured when supplied: a screen that shows "Accept" for an order
 * that has since been cancelled gets a 409 instead of quietly resurrecting it.
 */
export async function acceptOrder(
  handle: DatabaseHandle,
  params: {
    organizationId: string;
    orderId: string;
    actorId: string;
    estimateMinutes?: number;
    expectedVersion?: number;
  },
): Promise<AcceptedOrder> {
  return withTenant(handle, params.organizationId, async (db) => {
    const [order] = await db.select().from(orders).where(eq(orders.id, params.orderId)).limit(1);
    if (!order) throw AppError.notFound('The requested order was not found.');

    if (order.status === 'confirmed' || order.status === 'preparing') {
      // Accepting twice is a replay, not an error: return where it already is.
      const existing = await db
        .select({
          id: kitchenTickets.id,
          stationId: kitchenTickets.stationId,
          estimateMinutes: kitchenTickets.estimateMinutes,
        })
        .from(kitchenTickets)
        .where(eq(kitchenTickets.orderId, order.id));
      return {
        orderId: order.id,
        status: order.status as OrderStatus,
        estimateMinutes: order.estimatedPrepMinutes ?? 10,
        estimatedReadyAt: (order.estimatedReadyAt ?? new Date()).toISOString(),
        tickets: existing.map((ticket) => ({
          id: ticket.id,
          stationId: ticket.stationId,
          stationName: '',
          estimateMinutes: ticket.estimateMinutes,
        })),
      };
    }

    if (order.status !== 'placed') {
      throw AppError.conflict(`This order is ${order.status} and can no longer be accepted.`);
    }
    if (params.expectedVersion !== undefined && order.version !== params.expectedVersion) {
      throw AppError.conflict(
        'Someone else changed this order while your screen was open. Reload and try again.',
      );
    }

    const items = await db
      .select()
      .from(orderItems)
      .where(eq(orderItems.orderId, order.id))
      .orderBy(asc(orderItems.sortOrder));

    // Route every line, group by station, and remember the slowest station for the promise.
    const stationCache = new Map<
      string,
      { id: string; name: string; defaultPrepMinutes: number }
    >();
    const routed: { itemId: string; stationId: string; estimate: number; stationName: string }[] =
      [];

    for (const item of items) {
      const [product] = item.productId
        ? await db
            .select({ stationKind: products.stationKind })
            .from(products)
            .where(eq(products.id, item.productId))
            .limit(1)
        : [];
      const kind = product?.stationKind ?? 'hot';
      let station = stationCache.get(kind);
      if (!station) {
        station = await stationForKind(db, params.organizationId, order.branchId, kind);
        stationCache.set(kind, station);
      }
      routed.push({
        itemId: item.id,
        stationId: station.id,
        estimate: station.defaultPrepMinutes,
        stationName: station.name,
      });
    }

    const byStation = new Map<
      string,
      { stationId: string; stationName: string; estimate: number; itemIds: string[] }
    >();
    for (const entry of routed) {
      const group = byStation.get(entry.stationId) ?? {
        stationId: entry.stationId,
        stationName: entry.stationName,
        estimate: entry.estimate,
        itemIds: [],
      };
      group.itemIds.push(entry.itemId);
      group.estimate = Math.max(group.estimate, entry.estimate);
      byStation.set(entry.stationId, group);
    }

    // Update the lines first so a ticket's items are always routable.
    for (const entry of routed) {
      await db
        .update(orderItems)
        .set({ stationId: entry.stationId, prepState: 'queued' })
        .where(eq(orderItems.id, entry.itemId));
    }

    const created: AcceptedOrder['tickets'] = [];
    for (const group of byStation.values()) {
      const [ticket] = await db
        .insert(kitchenTickets)
        .values({
          organizationId: params.organizationId,
          branchId: order.branchId,
          orderId: order.id,
          stationId: group.stationId,
          priority: order.priority,
          estimateMinutes: group.estimate,
        })
        .returning({
          id: kitchenTickets.id,
          estimateMinutes: kitchenTickets.estimateMinutes,
        });
      if (!ticket) throw new Error('The kitchen ticket was not created.');

      await db.insert(kitchenTicketItems).values(
        group.itemIds.map((orderItemId) => ({
          organizationId: params.organizationId,
          ticketId: ticket.id,
          orderItemId,
        })),
      );

      created.push({
        id: ticket.id,
        stationId: group.stationId,
        stationName: group.stationName,
        estimateMinutes: ticket.estimateMinutes,
      });
    }

    const estimateMinutes =
      params.estimateMinutes ??
      created.reduce((slowest, ticket) => Math.max(slowest, ticket.estimateMinutes), 5);
    const readyAt = new Date(Date.now() + estimateMinutes * MINUTE);

    // The acceptance facts first, conditionally on the version we read: a second acceptance that
    // raced past the early return above stops here with 0 rows rather than duplicating tickets.
    const stamped = await db
      .update(orders)
      .set({
        acceptedAt: new Date(),
        acceptedByUserId: params.actorId,
        estimatedPrepMinutes: estimateMinutes,
        estimatedReadyAt: readyAt,
        version: order.version + 1,
      })
      .where(and(eq(orders.id, order.id), eq(orders.version, order.version)))
      .returning({ id: orders.id });
    if (stamped.length === 0) {
      throw AppError.conflict(
        'This order was accepted by someone else a moment ago. Reload the board.',
      );
    }

    // The status walk writes `order.confirmed`, its history row and its outbox event.
    await advanceOrder(db, {
      orderId: order.id,
      organizationId: params.organizationId,
      branchId: order.branchId,
      from: 'placed',
      to: 'confirmed',
      reason: `Accepted by staff · ${minutes(estimateMinutes)} estimate`,
    });

    return {
      orderId: order.id,
      status: 'confirmed' as OrderStatus,
      estimateMinutes,
      estimatedReadyAt: readyAt.toISOString(),
      tickets: created,
    };
  });
}

export async function rejectOrder(
  handle: DatabaseHandle,
  params: {
    organizationId: string;
    orderId: string;
    actorId: string;
    reason: string;
    requestRefund?: boolean;
  },
): Promise<{ orderId: string; status: OrderStatus; refundId: string | null }> {
  return withTenant(handle, params.organizationId, async (db) => {
    const [order] = await db.select().from(orders).where(eq(orders.id, params.orderId)).limit(1);
    if (!order) throw AppError.notFound('The requested order was not found.');
    if (order.status === 'cancelled') {
      return { orderId: order.id, status: 'cancelled', refundId: null };
    }
    if (!['placed', 'confirmed'].includes(order.status)) {
      throw AppError.conflict(
        'An order that is already being cooked cannot be rejected — cancel it instead.',
      );
    }

    const now = new Date();
    await db
      .update(orders)
      .set({
        status: 'cancelled',
        version: order.version + 1,
        cancelledAt: now,
        rejectionReason: params.reason,
        cancellationReason: params.reason,
      })
      .where(eq(orders.id, order.id));

    await db.insert(orderStatusHistory).values({
      organizationId: params.organizationId,
      branchId: order.branchId,
      orderId: order.id,
      fromStatus: order.status,
      toStatus: 'cancelled',
      changedByUserId: params.actorId,
      actorType: 'staff',
      reason: params.reason,
    });

    await db.insert(outboxEvents).values({
      organizationId: params.organizationId,
      branchId: order.branchId,
      name: 'order.rejected',
      aggregateType: 'order',
      aggregateId: order.id,
      actorType: 'user',
      actorId: params.actorId,
      payload: { orderId: order.id, reason: params.reason },
    });

    // Nothing was cooked, but the guest may already have been charged elsewhere: record the decision.
    let refundId: string | null = null;
    if (params.requestRefund) {
      const [refund] = await db
        .insert(orderRefunds)
        .values({
          organizationId: params.organizationId,
          branchId: order.branchId,
          orderId: order.id,
          amount: order.grandTotal,
          currency: order.currency,
          reason: `Order rejected: ${params.reason}`,
          requestedByUserId: params.actorId,
        })
        .returning({ id: orderRefunds.id });
      refundId = refund?.id ?? null;
    }

    return { orderId: order.id, status: 'cancelled' as OrderStatus, refundId };
  });
}

/* ------------------------------------------------------------------------------------------------
 * Tickets: the kitchen's unit of work
 * ---------------------------------------------------------------------------------------------- */

export interface TicketRow {
  id: string;
  orderId: string;
  orderNumber: number;
  stationId: string;
  stationName: string;
  status: 'queued' | 'in_progress' | 'ready' | 'cancelled';
  priority: number;
  estimateMinutes: number;
  tableName: string;
  orderType: string;
  createdAt: Date;
  startedAt: Date | null;
  readyAt: Date | null;
  recallCount: number;
  ageMinutes: number;
  isLate: boolean;
  items: {
    orderItemId: string;
    name: string;
    variantName: string | null;
    quantity: number;
    notes: string | null;
    modifiers: string[];
    prepState: string;
  }[];
}

/**
 * The kitchen board: every open ticket in a branch, ready to render.
 *
 * Items are read from `order_items` (not from the ticket links) so a line removed by a manager
 * disappears from the ticket without the append-only link table being rewritten.
 */
export async function listTickets(
  handle: DatabaseHandle,
  organizationId: string,
  params: { branchId: string; stationId?: string; includeReady?: boolean },
  now = new Date(),
): Promise<{ tickets: TicketRow[]; stations: StationWithLoad[] }> {
  const tickets = await withTenant(handle, organizationId, async (db) => {
    const rows = await db
      .select({
        id: kitchenTickets.id,
        orderId: kitchenTickets.orderId,
        stationId: kitchenTickets.stationId,
        stationName: kitchenStations.name,
        status: kitchenTickets.status,
        priority: kitchenTickets.priority,
        estimateMinutes: kitchenTickets.estimateMinutes,
        createdAt: kitchenTickets.createdAt,
        startedAt: kitchenTickets.startedAt,
        readyAt: kitchenTickets.readyAt,
        recallCount: kitchenTickets.recallCount,
        orderNumber: orders.orderNumber,
        orderType: orders.orderType,
        tableName: diningTables.name,
      })
      .from(kitchenTickets)
      .innerJoin(kitchenStations, eq(kitchenStations.id, kitchenTickets.stationId))
      .innerJoin(orders, eq(orders.id, kitchenTickets.orderId))
      .leftJoin(diningTables, eq(diningTables.id, orders.tableId))
      .where(
        and(
          eq(kitchenTickets.branchId, params.branchId),
          params.stationId ? eq(kitchenTickets.stationId, params.stationId) : undefined,
          params.includeReady
            ? inArray(kitchenTickets.status, ['queued', 'in_progress', 'ready'])
            : inArray(kitchenTickets.status, ['queued', 'in_progress']),
        ),
      )
      // Rush and VIP first, then oldest: the order a kitchen should actually cook in.
      .orderBy(desc(kitchenTickets.priority), asc(kitchenTickets.createdAt));

    if (rows.length === 0) return [];

    const items = await db
      .select({
        ticketId: kitchenTicketItems.ticketId,
        orderItemId: orderItems.id,
        name: orderItems.productName,
        variantName: orderItems.variantName,
        quantity: orderItems.quantity,
        notes: orderItems.notes,
        prepState: orderItems.prepState,
        sortOrder: orderItems.sortOrder,
      })
      .from(kitchenTicketItems)
      .innerJoin(orderItems, eq(orderItems.id, kitchenTicketItems.orderItemId))
      .where(
        inArray(
          kitchenTicketItems.ticketId,
          rows.map((row) => row.id),
        ),
      );

    // Same transaction, same `db`: nesting `withTenant` on one connection would deadlock.
    const modifiers = await db
      .select({
        orderItemId: orderItemModifiers.orderItemId,
        name: orderItemModifiers.modifierName,
      })
      .from(orderItemModifiers)
      .where(
        inArray(
          orderItemModifiers.orderItemId,
          items.map((item) => item.orderItemId),
        ),
      );

    return rows.map((row) => {
      const since = row.startedAt ?? row.createdAt;
      const ageMinutes = minutesBetween(since, now);
      return {
        id: row.id,
        orderId: row.orderId,
        orderNumber: row.orderNumber,
        stationId: row.stationId,
        stationName: row.stationName,
        status: row.status as TicketRow['status'],
        priority: row.priority,
        estimateMinutes: row.estimateMinutes,
        tableName: row.tableName ?? 'Takeaway',
        orderType: row.orderType,
        createdAt: row.createdAt,
        startedAt: row.startedAt,
        readyAt: row.readyAt,
        recallCount: row.recallCount,
        ageMinutes,
        isLate:
          row.status !== 'ready' && row.status !== 'cancelled' && ageMinutes > row.estimateMinutes,
        items: items
          .filter((item) => item.ticketId === row.id && item.prepState !== 'cancelled')
          .sort((left, right) => left.sortOrder - right.sortOrder)
          .map((item) => ({
            orderItemId: item.orderItemId,
            name: item.name,
            variantName: item.variantName,
            quantity: item.quantity,
            notes: item.notes,
            modifiers: modifiers
              .filter((modifier) => modifier.orderItemId === item.orderItemId)
              .map((modifier) => modifier.name),
            prepState: item.prepState,
          })),
      };
    });
  });

  const stations = await listStations(handle, organizationId, params.branchId);
  return { tickets, stations };
}

interface TicketContext {
  ticket: typeof kitchenTickets.$inferSelect;
  order: typeof orders.$inferSelect;
}

async function loadTicket(
  db: Database,
  organizationId: string,
  ticketId: string,
): Promise<TicketContext> {
  const [ticket] = await db
    .select()
    .from(kitchenTickets)
    .where(eq(kitchenTickets.id, ticketId))
    .limit(1);
  if (!ticket) throw AppError.notFound('The requested ticket was not found.');
  const [order] = await db.select().from(orders).where(eq(orders.id, ticket.orderId)).limit(1);
  if (!order) throw AppError.notFound('The requested order was not found.');
  if (order.organizationId !== organizationId) {
    throw AppError.notFound('The requested ticket was not found.');
  }
  return { ticket, order };
}

/** Re-derives the order's status from its tickets and walks the difference. */
async function syncOrderWithTickets(
  db: Database,
  organizationId: string,
  order: typeof orders.$inferSelect,
): Promise<OrderStatus> {
  const tickets = await db
    .select({ status: kitchenTickets.status })
    .from(kitchenTickets)
    .where(eq(kitchenTickets.orderId, order.id));

  const live = tickets.filter((ticket) => ticket.status !== 'cancelled');
  if (live.length === 0) return order.status as OrderStatus;

  const anyStarted = live.some((ticket) => ticket.status !== 'queued');
  const allReady = live.every((ticket) => ticket.status === 'ready');

  const target: OrderStatus = allReady ? 'ready' : anyStarted ? 'preparing' : 'confirmed';
  const current = order.status as OrderStatus;
  if (current === target) return current;
  if (['served', 'completed', 'cancelled'].includes(current)) return current;

  return advanceOrder(db, {
    orderId: order.id,
    organizationId,
    branchId: order.branchId,
    from: current,
    to: target,
    reason: 'Auto: kitchen progress',
  });
}

export interface TicketActionResult {
  ticketId: string;
  ticketStatus: TicketRow['status'];
  orderId: string;
  orderStatus: OrderStatus;
}

/**
 * Starts a ticket: the ticket and its lines go to `in_progress`, the order to `preparing`.
 *
 * Replaying it on an already-started ticket converges rather than failing — two cooks reaching for
 * the same ticket during a rush should not produce an error dialog.
 */
export async function startTicket(
  handle: DatabaseHandle,
  params: { organizationId: string; ticketId: string; actorId: string },
): Promise<TicketActionResult> {
  return withTenant(handle, params.organizationId, async (db) => {
    const { ticket, order } = await loadTicket(db, params.organizationId, params.ticketId);
    if (ticket.status === 'cancelled') {
      throw AppError.conflict('This ticket was cancelled with its order.');
    }
    if (ticket.status !== 'in_progress') {
      const now = new Date();
      await db
        .update(kitchenTickets)
        .set({
          status: 'in_progress',
          startedAt: ticket.startedAt ?? now,
          priority: order.priority,
        })
        .where(eq(kitchenTickets.id, ticket.id));

      const links = await db
        .select({ orderItemId: kitchenTicketItems.orderItemId })
        .from(kitchenTicketItems)
        .where(eq(kitchenTicketItems.ticketId, ticket.id));
      if (links.length > 0) {
        await db
          .update(orderItems)
          .set({ prepState: 'in_progress', prepStartedAt: now })
          .where(
            inArray(
              orderItems.id,
              links.map((link) => link.orderItemId),
            ),
          );
      }
    }

    const orderStatus = await syncOrderWithTickets(db, params.organizationId, order);
    return {
      ticketId: ticket.id,
      ticketStatus: 'in_progress',
      orderId: order.id,
      orderStatus,
    };
  });
}

/**
 * Marks a ticket ready. When it was the last one outstanding, the order becomes ready — the guest's
 * "Ready — on its way" and the kitchen's green ticket are the same fact.
 */
export async function readyTicket(
  handle: DatabaseHandle,
  params: { organizationId: string; ticketId: string; actorId: string },
): Promise<TicketActionResult> {
  return withTenant(handle, params.organizationId, async (db) => {
    const { ticket, order } = await loadTicket(db, params.organizationId, params.ticketId);
    if (ticket.status === 'cancelled') {
      throw AppError.conflict('This ticket was cancelled with its order.');
    }

    const now = new Date();
    if (ticket.status !== 'ready') {
      await db
        .update(kitchenTickets)
        .set({ status: 'ready', readyAt: now, startedAt: ticket.startedAt ?? now })
        .where(eq(kitchenTickets.id, ticket.id));

      const links = await db
        .select({ orderItemId: kitchenTicketItems.orderItemId })
        .from(kitchenTicketItems)
        .where(eq(kitchenTicketItems.ticketId, ticket.id));
      if (links.length > 0) {
        await db
          .update(orderItems)
          .set({
            prepState: 'ready',
            prepReadyAt: now,
            prepStartedAt: sql`coalesce(${orderItems.prepStartedAt}, ${now.toISOString()}::timestamptz)`,
          })
          .where(
            inArray(
              orderItems.id,
              links.map((link) => link.orderItemId),
            ),
          );
      }
    }

    const orderStatus = await syncOrderWithTickets(db, params.organizationId, order);
    return { ticketId: ticket.id, ticketStatus: 'ready', orderId: order.id, orderStatus };
  });
}

/** Puts a ready ticket back on the station — the food came back, or the pass was too early. */
export async function recallTicket(
  handle: DatabaseHandle,
  params: { organizationId: string; ticketId: string; actorId: string; reason?: string | null },
): Promise<TicketActionResult> {
  return withTenant(handle, params.organizationId, async (db) => {
    const { ticket, order } = await loadTicket(db, params.organizationId, params.ticketId);
    if (ticket.status !== 'ready') {
      throw AppError.conflict('Only a ready ticket can be recalled.');
    }
    if (['served', 'completed', 'cancelled'].includes(order.status)) {
      throw AppError.conflict('This order has already left the kitchen.');
    }

    await db
      .update(kitchenTickets)
      .set({
        status: 'in_progress',
        readyAt: null,
        recallCount: ticket.recallCount + 1,
      })
      .where(eq(kitchenTickets.id, ticket.id));

    const links = await db
      .select({ orderItemId: kitchenTicketItems.orderItemId })
      .from(kitchenTicketItems)
      .where(eq(kitchenTicketItems.ticketId, ticket.id));
    if (links.length > 0) {
      await db
        .update(orderItems)
        .set({ prepState: 'in_progress', prepReadyAt: null })
        .where(
          inArray(
            orderItems.id,
            links.map((link) => link.orderItemId),
          ),
        );
    }

    // The order goes back to preparing: `ready` is not a place it can stay while food is cooking.
    const from = order.status as OrderStatus;
    if (from === 'ready') {
      await advanceOrder(db, {
        orderId: order.id,
        organizationId: params.organizationId,
        branchId: order.branchId,
        from: 'ready',
        to: 'preparing',
        reason: params.reason ?? 'Auto: ticket recalled',
      });
    }

    const status = from === 'ready' ? ('preparing' as OrderStatus) : from;
    return {
      ticketId: ticket.id,
      ticketStatus: 'in_progress',
      orderId: order.id,
      orderStatus: status,
    };
  });
}

/* ------------------------------------------------------------------------------------------------
 * Priority, estimates and edits
 * ---------------------------------------------------------------------------------------------- */

export async function setOrderPriority(
  handle: DatabaseHandle,
  params: {
    organizationId: string;
    orderId: string;
    actorId: string;
    priority: number;
    reason?: string | null;
  },
): Promise<{ orderId: string; priority: number }> {
  return withTenant(handle, params.organizationId, async (db) => {
    const [order] = await db.select().from(orders).where(eq(orders.id, params.orderId)).limit(1);
    if (!order) throw AppError.notFound('The requested order was not found.');
    if (['completed', 'cancelled'].includes(order.status)) {
      throw AppError.conflict('A finished order cannot be re-prioritised.');
    }

    await db
      .update(orders)
      .set({ priority: params.priority, version: order.version + 1 })
      .where(eq(orders.id, order.id));
    // Tickets carry the priority so the kitchen queue sorts without joining orders.
    await db
      .update(kitchenTickets)
      .set({ priority: params.priority })
      .where(eq(kitchenTickets.orderId, order.id));

    await db.insert(orderEdits).values({
      organizationId: params.organizationId,
      branchId: order.branchId,
      orderId: order.id,
      kind: 'priority_changed',
      detail: { from: order.priority, to: params.priority },
      reason: params.reason ?? null,
      actorUserId: params.actorId,
    });

    return { orderId: order.id, priority: params.priority };
  });
}

export interface ModifyOrderResult {
  orderId: string;
  added: number;
  removed: number;
  subtotal: string;
  serviceCharge: string;
  tax: string;
  total: string;
}

/**
 * Changes an order that has already been sent to the kitchen.
 *
 * Adding runs through the same resolver the guest's basket used, so an added dish is priced from the
 * published menu with the branch's overrides — a manager cannot type a price. Removing takes the line
 * off the bill, keeps the evidence in `order_edits`, and cancels any ticket left with no work on it.
 *
 * Refused once the food is ready: at that point the remedy is a cancellation and a refund decision,
 * not a quietly edited bill.
 */
export async function modifyOrder(
  handle: DatabaseHandle,
  params: {
    organizationId: string;
    orderId: string;
    actorId: string;
    addLines?: {
      productId: string;
      variantId?: string | null;
      modifierIds?: string[];
      quantity: number;
      notes?: string | null;
    }[];
    removeItemIds?: string[];
    reason: string;
  },
): Promise<ModifyOrderResult> {
  return withTenant(handle, params.organizationId, async (db) => {
    const [order] = await db.select().from(orders).where(eq(orders.id, params.orderId)).limit(1);
    if (!order) throw AppError.notFound('The requested order was not found.');
    if (!['placed', 'confirmed', 'preparing'].includes(order.status)) {
      throw AppError.conflict(
        `This order is ${order.status}. Once food is ready, use a cancellation and a refund instead of an edit.`,
      );
    }

    const items = await db
      .select()
      .from(orderItems)
      .where(eq(orderItems.orderId, order.id))
      .orderBy(asc(orderItems.sortOrder));

    let removed = 0;
    if (params.removeItemIds?.length) {
      const targets = items.filter((item) => params.removeItemIds!.includes(item.id));
      if (targets.length !== params.removeItemIds.length) {
        throw AppError.notFound('One of the lines you tried to remove is not on this order.');
      }
      if (targets.length >= items.length) {
        throw AppError.validation('The request payload is invalid.', [
          { path: 'removeItemIds', message: 'An order cannot be emptied — cancel it instead.' },
        ]);
      }

      await db.delete(orderItems).where(
        inArray(
          orderItems.id,
          targets.map((item) => item.id),
        ),
      );
      // The ticket keeps its link rows: which ticket carried a line that was later removed is part of
      // the record. A ticket with nothing left on it is cancelled so the kitchen stops seeing it.
      for (const ticket of await db
        .select({ id: kitchenTickets.id })
        .from(kitchenTickets)
        .where(eq(kitchenTickets.orderId, order.id))) {
        const remaining = await db
          .select({ orderItemId: kitchenTicketItems.orderItemId })
          .from(kitchenTicketItems)
          .innerJoin(orderItems, eq(orderItems.id, kitchenTicketItems.orderItemId))
          .where(eq(kitchenTicketItems.ticketId, ticket.id));
        if (remaining.length === 0) {
          await db
            .update(kitchenTickets)
            .set({ status: 'cancelled' })
            .where(eq(kitchenTickets.id, ticket.id));
        }
      }

      await db.insert(orderEdits).values({
        organizationId: params.organizationId,
        branchId: order.branchId,
        orderId: order.id,
        kind: 'items_removed',
        detail: {
          reason: params.reason,
          items: targets.map((item) => ({
            id: item.id,
            name: item.productName,
            quantity: item.quantity,
            unitPrice: formatMoney(parseMoney(item.unitPrice)),
            lineTotal: formatMoney(parseMoney(item.lineTotal)),
          })),
        },
        reason: params.reason,
        actorUserId: params.actorId,
      });
      removed = targets.length;
    }

    let added = 0;
    if (params.addLines?.length) {
      // The same resolver the guest's basket used: prices come from the published menu, with this
      // branch's overrides. A manager adding a dish cannot type its price.
      const menu = await loadServedMenu(db, order.branchId);
      if (!menu) throw AppError.conflict('This restaurant has not published a menu yet.');

      const [branchRow] = await db
        .select({ restaurantId: branches.restaurantId })
        .from(branches)
        .where(eq(branches.id, order.branchId))
        .limit(1);
      if (!branchRow) throw AppError.notFound('The requested branch was not found.');

      const currency = await organizationCurrency(db, order.organizationId);
      const resolved = await resolveBasket(
        db,
        menu,
        order.branchId,
        params.addLines.map((line) => ({
          productId: line.productId,
          variantId: line.variantId ?? null,
          modifierIds: line.modifierIds ?? [],
          quantity: line.quantity,
          notes: line.notes ?? null,
        })),
        currency,
      );
      const pricing = await loadPricingContext(
        db,
        order.organizationId,
        branchRow.restaurantId,
        order.branchId,
        currency,
      );
      const priced = priceResolvedLines(resolved.lines, pricing);
      const allocatedTax = allocateProportionally(
        priced.lines.map((line) => line.lineSubtotal),
        priced.tax,
        priced.lines.map((line) => line.lineSubtotal),
      );

      const nextSort = items.reduce((highest, item) => Math.max(highest, item.sortOrder), 0) + 1;

      for (const [index, line] of priced.lines.entries()) {
        const [stationRow] = line.productId
          ? await db
              .select({ stationKind: products.stationKind })
              .from(products)
              .where(eq(products.id, line.productId))
              .limit(1)
          : [];
        const station = await stationForKind(
          db,
          params.organizationId,
          order.branchId,
          stationRow?.stationKind ?? 'hot',
        );

        const [inserted] = await db
          .insert(orderItems)
          .values({
            organizationId: order.organizationId,
            branchId: order.branchId,
            orderId: order.id,
            productId: line.productId,
            variantId: line.variantId,
            productName: line.name,
            variantName: line.variantName,
            sku: line.sku,
            quantity: line.quantity,
            unitPrice: formatMoney(line.unitPrice),
            taxRate: pricing.taxRate,
            taxAmount: formatMoney(allocatedTax[index] ?? 0n),
            lineSubtotal: formatMoney(line.lineSubtotal),
            lineTotal: formatMoney(line.lineSubtotal),
            status: 'pending',
            stationId: station.id,
            prepState: 'queued',
            notes: line.notes,
            sortOrder: nextSort + index,
          })
          .returning({ id: orderItems.id });
        if (!inserted) throw new Error('The added line was not saved.');

        if (line.modifiers.length > 0) {
          await db.insert(orderItemModifiers).values(
            line.modifiers.map((modifier) => ({
              organizationId: order.organizationId,
              orderItemId: inserted.id,
              modifierId: modifier.id,
              modifierName: modifier.name,
              priceDelta: formatMoney(modifier.priceDelta),
            })),
          );
        }

        // Attach to the station's existing ticket, or open one — a live order keeps one ticket per
        // station rather than spawning a second queue entry for a side dish.
        const [existingTicket] = await db
          .select({ id: kitchenTickets.id, status: kitchenTickets.status })
          .from(kitchenTickets)
          .where(
            and(eq(kitchenTickets.orderId, order.id), eq(kitchenTickets.stationId, station.id)),
          )
          .limit(1);

        let ticketId = existingTicket?.id;
        if (!ticketId) {
          const [createdTicket] = await db
            .insert(kitchenTickets)
            .values({
              organizationId: order.organizationId,
              branchId: order.branchId,
              orderId: order.id,
              stationId: station.id,
              priority: order.priority,
              estimateMinutes: station.defaultPrepMinutes,
            })
            .returning({ id: kitchenTickets.id });
          ticketId = createdTicket?.id;
        }
        if (!ticketId) throw new Error('The ticket was not created.');

        await db.insert(kitchenTicketItems).values({
          organizationId: order.organizationId,
          ticketId,
          orderItemId: inserted.id,
        });

        // A ticket cancelled by an earlier removal comes back to life when work is added to it.
        if (existingTicket && existingTicket.status === 'cancelled') {
          await db
            .update(kitchenTickets)
            .set({ status: 'queued', readyAt: null })
            .where(eq(kitchenTickets.id, existingTicket.id));
        }

        added += 1;
      }

      await db.insert(orderEdits).values({
        organizationId: params.organizationId,
        branchId: order.branchId,
        orderId: order.id,
        kind: 'items_added',
        detail: {
          reason: params.reason,
          items: priced.lines.map((line) => ({
            name: line.name,
            quantity: line.quantity,
            unitPrice: formatMoney(line.unitPrice),
            lineTotal: formatMoney(line.lineSubtotal),
            modifiers: line.modifiers.map((modifier) => modifier.name),
          })),
        },
        reason: params.reason,
        actorUserId: params.actorId,
      });
    }

    const totals = await recomputeOrderTotals(db, order);
    return {
      orderId: order.id,
      added,
      removed,
      subtotal: totals.subtotal,
      serviceCharge: totals.serviceCharge,
      tax: totals.tax,
      total: totals.total,
    };
  });
}

/**
 * Recomputes an order's money from its lines.
 *
 * Tax is kept per line (it was allocated at checkout, and re-allocating would change what the guest
 * already saw for untouched lines), so the order's tax is the sum of its lines. Service charge is a
 * rate on the new subtotal.
 */
async function recomputeOrderTotals(
  db: Database,
  order: typeof orders.$inferSelect,
): Promise<{ subtotal: string; serviceCharge: string; tax: string; total: string }> {
  const lines = await db
    .select({ subtotal: orderItems.lineSubtotal, tax: orderItems.taxAmount })
    .from(orderItems)
    .where(eq(orderItems.orderId, order.id));

  const subtotal = lines.reduce((total, line) => total + parseMoney(line.subtotal), 0n);
  // Tax stays per line: it was allocated at checkout, and re-allocating would move money on lines the
  // guest never changed. The order's tax is the sum of its lines.
  const tax = lines.reduce((total, line) => total + parseMoney(line.tax), 0n);
  const serviceCharge = applyRate(subtotal, parseRate(order.serviceChargeRate));
  const total = subtotal + serviceCharge + tax;

  await db
    .update(orders)
    .set({
      subtotal: formatMoney(subtotal),
      serviceCharge: formatMoney(serviceCharge),
      taxTotal: formatMoney(tax),
      grandTotal: formatMoney(total),
      version: order.version + 1,
    })
    .where(eq(orders.id, order.id));

  return {
    subtotal: formatMoney(subtotal),
    serviceCharge: formatMoney(serviceCharge),
    tax: formatMoney(tax),
    total: formatMoney(total),
  };
}

/* ------------------------------------------------------------------------------------------------
 * Refunds
 * ---------------------------------------------------------------------------------------------- */

export interface RefundRow {
  id: string;
  orderId: string;
  amount: string;
  currency: string;
  reason: string;
  status: 'requested' | 'approved' | 'rejected';
  requestedByUserId: string | null;
  decidedByUserId: string | null;
  decidedAt: Date | null;
  decisionNote: string | null;
  createdAt: Date;
}

function toRefundRow(row: typeof orderRefunds.$inferSelect): RefundRow {
  return {
    id: row.id,
    orderId: row.orderId,
    amount: formatMoney(parseMoney(row.amount)),
    currency: row.currency,
    reason: row.reason,
    status: row.status as RefundRow['status'],
    requestedByUserId: row.requestedByUserId,
    decidedByUserId: row.decidedByUserId,
    decidedAt: row.decidedAt,
    decisionNote: row.decisionNote,
    createdAt: row.createdAt,
  };
}

/**
 * Records a refund request. The amount is capped at the order total and at what has not already been
 * requested, so two operators cannot ask for the whole bill twice.
 */
export async function requestRefund(
  handle: DatabaseHandle,
  params: {
    organizationId: string;
    orderId: string;
    actorId: string;
    amount?: string;
    reason: string;
  },
): Promise<RefundRow> {
  return withTenant(handle, params.organizationId, async (db) => {
    const [order] = await db.select().from(orders).where(eq(orders.id, params.orderId)).limit(1);
    if (!order) throw AppError.notFound('The requested order was not found.');

    const existing = await db
      .select({ amount: orderRefunds.amount, status: orderRefunds.status })
      .from(orderRefunds)
      .where(eq(orderRefunds.orderId, order.id));
    const alreadyRequested = existing
      .filter((refund) => refund.status !== 'rejected')
      .reduce((total, refund) => total + parseMoney(refund.amount), 0n);
    const orderTotal = parseMoney(order.grandTotal);
    const requested = params.amount ? parseMoney(params.amount) : orderTotal - alreadyRequested;

    if (requested <= 0n) {
      throw AppError.conflict('This order has already been refunded in full.');
    }
    if (alreadyRequested + requested > orderTotal) {
      throw AppError.validation('The request payload is invalid.', [
        {
          path: 'amount',
          message: `A refund cannot exceed the order total (${formatMoney(orderTotal)}) minus what has already been requested.`,
        },
      ]);
    }

    const [created] = await db
      .insert(orderRefunds)
      .values({
        organizationId: params.organizationId,
        branchId: order.branchId,
        orderId: order.id,
        amount: formatMoney(requested),
        currency: order.currency,
        reason: params.reason,
        requestedByUserId: params.actorId,
      })
      .returning();
    if (!created) throw new Error('The refund was not recorded.');

    await db.insert(outboxEvents).values({
      organizationId: params.organizationId,
      branchId: order.branchId,
      name: 'refund.requested',
      aggregateType: 'order',
      aggregateId: order.id,
      actorType: 'user',
      actorId: params.actorId,
      payload: { refundId: created.id, amount: formatMoney(requested), reason: params.reason },
    });

    return toRefundRow(created);
  });
}

export async function decideRefund(
  handle: DatabaseHandle,
  params: {
    organizationId: string;
    refundId: string;
    actorId: string;
    decision: 'approve' | 'reject';
    note?: string | null;
  },
): Promise<RefundRow> {
  return withTenant(handle, params.organizationId, async (db) => {
    const [refund] = await db
      .select()
      .from(orderRefunds)
      .where(eq(orderRefunds.id, params.refundId))
      .limit(1);
    if (!refund) throw AppError.notFound('The requested refund was not found.');
    if (refund.status !== 'requested') {
      throw AppError.conflict(`This refund was already ${refund.status}.`);
    }
    if (refund.requestedByUserId === params.actorId && params.decision === 'approve') {
      // Separation of duties: the person who asked is not the person who authorises.
      throw AppError.forbidden('A refund must be approved by someone other than the requester.');
    }

    const [updated] = await db
      .update(orderRefunds)
      .set({
        status: params.decision === 'approve' ? 'approved' : 'rejected',
        decidedByUserId: params.actorId,
        decidedAt: new Date(),
        decisionNote: params.note ?? null,
      })
      .where(and(eq(orderRefunds.id, refund.id), eq(orderRefunds.status, 'requested')))
      .returning();
    if (!updated) throw AppError.conflict('This refund was decided by someone else a moment ago.');

    await db.insert(outboxEvents).values({
      organizationId: params.organizationId,
      branchId: refund.branchId,
      name: `refund.${updated.status}`,
      aggregateType: 'order',
      aggregateId: refund.orderId,
      actorType: 'user',
      actorId: params.actorId,
      payload: { refundId: refund.id, amount: refund.amount, note: params.note ?? null },
    });

    return toRefundRow(updated);
  });
}

export async function loadRefunds(
  handle: DatabaseHandle,
  organizationId: string,
  orderId: string,
): Promise<RefundRow[]> {
  return withTenant(handle, organizationId, async (db) => {
    const rows = await db
      .select()
      .from(orderRefunds)
      .where(eq(orderRefunds.orderId, orderId))
      .orderBy(desc(orderRefunds.createdAt));
    return rows.map(toRefundRow);
  });
}

/* ------------------------------------------------------------------------------------------------
 * The board
 * ---------------------------------------------------------------------------------------------- */

export interface SummaryRow {
  currency: string;
  awaitingAcceptance: number;
  inProgress: number;
  readyToServe: number;
  servedToday: number;
  cancelledToday: number;
  lateTickets: number;
  averagePrepMinutes: string | null;
  salesToday: string;
}

export async function branchSummary(
  handle: DatabaseHandle,
  organizationId: string,
  branchId: string,
  currency: string,
  now = new Date(),
): Promise<SummaryRow> {
  return withTenant(handle, organizationId, async (db) => {
    const startOfDay = new Date(now);
    startOfDay.setHours(0, 0, 0, 0);

    const [counts] = await db
      .select({
        awaiting: sql<number>`count(*) filter (where ${orders.status} = 'placed')::int`,
        inProgress: sql<number>`count(*) filter (where ${orders.status} in ('confirmed','preparing'))::int`,
        ready: sql<number>`count(*) filter (where ${orders.status} = 'ready')::int`,
        served: sql<number>`count(*) filter (where ${orders.status} in ('served','completed') and ${orders.servedAt} >= ${startOfDay.toISOString()})::int`,
        cancelled: sql<number>`count(*) filter (where ${orders.status} = 'cancelled' and ${orders.cancelledAt} >= ${startOfDay.toISOString()})::int`,
        sales: sql<string>`coalesce(sum(${orders.grandTotal}) filter (where ${orders.status} <> 'cancelled' and ${orders.placedAt} >= ${startOfDay.toISOString()}), 0)::text`,
        prep: sql<
          string | null
        >`avg(extract(epoch from (${orders.readyAt} - ${orders.placedAt})) / 60) filter (where ${orders.readyAt} >= ${startOfDay.toISOString()})::text`,
      })
      .from(orders)
      .where(eq(orders.branchId, branchId));

    const [late] = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(kitchenTickets)
      .where(
        and(
          eq(kitchenTickets.branchId, branchId),
          inArray(kitchenTickets.status, ['queued', 'in_progress']),
          lt(
            sql`coalesce(${kitchenTickets.startedAt}, ${kitchenTickets.createdAt}) + (${kitchenTickets.estimateMinutes} || ' minutes')::interval`,
            sql`now()`,
          ),
        ),
      );

    return {
      currency,
      awaitingAcceptance: Number(counts?.awaiting ?? 0),
      inProgress: Number(counts?.inProgress ?? 0),
      readyToServe: Number(counts?.ready ?? 0),
      servedToday: Number(counts?.served ?? 0),
      cancelledToday: Number(counts?.cancelled ?? 0),
      lateTickets: Number(late?.count ?? 0),
      averagePrepMinutes: counts?.prep ? Number(counts.prep).toFixed(1) : null,
      salesToday: formatMoney(parseMoney(counts?.sales ?? '0')),
    };
  });
}

export interface AttentionRow {
  kind: 'awaiting_acceptance' | 'late_ticket' | 'ready_to_serve' | 'refund_requested';
  severity: 'info' | 'warning' | 'critical';
  message: string;
  orderId: string | null;
  ticketId: string | null;
  refundId: string | null;
  ageMinutes: number;
}

/**
 * What needs a human, right now, derived from state rather than stored as notifications.
 *
 * A notification table has to be written, read, marked read and eventually swept; the conditions it
 * describes already exist in the database and cannot drift from it. When delivery (email, push) is
 * built in the payments milestone, this is the query that feeds it.
 */
export async function attentionQueue(
  handle: DatabaseHandle,
  organizationId: string,
  branchId: string,
  now = new Date(),
): Promise<AttentionRow[]> {
  return withTenant(handle, organizationId, async (db) => {
    const rows: AttentionRow[] = [];

    const waiting = await db
      .select({
        id: orders.id,
        number: orders.orderNumber,
        placedAt: orders.placedAt,
      })
      .from(orders)
      .where(and(eq(orders.branchId, branchId), eq(orders.status, 'placed')))
      .orderBy(asc(orders.placedAt))
      .limit(20);
    for (const order of waiting) {
      const age = minutesBetween(order.placedAt, now);
      rows.push({
        kind: 'awaiting_acceptance',
        severity: age >= 3 ? 'critical' : age >= 1 ? 'warning' : 'info',
        message: `Order #${order.number} is waiting to be accepted`,
        orderId: order.id,
        ticketId: null,
        refundId: null,
        ageMinutes: age,
      });
    }

    const late = await db
      .select({
        id: kitchenTickets.id,
        orderId: kitchenTickets.orderId,
        number: orders.orderNumber,
        station: kitchenStations.name,
        since: sql<string>`coalesce(${kitchenTickets.startedAt}, ${kitchenTickets.createdAt})::text`,
        estimate: kitchenTickets.estimateMinutes,
      })
      .from(kitchenTickets)
      .innerJoin(orders, eq(orders.id, kitchenTickets.orderId))
      .innerJoin(kitchenStations, eq(kitchenStations.id, kitchenTickets.stationId))
      .where(
        and(
          eq(kitchenTickets.branchId, branchId),
          inArray(kitchenTickets.status, ['queued', 'in_progress']),
        ),
      );
    for (const ticket of late) {
      const age = minutesBetween(new Date(ticket.since), now);
      if (age <= ticket.estimate) continue;
      rows.push({
        kind: 'late_ticket',
        severity: age > ticket.estimate * 2 ? 'critical' : 'warning',
        message: `#${ticket.number} has been at ${ticket.station} for ${age} min (${ticket.estimate} promised)`,
        orderId: ticket.orderId,
        ticketId: ticket.id,
        refundId: null,
        ageMinutes: age,
      });
    }

    const ready = await db
      .select({ id: orders.id, number: orders.orderNumber, readyAt: orders.readyAt })
      .from(orders)
      .where(and(eq(orders.branchId, branchId), eq(orders.status, 'ready')));
    for (const order of ready) {
      rows.push({
        kind: 'ready_to_serve',
        severity: 'info',
        message: `Order #${order.number} is ready to be served`,
        orderId: order.id,
        ticketId: null,
        refundId: null,
        ageMinutes: order.readyAt ? minutesBetween(order.readyAt, now) : 0,
      });
    }

    const refunds = await db
      .select({
        id: orderRefunds.id,
        orderId: orderRefunds.orderId,
        amount: orderRefunds.amount,
        currency: orderRefunds.currency,
        createdAt: orderRefunds.createdAt,
        number: orders.orderNumber,
      })
      .from(orderRefunds)
      .innerJoin(orders, eq(orders.id, orderRefunds.orderId))
      .where(and(eq(orderRefunds.branchId, branchId), eq(orderRefunds.status, 'requested')));
    for (const refund of refunds) {
      rows.push({
        kind: 'refund_requested',
        severity: 'warning',
        message: `Refund of ${formatMoney(parseMoney(refund.amount))} requested on #${refund.number}`,
        orderId: refund.orderId,
        ticketId: null,
        refundId: refund.id,
        ageMinutes: minutesBetween(refund.createdAt, now),
      });
    }

    const rank = { critical: 0, warning: 1, info: 2 };
    return rows.sort(
      (left, right) =>
        rank[left.severity] - rank[right.severity] || right.ageMinutes - left.ageMinutes,
    );
  });
}

/** Orders on the board: everything that is not finished, newest first. */
export async function liveOrderIds(
  handle: DatabaseHandle,
  organizationId: string,
  branchId: string,
): Promise<string[]> {
  return withTenant(handle, organizationId, async (db) => {
    const rows = await db
      .select({ id: orders.id })
      .from(orders)
      .where(
        and(
          eq(orders.branchId, branchId),
          inArray(orders.status, ['placed', 'confirmed', 'preparing', 'ready']),
        ),
      )
      .orderBy(asc(orders.placedAt));
    return rows.map((row) => row.id);
  });
}

export async function historyOrderIds(
  handle: DatabaseHandle,
  organizationId: string,
  params: { branchId: string; from?: string; to?: string; status?: string; limit?: number },
): Promise<string[]> {
  return withTenant(handle, organizationId, async (db) => {
    const rows = await db
      .select({ id: orders.id })
      .from(orders)
      .where(
        and(
          eq(orders.branchId, params.branchId),
          params.from ? gte(orders.placedAt, new Date(params.from)) : undefined,
          params.to ? lt(orders.placedAt, new Date(params.to)) : undefined,
          params.status
            ? inArray(
                orders.status,
                params.status.split(',').map((value) => value.trim()),
              )
            : undefined,
        ),
      )
      .orderBy(desc(orders.placedAt))
      .limit(params.limit ?? 50);
    return rows.map((row) => row.id);
  });
}

/** Ticket views for a set of orders, keyed by order id — used to enrich the board and detail views. */
export async function ticketsForOrders(
  handle: DatabaseHandle,
  organizationId: string,
  orderIds: string[],
): Promise<
  Map<
    string,
    {
      id: string;
      stationId: string;
      stationName: string;
      status: string;
      estimateMinutes: number;
      createdAt: Date;
      startedAt: Date | null;
      readyAt: Date | null;
      recallCount: number;
    }[]
  >
> {
  const result = new Map<
    string,
    Awaited<ReturnType<typeof ticketsForOrders>> extends Map<string, infer V> ? V : never
  >();
  if (orderIds.length === 0) return result;

  const rows = await withTenant(handle, organizationId, (db) =>
    db
      .select({
        id: kitchenTickets.id,
        orderId: kitchenTickets.orderId,
        stationId: kitchenTickets.stationId,
        stationName: kitchenStations.name,
        status: kitchenTickets.status,
        estimateMinutes: kitchenTickets.estimateMinutes,
        createdAt: kitchenTickets.createdAt,
        startedAt: kitchenTickets.startedAt,
        readyAt: kitchenTickets.readyAt,
        recallCount: kitchenTickets.recallCount,
      })
      .from(kitchenTickets)
      .innerJoin(kitchenStations, eq(kitchenStations.id, kitchenTickets.stationId))
      .where(inArray(kitchenTickets.orderId, orderIds))
      .orderBy(asc(kitchenTickets.createdAt)),
  );

  for (const row of rows) {
    const list = result.get(row.orderId) ?? [];
    list.push({
      id: row.id,
      stationId: row.stationId,
      stationName: row.stationName,
      status: row.status,
      estimateMinutes: row.estimateMinutes,
      createdAt: row.createdAt,
      startedAt: row.startedAt,
      readyAt: row.readyAt,
      recallCount: row.recallCount,
    });
    result.set(row.orderId, list);
  }
  return result;
}

/* ------------------------------------------------------------------------------------------------
 * Table service
 * ---------------------------------------------------------------------------------------------- */

export interface LiveTableRow {
  tableId: string;
  name: string;
  code: string;
  area: string | null;
  seats: number;
  status: string;
  sessionId: string | null;
  openedAt: Date | null;
  seatedMinutes: number | null;
  orders: number;
  activeOrders: number;
  runningTotal: string;
  hasReadyOrder: boolean;
}

export async function liveTables(
  handle: DatabaseHandle,
  organizationId: string,
  branchId: string,
  currency: string,
  now = new Date(),
): Promise<LiveTableRow[]> {
  return withTenant(handle, organizationId, async (db) => {
    const tables = await db
      .select({
        id: diningTables.id,
        name: diningTables.name,
        code: diningTables.code,
        seats: diningTables.seats,
        status: diningTables.status,
        area: seatingAreas.name,
      })
      .from(diningTables)
      .leftJoin(seatingAreas, eq(seatingAreas.id, diningTables.seatingAreaId))
      .where(and(eq(diningTables.branchId, branchId), isNull(diningTables.deletedAt)))
      .orderBy(asc(diningTables.sortOrder), asc(diningTables.name));

    const sessions = await db
      .select({
        id: diningSessions.id,
        tableId: diningSessions.tableId,
        openedAt: diningSessions.openedAt,
      })
      .from(diningSessions)
      .where(
        and(
          eq(diningSessions.branchId, branchId),
          inArray(diningSessions.status, ['open', 'billed']),
        ),
      );

    const orderRows = await db
      .select({
        tableId: orders.tableId,
        status: orders.status,
        total: orders.grandTotal,
      })
      .from(orders)
      .where(
        and(
          eq(orders.branchId, branchId),
          inArray(orders.status, ['placed', 'confirmed', 'preparing', 'ready', 'served']),
        ),
      );

    return tables.map((table) => {
      const session = sessions.find((entry) => entry.tableId === table.id);
      const tableOrders = orderRows.filter((order) => order.tableId === table.id);
      const running = tableOrders.reduce((total, order) => total + parseMoney(order.total), 0n);
      return {
        tableId: table.id,
        name: table.name,
        code: table.code,
        area: table.area,
        seats: table.seats,
        status: session ? 'occupied' : table.status,
        sessionId: session?.id ?? null,
        openedAt: session?.openedAt ?? null,
        seatedMinutes: session ? minutesBetween(session.openedAt, now) : null,
        orders: tableOrders.length,
        activeOrders: tableOrders.filter((order) =>
          ['placed', 'confirmed', 'preparing', 'ready'].includes(order.status),
        ).length,
        runningTotal: formatMoney(running),
        hasReadyOrder: tableOrders.some((order) => order.status === 'ready'),
      };
    });
  });
}

export async function closeSession(
  handle: DatabaseHandle,
  params: {
    organizationId: string;
    sessionId: string;
    actorId: string;
    reason?: string | null;
  },
): Promise<{ sessionId: string; tableId: string; closedOrders: number }> {
  return withTenant(handle, params.organizationId, async (db) => {
    const [session] = await db
      .select()
      .from(diningSessions)
      .where(eq(diningSessions.id, params.sessionId))
      .limit(1);
    if (!session) throw AppError.notFound('The requested table session was not found.');
    if (session.status === 'closed') {
      return { sessionId: session.id, tableId: session.tableId, closedOrders: 0 };
    }

    const live = await db
      .select({ id: orders.id, status: orders.status })
      .from(orders)
      .where(
        and(
          eq(orders.diningSessionId, session.id),
          inArray(orders.status, ['placed', 'confirmed', 'preparing', 'ready']),
        ),
      );
    if (live.length > 0) {
      throw AppError.conflict(
        `${live.length} order${live.length === 1 ? '' : 's'} at this table are still in progress. Serve or cancel them first.`,
      );
    }

    const served = await db
      .select({ id: orders.id })
      .from(orders)
      .where(and(eq(orders.diningSessionId, session.id), eq(orders.status, 'served')));

    for (const order of served) {
      await advanceOrder(db, {
        orderId: order.id,
        organizationId: params.organizationId,
        branchId: session.branchId,
        from: 'served',
        to: 'completed',
        reason: params.reason ?? 'Auto: table session closed',
      });
    }

    await db
      .update(diningSessions)
      .set({ status: 'closed', closedAt: new Date() })
      .where(eq(diningSessions.id, session.id));

    await db
      .update(diningTables)
      .set({ status: 'available' })
      .where(eq(diningTables.id, session.tableId));

    await db.insert(outboxEvents).values({
      organizationId: params.organizationId,
      branchId: session.branchId,
      name: 'session.closed',
      aggregateType: 'dining_session',
      aggregateId: session.id,
      actorType: 'user',
      actorId: params.actorId,
      payload: { sessionId: session.id, reason: params.reason ?? null },
    });

    return { sessionId: session.id, tableId: session.tableId, closedOrders: served.length };
  });
}

/* ------------------------------------------------------------------------------------------------
 * Reads for the detail screen
 * ---------------------------------------------------------------------------------------------- */

export async function loadEdits(
  handle: DatabaseHandle,
  organizationId: string,
  orderId: string,
): Promise<
  {
    id: string;
    kind: string;
    reason: string | null;
    detail: unknown;
    actorUserId: string | null;
    createdAt: Date;
  }[]
> {
  return withTenant(handle, organizationId, (db) =>
    db
      .select({
        id: orderEdits.id,
        kind: orderEdits.kind,
        reason: orderEdits.reason,
        detail: orderEdits.detail,
        actorUserId: orderEdits.actorUserId,
        createdAt: orderEdits.createdAt,
      })
      .from(orderEdits)
      .where(eq(orderEdits.orderId, orderId))
      .orderBy(desc(orderEdits.createdAt)),
  );
}

/** Preparation stages for the "preparation status" screen: estimates against what actually happened. */
export async function preparationStages(
  handle: DatabaseHandle,
  organizationId: string,
  branchId: string,
  now = new Date(),
): Promise<
  {
    ticketId: string;
    orderNumber: number;
    tableName: string;
    stationName: string;
    status: string;
    estimateMinutes: number;
    elapsedMinutes: number;
    varianceMinutes: number;
    startedAt: Date | null;
    readyAt: Date | null;
  }[]
> {
  const { tickets } = await listTickets(
    handle,
    organizationId,
    { branchId, includeReady: true },
    now,
  );

  return tickets.map((ticket) => {
    const endedAt = ticket.readyAt ?? now;
    const startedAt = ticket.startedAt ?? ticket.createdAt;
    const elapsed = minutesBetween(startedAt, endedAt);
    return {
      ticketId: ticket.id,
      orderNumber: ticket.orderNumber,
      tableName: ticket.tableName,
      stationName: ticket.stationName,
      status: ticket.status,
      estimateMinutes: ticket.estimateMinutes,
      elapsedMinutes: elapsed,
      varianceMinutes: elapsed - ticket.estimateMinutes,
      startedAt: ticket.startedAt,
      readyAt: ticket.readyAt,
    };
  });
}

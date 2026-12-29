/**
 * Ordering service: the one place that turns a guest's choices into an order.
 *
 * Three properties are non-negotiable here, and every function is shaped by one of them:
 *
 *  1. **The server owns the price.** Lines name a product, a variant and modifiers; the price is
 *     resolved from the *published* menu the guest is looking at, with the branch's overrides applied.
 *     A client cannot send a total, because the request has no such field.
 *  2. **A retry is not a second order.** `orders.idempotency_key` is unique per organization, so a
 *     double-tapped button replays the original order.
 *  3. **History is written, not rewritten.** Every status move appends to `order_status_history` and
 *     to `outbox_events` in the same transaction as the order row.
 */
import {
  branchProductOverrides,
  branchSettings,
  diningSessions,
  orderItemModifiers,
  orderItems,
  orderStatusHistory,
  orders,
  organizations,
  outboxEvents,
  products,
  queryRows,
  withTenant,
  type Database,
  type DatabaseHandle,
} from '@restaurant-os/database';
import type { OrderStatus } from '@restaurant-os/contracts';
import { orderStatusTransitions } from '@restaurant-os/contracts';
import { and, asc, eq, inArray, isNull, sql } from 'drizzle-orm';

import { AppError } from '../../platform/errors/app-error';
import { createOpaqueToken, hashToken } from '../../platform/auth/tokens';
import { formatMoney, parseRate } from '../../platform/money';
import type { MenuSnapshot } from '../menus/menus.service';
import { resolveTaxRate } from '../menus/menus.service';
import {
  allocateProportionally,
  lineTotal,
  priceResolvedLines,
  toMoney,
  type BasketLineInput,
  type PricingContext,
  type ResolvedLine,
} from '../menus/pricing';

/** A table that empties without anyone closing the session stops accepting orders after this. */
export const SESSION_IDLE_MINUTES = 180;

export interface GuestContext {
  organizationId: string;
  restaurantId: string;
  restaurantName: string;
  restaurantSlug: string;
  branchId: string;
  branchName: string;
  branchCity: string | null;
  branchTimezone: string;
  tableId: string;
  tableName: string;
  tableCode: string;
  tableSeats: number;
  seatingArea: string | null;
  qrOrderingEnabled: boolean;
  sessionId: string;
  sessionStatus: string;
  sessionOpenedAt: string;
}

interface ContextRow {
  qr_code_id: string;
  organization_id: string;
  restaurant_id: string;
  restaurant_name: string;
  restaurant_slug: string;
  branch_id: string;
  branch_name: string;
  branch_city: string | null;
  branch_timezone: string;
  table_id: string;
  table_name: string;
  table_code: string;
  table_seats: number;
  seating_area: string | null;
  qr_ordering_enabled: boolean;
  session_id: string;
  session_status: string;
  session_opened_at: string;
}

/**
 * Opens (or resumes) the dining session behind a scanned table token.
 *
 * The token is resolved by a `security definer` function, because the guest has no session and no
 * tenant is bound yet. Everything after that point runs with the tenant bound, so RLS applies to the
 * guest exactly as it does to staff — a token that names one restaurant can never read another's rows.
 */
export async function openGuestSession(
  handle: DatabaseHandle,
  token: string,
): Promise<GuestContext> {
  const rows = await queryRows<ContextRow>(
    handle.db,
    sql`select * from app.ensure_guest_session(${hashToken(token)}, ${SESSION_IDLE_MINUTES})`,
  );
  const row = rows[0];
  if (!row) {
    // Unknown, rotated, archived and "QR ordering switched off" all look the same to a guest.
    throw AppError.notFound('This table code is no longer active. Ask a member of staff for help.');
  }
  if (!row.qr_ordering_enabled) {
    throw AppError.conflict(
      'Ordering from the table is switched off right now. Please order with a member of staff.',
    );
  }

  return {
    organizationId: row.organization_id,
    restaurantId: row.restaurant_id,
    restaurantName: row.restaurant_name,
    restaurantSlug: row.restaurant_slug,
    branchId: row.branch_id,
    branchName: row.branch_name,
    branchCity: row.branch_city,
    branchTimezone: row.branch_timezone,
    tableId: row.table_id,
    tableName: row.table_name,
    tableCode: row.table_code,
    tableSeats: Number(row.table_seats),
    seatingArea: row.seating_area,
    qrOrderingEnabled: row.qr_ordering_enabled,
    sessionId: row.session_id,
    sessionStatus: row.session_status,
    sessionOpenedAt: new Date(row.session_opened_at).toISOString(),
  };
}

export interface PublishedMenuRow {
  menu_id: string;
  menu_name: string;
  version_id: string;
  version: number;
  published_at: string;
  snapshot: MenuSnapshot;
}

/** The menu a guest is looking at: the newest published version for the branch. */
export async function loadServedMenu(
  db: Database,
  branchId: string,
): Promise<PublishedMenuRow | null> {
  const rows = await queryRows<PublishedMenuRow>(
    db,
    sql`select * from app.published_menu_for_branch(${branchId}::uuid)`,
  );
  return rows[0] ?? null;
}

export interface ResolvedBasket {
  lines: ResolvedLine[];
  context: PricingContext;
}

/**
 * Resolves the guest's choices against the published menu.
 *
 * Prices come from the **published snapshot**, not from the live catalogue: the guest is looking at
 * that document, so that is the price they agreed to. Availability, however, is checked live — a dish
 * marked sold out at this branch must be refused even if the published menu still lists it.
 *
 * Modifier groups are enforced here too (required groups, min/max selection), because "I chose two
 * sauces from a group that allows one" is a client bug that must not become a kitchen ticket.
 */
export async function resolveBasket(
  db: Database,
  menu: PublishedMenuRow,
  branchId: string,
  lines: BasketLineInput[],
  currency: string,
): Promise<ResolvedBasket> {
  const snapshot = menu.snapshot;
  const itemsByProduct = new Map(
    snapshot.categories.flatMap((category) =>
      category.items.map((item) => [item.productId, item] as const),
    ),
  );

  const productIds = [...new Set(lines.map((line) => line.productId))];
  const liveProducts = await db
    .select({ id: products.id, isActive: products.isActive })
    .from(products)
    .where(and(inArray(products.id, productIds), isNull(products.deletedAt)));
  const activeById = new Map(liveProducts.map((row) => [row.id, row.isActive]));

  const overrides = await db
    .select()
    .from(branchProductOverrides)
    .where(eq(branchProductOverrides.branchId, branchId));
  const overrideByProduct = new Map(overrides.map((row) => [row.productId, row]));

  const resolved: ResolvedLine[] = [];

  for (const [index, line] of lines.entries()) {
    const item = itemsByProduct.get(line.productId);
    if (!item) {
      throw AppError.conflict(
        `One of the items is no longer on the menu. Please refresh the menu and try again.`,
      );
    }
    if (activeById.get(item.productId) === false) {
      throw AppError.conflict(`"${item.name}" is no longer available.`);
    }

    const override = overrideByProduct.get(item.productId);
    if (override && !override.isAvailable) {
      throw AppError.conflict(`"${item.name}" has just sold out.`);
    }

    let unitPrice = toMoney(override?.price ?? item.price);
    let variantId: string | null = null;
    let variantName: string | null = null;

    if (line.variantId) {
      const variant = item.variants.find((entry) => entry.id === line.variantId);
      if (!variant) {
        throw AppError.validation('The request payload is invalid.', [
          {
            path: `lines[${index}].variantId`,
            message: `That option is not offered for "${item.name}".`,
          },
        ]);
      }
      unitPrice = toMoney(variant.price);
      variantId = variant.id;
      variantName = variant.name;
    }

    const chosenModifiers: { id: string; name: string; priceDelta: bigint }[] = [];
    const chosenIds = new Set(line.modifierIds ?? []);

    for (const group of item.modifierGroups) {
      const chosen = group.modifiers.filter((modifier) => chosenIds.has(modifier.id));
      const satisfied = chosen.length >= group.minSelect && chosen.length <= group.maxSelect;
      if (!satisfied && (group.isRequired || chosen.length > 0)) {
        const rule =
          group.minSelect === group.maxSelect
            ? `choose ${group.minSelect}`
            : `choose ${group.minSelect}–${group.maxSelect}`;
        throw AppError.validation('The request payload is invalid.', [
          {
            path: `lines[${index}].modifierIds`,
            message: `"${group.name}" requires you to ${rule}.`,
          },
        ]);
      }
      for (const modifier of chosen) {
        chosenModifiers.push({
          id: modifier.id,
          name: modifier.name,
          priceDelta: toMoney(modifier.priceDelta),
        });
      }
    }

    // A modifier id that belongs to no group of this product is a stale client, not a discount.
    const knownIds = new Set(
      item.modifierGroups.flatMap((group) => group.modifiers.map((modifier) => modifier.id)),
    );
    for (const id of chosenIds) {
      if (!knownIds.has(id)) {
        throw AppError.validation('The request payload is invalid.', [
          {
            path: `lines[${index}].modifierIds`,
            message: 'That option is not offered for this item.',
          },
        ]);
      }
    }

    for (const modifier of chosenModifiers) unitPrice += modifier.priceDelta;

    resolved.push({
      productId: item.productId,
      variantId,
      name: item.name,
      variantName,
      sku: item.sku ?? null,
      quantity: line.quantity,
      unitPrice,
      lineSubtotal: lineTotal(unitPrice, line.quantity),
      notes: line.notes ?? null,
      modifiers: chosenModifiers,
    });
  }

  return {
    lines: resolved,
    context: {
      currency,
      serviceChargeRate: '0.000000',
      serviceChargeTaxable: true,
      taxRate: '0.000000',
      taxRateName: null,
    },
  };
}

/** Branch settings and the applicable tax rate, as they stand right now. */
export async function loadPricingContext(
  db: Database,
  organizationId: string,
  restaurantId: string,
  branchId: string,
  currency: string,
): Promise<PricingContext> {
  const [settings] = await db
    .select()
    .from(branchSettings)
    .where(eq(branchSettings.branchId, branchId))
    .limit(1);
  const taxRate = await resolveTaxRate(db, organizationId, restaurantId);

  return {
    currency,
    serviceChargeRate: settings?.serviceChargeRate ?? '0.000000',
    serviceChargeTaxable: settings?.serviceChargeTaxable ?? true,
    taxRate: taxRate?.rate ?? '0.000000',
    taxRateName: taxRate?.name ?? null,
  };
}

export async function organizationCurrency(db: Database, organizationId: string): Promise<string> {
  const [row] = await db
    .select({ baseCurrency: organizations.baseCurrency })
    .from(organizations)
    .where(eq(organizations.id, organizationId))
    .limit(1);
  return row?.baseCurrency ?? 'USD';
}

export interface CreateGuestOrderInput {
  lines: BasketLineInput[];
  orderType: 'dine_in' | 'takeaway';
  guestNotes: string | null;
  idempotencyKey: string;
}

export interface CreatedOrder {
  orderId: string;
  trackingToken: string;
  replayed: boolean;
}

/**
 * Writes the order, its items, its modifiers, its first history row and the outbox event, in one
 * transaction.
 *
 * The order number is allocated under a lock on the branch row: two guests ordering at once must not
 * receive the same number, and a sequence would leak order volume across branches.
 */
export async function createGuestOrder(
  handle: DatabaseHandle,
  context: GuestContext,
  input: CreateGuestOrderInput,
): Promise<CreatedOrder> {
  const menu = await withTenant(handle, context.organizationId, (db) =>
    loadServedMenu(db, context.branchId),
  );
  if (!menu) {
    throw AppError.conflict('This restaurant has not published a menu yet.');
  }

  const { lines, pricing } = await withTenant(handle, context.organizationId, async (db) => {
    const currency = await organizationCurrency(db, context.organizationId);
    const resolved = await resolveBasket(db, menu, context.branchId, input.lines, currency);
    const pricingContext = await loadPricingContext(
      db,
      context.organizationId,
      context.restaurantId,
      context.branchId,
      currency,
    );
    return { lines: resolved.lines, pricing: pricingContext };
  });

  const priced = priceResolvedLines(lines, pricing);
  const token = createOpaqueToken();

  return withTenant(handle, context.organizationId, async (db) => {
    // A retry must be indistinguishable from the original: same order, same tracking token is not
    // recoverable (only its digest is stored), so the caller gets the order and keeps the token it
    // already had. The route tells the client it was a replay.
    const [existing] = await db
      .select({ id: orders.id })
      .from(orders)
      .where(
        and(
          eq(orders.organizationId, context.organizationId),
          eq(orders.idempotencyKey, input.idempotencyKey),
        ),
      )
      .limit(1);
    if (existing) {
      return { orderId: existing.id, trackingToken: '', replayed: true };
    }

    await db.execute(
      sql`select id from app.branches where id = ${context.branchId}::uuid for update`,
    );

    const [numberRow] = await queryRows<{ next: string }>(
      db,
      sql`select coalesce(max(order_number), 0) + 1 as next from app.orders where branch_id = ${context.branchId}::uuid`,
    );
    const orderNumber = Number(numberRow?.next ?? 1);

    const [created] = await db
      .insert(orders)
      .values({
        organizationId: context.organizationId,
        branchId: context.branchId,
        orderNumber,
        diningSessionId: context.sessionId,
        tableId: context.tableId,
        orderType: input.orderType,
        channel: 'qr',
        status: 'placed',
        currency: pricing.currency,
        subtotal: formatMoney(priced.subtotal),
        taxTotal: formatMoney(priced.tax),
        serviceCharge: formatMoney(priced.serviceCharge),
        grandTotal: formatMoney(priced.total),
        taxRate: pricing.taxRate,
        serviceChargeRate: pricing.serviceChargeRate,
        guestNotes: input.guestNotes,
        idempotencyKey: input.idempotencyKey,
        trackingTokenHash: token.hash,
      })
      .returning();

    if (!created) throw new Error('The order was not created.');

    // Tax is charged once on the order; the per-line figure is that amount allocated so the parts sum
    // to the whole, which is what reporting and the printed receipt both expect.
    const allocatedTax = allocateProportionally(
      priced.lines.map((line) => line.lineSubtotal),
      priced.tax,
      priced.lines.map((line) => line.lineSubtotal),
    );

    for (const [index, line] of priced.lines.entries()) {
      const [itemRow] = await db
        .insert(orderItems)
        .values({
          organizationId: context.organizationId,
          branchId: context.branchId,
          orderId: created.id,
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
          notes: line.notes,
          sortOrder: index,
        })
        .returning({ id: orderItems.id });

      if (itemRow && line.modifiers.length > 0) {
        await db.insert(orderItemModifiers).values(
          line.modifiers.map((modifier) => ({
            organizationId: context.organizationId,
            orderItemId: itemRow.id,
            modifierId: modifier.id,
            modifierName: modifier.name,
            priceDelta: formatMoney(modifier.priceDelta),
          })),
        );
      }
    }

    await db.insert(orderStatusHistory).values({
      organizationId: context.organizationId,
      branchId: context.branchId,
      orderId: created.id,
      fromStatus: null,
      toStatus: 'placed',
      actorType: 'guest',
    });

    await db.insert(outboxEvents).values({
      organizationId: context.organizationId,
      branchId: context.branchId,
      name: 'order.placed',
      aggregateType: 'order',
      aggregateId: created.id,
      actorType: 'system',
      payload: {
        orderId: created.id,
        orderNumber,
        branchId: context.branchId,
        tableId: context.tableId,
        sessionId: context.sessionId,
        total: formatMoney(priced.total),
        currency: pricing.currency,
        itemCount: priced.lines.length,
      },
    });

    // Ordering food is activity: an otherwise idle table must not be expired mid-meal.
    await db
      .update(diningSessions)
      .set({ lastActivityAt: new Date() })
      .where(eq(diningSessions.id, context.sessionId));

    return { orderId: created.id, trackingToken: token.token, replayed: false };
  });
}

export interface OrderTotals {
  subtotal: string;
  serviceCharge: string;
  tax: string;
  total: string;
  currency: string;
}

/** Moves an order, refusing a move the state machine does not allow. */
export function assertTransition(from: OrderStatus, to: OrderStatus): void {
  const allowed = orderStatusTransitions[from];
  if (!allowed.includes(to)) {
    throw AppError.conflict(
      `An order cannot go from "${from}" to "${to}".${allowed.length ? ` Allowed: ${allowed.join(', ')}.` : ''}`,
    );
  }
}

export interface TransitionResult {
  orderId: string;
  from: OrderStatus;
  to: OrderStatus;
}

/**
 * Applies a staff transition: validate, stamp the matching timestamp, append history, emit the event.
 *
 * The four writes happen together so an order can never be "preparing" without the history row that
 * says who moved it.
 */
export async function transitionOrder(
  handle: DatabaseHandle,
  params: {
    organizationId: string;
    orderId: string;
    to: OrderStatus;
    actorId: string;
    reason: string | null;
  },
): Promise<TransitionResult> {
  return withTenant(handle, params.organizationId, async (db) => {
    const [order] = await db.select().from(orders).where(eq(orders.id, params.orderId)).limit(1);
    if (!order) throw AppError.notFound('The requested order was not found.');

    const from = order.status as OrderStatus;
    assertTransition(from, params.to);

    if (params.to === 'cancelled' && !params.reason) {
      throw AppError.validation('The request payload is invalid.', [
        { path: 'reason', message: 'A cancellation needs a reason.' },
      ]);
    }

    const stamp = new Date();
    await db
      .update(orders)
      .set({
        status: params.to,
        version: order.version + 1,
        ...(params.to === 'confirmed' ? { confirmedAt: stamp } : {}),
        ...(params.to === 'preparing' ? { preparingAt: stamp } : {}),
        ...(params.to === 'ready' ? { readyAt: stamp } : {}),
        ...(params.to === 'served' ? { servedAt: stamp } : {}),
        ...(params.to === 'completed' ? { completedAt: stamp } : {}),
        ...(params.to === 'cancelled'
          ? { cancelledAt: stamp, cancellationReason: params.reason }
          : {}),
      })
      .where(eq(orders.id, params.orderId));

    await db.insert(orderStatusHistory).values({
      organizationId: order.organizationId,
      branchId: order.branchId,
      orderId: params.orderId,
      fromStatus: from,
      toStatus: params.to,
      changedByUserId: params.actorId,
      actorType: 'staff',
      reason: params.reason,
    });

    await db.insert(outboxEvents).values({
      organizationId: order.organizationId,
      branchId: order.branchId,
      name: `order.${params.to}`,
      aggregateType: 'order',
      aggregateId: params.orderId,
      actorType: 'user',
      actorId: params.actorId,
      payload: { orderId: params.orderId, from, to: params.to, reason: params.reason },
    });

    return { orderId: params.orderId, from, to: params.to };
  });
}

/** Looks an order up by the token the guest holds. Returns null for unknown or rotated tokens. */
export async function findOrderIdByTrackingToken(
  handle: DatabaseHandle,
  token: string,
): Promise<{ orderId: string; organizationId: string } | null> {
  const rows = await queryRows<{ order_id: string; organization_id: string }>(
    handle.db,
    sql`select * from app.guest_order_lookup(${hashToken(token)})`,
  );
  const row = rows[0];
  return row ? { orderId: row.order_id, organizationId: row.organization_id } : null;
}

export interface LoadedOrder {
  order: typeof orders.$inferSelect;
  items: (typeof orderItems.$inferSelect & {
    modifiers: (typeof orderItemModifiers.$inferSelect)[];
  })[];
  history: (typeof orderStatusHistory.$inferSelect)[];
}

/** Reads one order with its items and its trail, under the tenant it belongs to. */
export async function loadOrder(
  handle: DatabaseHandle,
  organizationId: string,
  orderId: string,
): Promise<LoadedOrder> {
  return withTenant(handle, organizationId, async (db) => {
    const [order] = await db.select().from(orders).where(eq(orders.id, orderId)).limit(1);
    if (!order) throw AppError.notFound('The requested order was not found.');

    const items = await db
      .select()
      .from(orderItems)
      .where(eq(orderItems.orderId, orderId))
      .orderBy(asc(orderItems.sortOrder));

    const modifierRows = items.length
      ? await db
          .select()
          .from(orderItemModifiers)
          .where(
            inArray(
              orderItemModifiers.orderItemId,
              items.map((item) => item.id),
            ),
          )
      : [];

    const history = await db
      .select()
      .from(orderStatusHistory)
      .where(eq(orderStatusHistory.orderId, orderId))
      .orderBy(asc(orderStatusHistory.createdAt));

    return {
      order,
      items: items.map((item) => ({
        ...item,
        modifiers: modifierRows.filter((modifier) => modifier.orderItemId === item.id),
      })),
      history,
    };
  });
}

/** Orders placed at a table's current session — what the "your orders" screen shows. */
export async function loadSessionOrders(
  handle: DatabaseHandle,
  organizationId: string,
  sessionId: string,
): Promise<LoadedOrder['order'][]> {
  return withTenant(handle, organizationId, (db) =>
    db
      .select()
      .from(orders)
      .where(eq(orders.diningSessionId, sessionId))
      .orderBy(asc(orders.placedAt)),
  );
}

/** Turns a rate string into the shape the contract expects, with six decimals. */
export function normaliseRate(value: string): string {
  const scaled = parseRate(value);
  const whole = scaled / 1_000_000n;
  const fraction = (scaled % 1_000_000n).toString().padStart(6, '0');
  return `${whole}.${fraction}`;
}

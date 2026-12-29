/**
 * One place that turns an order row into the shape the staff screens render.
 *
 * The board, the detail screen, the history table and the ticket actions all show the same order; if
 * each of them assembled the payload itself they would drift ("the board says 14:02, the detail says
 * 14:04"). Everything here returns a `StaffOrder` built by the same serialiser the orders module uses.
 */
import { branches, diningTables, withTenant, type DatabaseHandle } from '@restaurant-os/database';
import { and, eq, isNull } from 'drizzle-orm';
import type { StaffOrder } from '@restaurant-os/contracts';

import { AppError } from '../../platform/errors/app-error';
import { loadOrder } from '../orders/orders.service';
import { serialiseStaffOrder, type OrderPlace } from '../orders/orders.serializer';
import { ticketsForOrders } from './operations.service';

export async function placeFor(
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
      branchName: branch?.name ?? 'Branch',
      branchCity: branch?.city ?? null,
      tableName: table?.name ?? 'Takeaway',
      tableCode: table?.code ?? '',
    };
  });
}

/** Loads and serialises one order for staff, tickets included. */
export async function staffOrderView(
  handle: DatabaseHandle,
  organizationId: string,
  orderId: string,
  now = new Date(),
): Promise<StaffOrder> {
  const loaded = await loadOrder(handle, organizationId, orderId);
  if (!loaded) throw AppError.notFound('The requested order was not found.');
  const place = await placeFor(handle, organizationId, loaded.order.branchId, loaded.order.tableId);
  const tickets = await ticketsForOrders(handle, organizationId, [orderId]);
  return serialiseStaffOrder(loaded, {
    place,
    canReview: false,
    tickets: tickets.get(orderId) ?? [],
    now,
  });
}

/** Serialises many orders, in the order given. */
export async function staffOrderViews(
  handle: DatabaseHandle,
  organizationId: string,
  orderIds: string[],
  now = new Date(),
): Promise<StaffOrder[]> {
  if (orderIds.length === 0) return [];
  const tickets = await ticketsForOrders(handle, organizationId, orderIds);
  const views: StaffOrder[] = [];
  for (const orderId of orderIds) {
    const loaded = await loadOrder(handle, organizationId, orderId);
    if (!loaded) continue;
    const place = await placeFor(
      handle,
      organizationId,
      loaded.order.branchId,
      loaded.order.tableId,
    );
    views.push(
      serialiseStaffOrder(loaded, {
        place,
        canReview: false,
        tickets: tickets.get(orderId) ?? [],
        now,
      }),
    );
  }
  return views;
}

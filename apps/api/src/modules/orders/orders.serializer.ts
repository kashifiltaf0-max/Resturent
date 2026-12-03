/**
 * Projects an order into the shape a guest is allowed to see.
 *
 * What is deliberately absent: organization and branch ids, the dining session id, staff user ids,
 * cost, margin, tax rate internals and any other diner's data. A guest gets their table, their
 * items, their money and their status — nothing that would let them learn about the business.
 */
import type { GuestOrder, OrderStatus, StaffOrder } from '@restaurant-os/contracts';
import { formatMoney, parseMoney } from '../../platform/money';
import type { LoadedOrder } from './orders.service';

export interface OrderPlace {
  branchName: string;
  branchCity: string | null;
  tableName: string;
  tableCode: string;
}

interface SerializeOptions {
  place: OrderPlace;
  /** Present only in the response that created the order: the token is shown once. */
  trackingToken?: string;
  canReview: boolean;
}

export function serialiseGuestOrder(loaded: LoadedOrder, options: SerializeOptions): GuestOrder {
  const { order, items, history } = loaded;

  return {
    id: order.id,
    orderNumber: order.orderNumber,
    status: order.status as OrderStatus,
    orderType: order.orderType === 'takeaway' ? 'takeaway' : 'dine_in',
    currency: order.currency,
    table: { name: options.place.tableName, code: options.place.tableCode },
    branch: { name: options.place.branchName, city: options.place.branchCity },
    items: items.map((item) => ({
      id: item.id,
      name: item.productName,
      variantName: item.variantName,
      quantity: item.quantity,
      unitPrice: formatMoney(parseMoney(item.unitPrice)),
      lineTotal: formatMoney(parseMoney(item.lineTotal)),
      notes: item.notes,
      modifiers: item.modifiers.map((modifier) => ({
        name: modifier.modifierName,
        priceDelta: formatMoney(parseMoney(modifier.priceDelta)),
      })),
    })),
    subtotal: formatMoney(parseMoney(order.subtotal)),
    serviceCharge: formatMoney(parseMoney(order.serviceCharge)),
    tax: formatMoney(parseMoney(order.taxTotal)),
    total: formatMoney(parseMoney(order.grandTotal)),
    guestNotes: order.guestNotes,
    placedAt: order.placedAt.toISOString(),
    updatedAt: order.updatedAt.toISOString(),
    timeline: history.map((entry) => ({
      status: entry.toStatus as OrderStatus,
      at: entry.createdAt.toISOString(),
      reason: entry.reason,
    })),
    ...(options.trackingToken ? { trackingToken: options.trackingToken } : {}),
    canReview: options.canReview,
  };
}

export function serialiseStaffOrder(loaded: LoadedOrder, options: SerializeOptions): StaffOrder {
  const guest = serialiseGuestOrder(loaded, options);
  const { trackingToken: _trackingToken, ...withoutToken } = guest;
  return {
    ...withoutToken,
    tableId: loaded.order.tableId,
    sessionId: loaded.order.diningSessionId,
    channel: loaded.order.channel,
    paymentStatus: loaded.order.paymentStatus,
  };
}

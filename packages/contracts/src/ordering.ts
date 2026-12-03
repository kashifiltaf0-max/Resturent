/**
 * Guest ordering: the table session, the basket the guest is building, the order they place, and the
 * status they watch afterwards.
 *
 * Two rules shape every shape in this file:
 *
 *  1. **A guest sends choices, never money.** A basket line names a product, a variant and some
 *     modifiers; every price in the response was computed by the server from the published menu. There
 *     is no field anywhere here that lets a client propose a total.
 *  2. **A guest sees a summary, not a record.** Orders are addressed by an opaque tracking token, and
 *     the payload carries the table, the items and the money — never tenant ids, staff names, cost,
 *     margin or anything about another diner.
 */
import { type Static, Type } from '@sinclair/typebox';

import { Timestamp, Uuid } from './common';
import { Money, Rate } from './catalog';

/* ------------------------------------------------------------------------------------------------
 * Vocabulary
 * ---------------------------------------------------------------------------------------------- */

export const OrderStatusSchema = Type.Union([
  Type.Literal('placed'),
  Type.Literal('confirmed'),
  Type.Literal('preparing'),
  Type.Literal('ready'),
  Type.Literal('served'),
  Type.Literal('completed'),
  Type.Literal('cancelled'),
]);
export type OrderStatus = Static<typeof OrderStatusSchema>;

/**
 * The only moves the server accepts. The guest sees `placed` → … → `served`; `completed` is the
 * business closing the bill, and `cancelled` can arrive from anywhere before the food is served.
 */
export const orderStatusTransitions: Record<OrderStatus, OrderStatus[]> = {
  placed: ['confirmed', 'cancelled'],
  confirmed: ['preparing', 'cancelled'],
  preparing: ['ready', 'cancelled'],
  // A ready order can go back to the kitchen: food sent back, or a ticket recalled before service.
  ready: ['served', 'preparing'],
  served: ['completed'],
  completed: [],
  cancelled: [],
};

export const GuestOrderTypeSchema = Type.Union([Type.Literal('dine_in'), Type.Literal('takeaway')]);
export type GuestOrderType = Static<typeof GuestOrderTypeSchema>;

/* ------------------------------------------------------------------------------------------------
 * Session
 * ---------------------------------------------------------------------------------------------- */

export const GuestTableContextSchema = Type.Object({
  /** Addresses the dining session; every order from this table joins it. */
  sessionId: Uuid,
  sessionStartedAt: Timestamp,
  restaurant: Type.Object({
    id: Uuid,
    name: Type.String(),
    slug: Type.String(),
    cuisine: Type.Union([Type.String(), Type.Null()]),
    description: Type.Union([Type.String(), Type.Null()]),
    logoUrl: Type.Union([Type.String(), Type.Null()]),
  }),
  branch: Type.Object({
    id: Uuid,
    name: Type.String(),
    city: Type.Union([Type.String(), Type.Null()]),
    timezone: Type.String(),
    isOpenNow: Type.Boolean(),
    acceptsDineIn: Type.Boolean(),
    acceptsTakeaway: Type.Boolean(),
    qrOrderingEnabled: Type.Boolean(),
    currency: Type.String(),
  }),
  table: Type.Object({
    id: Uuid,
    name: Type.String(),
    code: Type.String(),
    seats: Type.Integer(),
    area: Type.Union([Type.String(), Type.Null()]),
  }),
  /** True when an order was already placed at this table in this session. */
  hasOrders: Type.Boolean(),
});
export type GuestTableContext = Static<typeof GuestTableContextSchema>;

/* ------------------------------------------------------------------------------------------------
 * Basket
 * ---------------------------------------------------------------------------------------------- */

/** What the guest chose. Deliberately no prices: they are the server's to know. */
export const BasketLineRequestSchema = Type.Object({
  productId: Uuid,
  variantId: Type.Optional(Type.Union([Uuid, Type.Null()])),
  modifierIds: Type.Optional(Type.Array(Uuid, { maxItems: 20 })),
  quantity: Type.Integer({ minimum: 1, maximum: 50 }),
  notes: Type.Optional(Type.Union([Type.String({ maxLength: 200 }), Type.Null()])),
});
export type BasketLineRequest = Static<typeof BasketLineRequestSchema>;

export const GuestQuoteRequestSchema = Type.Object({
  lines: Type.Array(BasketLineRequestSchema, { minItems: 1, maxItems: 50 }),
  orderType: Type.Optional(GuestOrderTypeSchema),
});
export type GuestQuoteRequest = Static<typeof GuestQuoteRequestSchema>;

export const GuestQuoteLineSchema = Type.Object({
  productId: Uuid,
  variantId: Type.Union([Uuid, Type.Null()]),
  name: Type.String(),
  variantName: Type.Union([Type.String(), Type.Null()]),
  quantity: Type.Integer(),
  unitPrice: Money,
  lineTotal: Money,
  modifiers: Type.Array(Type.Object({ id: Uuid, name: Type.String(), priceDelta: Money })),
});
export type GuestQuoteLine = Static<typeof GuestQuoteLineSchema>;

export const GuestQuoteResponseSchema = Type.Object({
  currency: Type.String(),
  lines: Type.Array(GuestQuoteLineSchema),
  subtotal: Money,
  serviceCharge: Money,
  tax: Money,
  total: Money,
  taxRateName: Type.Union([Type.String(), Type.Null()]),
  taxRate: Rate,
  serviceChargeRate: Rate,
});
export type GuestQuoteResponse = Static<typeof GuestQuoteResponseSchema>;

/* ------------------------------------------------------------------------------------------------
 * Placing an order
 * ---------------------------------------------------------------------------------------------- */

export const CreateGuestOrderRequestSchema = Type.Object({
  /**
   * Idempotency key. The client generates one per checkout attempt and reuses it when the request is
   * retried, so a double tap or a flaky network returns the same order instead of a second one.
   */
  idempotencyKey: Uuid,
  orderType: Type.Optional(GuestOrderTypeSchema),
  guestNotes: Type.Optional(Type.Union([Type.String({ maxLength: 500 }), Type.Null()])),
  lines: Type.Array(BasketLineRequestSchema, { minItems: 1, maxItems: 50 }),
});
export type CreateGuestOrderRequest = Static<typeof CreateGuestOrderRequestSchema>;

export const GuestOrderItemSchema = Type.Object({
  id: Uuid,
  name: Type.String(),
  variantName: Type.Union([Type.String(), Type.Null()]),
  quantity: Type.Integer(),
  unitPrice: Money,
  lineTotal: Money,
  notes: Type.Union([Type.String(), Type.Null()]),
  modifiers: Type.Array(Type.Object({ name: Type.String(), priceDelta: Money })),
});
export type GuestOrderItem = Static<typeof GuestOrderItemSchema>;

export const OrderTimelineEntrySchema = Type.Object({
  status: OrderStatusSchema,
  at: Timestamp,
  /** Present on cancellations and on the staff note that moved the order. */
  reason: Type.Union([Type.String(), Type.Null()]),
});
export type OrderTimelineEntry = Static<typeof OrderTimelineEntrySchema>;

export const GuestOrderSchema = Type.Object({
  id: Uuid,
  orderNumber: Type.Integer({ description: 'Human-facing number within the branch.' }),
  status: OrderStatusSchema,
  orderType: GuestOrderTypeSchema,
  currency: Type.String(),
  table: Type.Object({ name: Type.String(), code: Type.String() }),
  branch: Type.Object({ name: Type.String(), city: Type.Union([Type.String(), Type.Null()]) }),
  items: Type.Array(GuestOrderItemSchema),
  subtotal: Money,
  serviceCharge: Money,
  tax: Money,
  total: Money,
  guestNotes: Type.Union([Type.String(), Type.Null()]),
  placedAt: Timestamp,
  updatedAt: Timestamp,
  timeline: Type.Array(OrderTimelineEntrySchema),
  /** Returned once, at creation. The guest stores it; the server keeps only its digest. */
  trackingToken: Type.Optional(
    Type.String({ description: 'Shown once. Use it to track the order.' }),
  ),
  /** True once the order is served and can be reviewed. */
  canReview: Type.Boolean(),
});
export type GuestOrder = Static<typeof GuestOrderSchema>;

export const GuestOrderListResponseSchema = Type.Object({
  data: Type.Array(GuestOrderSchema),
});
export type GuestOrderListResponse = Static<typeof GuestOrderListResponseSchema>;

/* ------------------------------------------------------------------------------------------------
 * Reviews
 * ---------------------------------------------------------------------------------------------- */

export const SubmitReviewRequestSchema = Type.Object({
  rating: Type.Integer({ minimum: 1, maximum: 5 }),
  foodRating: Type.Optional(Type.Union([Type.Integer({ minimum: 1, maximum: 5 }), Type.Null()])),
  serviceRating: Type.Optional(Type.Union([Type.Integer({ minimum: 1, maximum: 5 }), Type.Null()])),
  comment: Type.Optional(Type.Union([Type.String({ maxLength: 1000 }), Type.Null()])),
  complaintCategory: Type.Optional(
    Type.Union([
      Type.Literal('food_quality'),
      Type.Literal('wait_time'),
      Type.Literal('service'),
      Type.Literal('order_accuracy'),
      Type.Literal('cleanliness'),
      Type.Literal('pricing'),
      Type.Literal('other'),
      Type.Null(),
    ]),
  ),
});
export type SubmitReviewRequest = Static<typeof SubmitReviewRequestSchema>;

export const ReviewSchema = Type.Object({
  id: Uuid,
  orderId: Uuid,
  rating: Type.Integer(),
  foodRating: Type.Union([Type.Integer(), Type.Null()]),
  serviceRating: Type.Union([Type.Integer(), Type.Null()]),
  comment: Type.Union([Type.String(), Type.Null()]),
  createdAt: Timestamp,
});
export type Review = Static<typeof ReviewSchema>;

/* ------------------------------------------------------------------------------------------------
 * Staff side of the same orders
 * ---------------------------------------------------------------------------------------------- */

/** A ticket as it appears on the staff order view — enough to see progress without opening the board. */
export const StaffOrderTicketSchema = Type.Object({
  id: Uuid,
  stationId: Uuid,
  stationName: Type.String(),
  status: Type.String(),
  estimateMinutes: Type.Integer(),
  startedAt: Type.Union([Timestamp, Type.Null()]),
  readyAt: Type.Union([Timestamp, Type.Null()]),
  ageMinutes: Type.Integer(),
  isLate: Type.Boolean(),
  /** How many times the pass has sent this ticket back. A repeated recall is a real signal. */
  recallCount: Type.Integer(),
});
export type StaffOrderTicket = Static<typeof StaffOrderTicketSchema>;

export const StaffOrderSchema = Type.Composite([
  GuestOrderSchema,
  Type.Object({
    tableId: Type.Union([Uuid, Type.Null()]),
    sessionId: Type.Union([Uuid, Type.Null()]),
    channel: Type.String(),
    paymentStatus: Type.String(),
    /** Operational fields: what the restaurant promised, and how urgent the order is. */
    priority: Type.Integer(),
    estimatedPrepMinutes: Type.Union([Type.Integer(), Type.Null()]),
    estimatedReadyAt: Type.Union([Timestamp, Type.Null()]),
    acceptedAt: Type.Union([Timestamp, Type.Null()]),
    acceptedByUserId: Type.Union([Uuid, Type.Null()]),
    rejectionReason: Type.Union([Type.String(), Type.Null()]),
    /** Optimistic concurrency token: a transition may quote the version it saw. */
    version: Type.Integer(),
    tickets: Type.Array(StaffOrderTicketSchema),
  }),
]);
export type StaffOrder = Static<typeof StaffOrderSchema>;

export const StaffOrderListResponseSchema = Type.Object({
  data: Type.Array(StaffOrderSchema),
});
export type StaffOrderListResponse = Static<typeof StaffOrderListResponseSchema>;

export const TransitionOrderRequestSchema = Type.Object({
  status: OrderStatusSchema,
  reason: Type.Optional(Type.Union([Type.String({ maxLength: 300 }), Type.Null()])),
});
export type TransitionOrderRequest = Static<typeof TransitionOrderRequestSchema>;

/**
 * The SSE frame the guest tracking screen receives.
 *
 * Kept as an explicit contract because it is the one payload no HTTP client validates for us: the
 * browser's `EventSource` hands over raw text.
 */
export const OrderEventSchema = Type.Object({
  type: Type.Union([Type.Literal('snapshot'), Type.Literal('status')]),
  order: GuestOrderSchema,
});
export type OrderEvent = Static<typeof OrderEventSchema>;

/* ------------------------------------------------------------------------------------------------
 * Reviews, as the restaurant reads them
 * ---------------------------------------------------------------------------------------------- */

export const StaffReviewSchema = Type.Object({
  id: Uuid,
  orderId: Uuid,
  branchId: Uuid,
  orderNumber: Type.Integer(),
  tableName: Type.String(),
  rating: Type.Integer(),
  foodRating: Type.Union([Type.Integer(), Type.Null()]),
  serviceRating: Type.Union([Type.Integer(), Type.Null()]),
  comment: Type.Union([Type.String(), Type.Null()]),
  complaintCategory: Type.Union([Type.String(), Type.Null()]),
  createdAt: Timestamp,
});
export type StaffReview = Static<typeof StaffReviewSchema>;

export const StaffReviewListResponseSchema = Type.Object({
  data: Type.Array(StaffReviewSchema),
  summary: Type.Object({
    count: Type.Integer(),
    /** Mean of the overall ratings, as an exact decimal string. Null while there are no reviews. */
    averageRating: Type.Union([Type.String(), Type.Null()]),
  }),
});
export type StaffReviewListResponse = Static<typeof StaffReviewListResponseSchema>;

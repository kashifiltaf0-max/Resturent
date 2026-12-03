/**
 * The restaurant's side of an order: stations, tickets, the operations board, post-placement edits and
 * refund decisions.
 *
 * The rule that shapes this file is that **the kitchen and the guest must never disagree**. Order
 * status is not typed in by anyone at the pass; it is derived from the tickets, and the derivation is
 * the same one the API uses, so a ticket marked ready on the board is a "Ready — on its way" on the
 * guest's phone in the same transaction.
 *
 * Two other things are deliberate:
 *
 *  - A ticket carries a **copy** of what the kitchen needs (item names, table, order number). A cook
 *    should not have to join six tables to read "2 × Chicken karahi, Table 4".
 *  - Every write that changes money after the guest submitted the order requires a **reason**. The
 *    reason is stored, not logged and forgotten.
 */
import { type Static, Type } from '@sinclair/typebox';

import { Timestamp, Uuid } from './common';
import { Money, ProductStationKindSchema } from './catalog';
import { BasketLineRequestSchema, OrderStatusSchema, StaffOrderSchema } from './ordering';

/* ------------------------------------------------------------------------------------------------
 * Stations
 * ---------------------------------------------------------------------------------------------- */

/** The same vocabulary a product uses, so a station knows which dishes it cooks. */
export const StationKindSchema = ProductStationKindSchema;
export type StationKind = Static<typeof StationKindSchema>;

export const KitchenStationSchema = Type.Object({
  id: Uuid,
  name: Type.String(),
  kind: StationKindSchema,
  defaultPrepMinutes: Type.Integer({ minimum: 0 }),
  sortOrder: Type.Integer(),
  isActive: Type.Boolean(),
  /** Queued + in-progress tickets right now, so the screen needs no second call. */
  openTickets: Type.Integer(),
  oldestQueuedAt: Type.Union([Timestamp, Type.Null()]),
});
export type KitchenStation = Static<typeof KitchenStationSchema>;

export const KitchenStationListResponseSchema = Type.Object({
  data: Type.Array(KitchenStationSchema),
});
export type KitchenStationListResponse = Static<typeof KitchenStationListResponseSchema>;

export const CreateKitchenStationRequestSchema = Type.Object({
  name: Type.String({ minLength: 1, maxLength: 60 }),
  kind: Type.Optional(StationKindSchema),
  defaultPrepMinutes: Type.Optional(Type.Integer({ minimum: 0, maximum: 240 })),
  sortOrder: Type.Optional(Type.Integer({ minimum: 0, maximum: 999 })),
});
export type CreateKitchenStationRequest = Static<typeof CreateKitchenStationRequestSchema>;

export const UpdateKitchenStationRequestSchema = Type.Object({
  name: Type.Optional(Type.String({ minLength: 1, maxLength: 60 })),
  kind: Type.Optional(StationKindSchema),
  defaultPrepMinutes: Type.Optional(Type.Integer({ minimum: 0, maximum: 240 })),
  sortOrder: Type.Optional(Type.Integer({ minimum: 0, maximum: 999 })),
  isActive: Type.Optional(Type.Boolean()),
});
export type UpdateKitchenStationRequest = Static<typeof UpdateKitchenStationRequestSchema>;

/* ------------------------------------------------------------------------------------------------
 * Tickets
 * ---------------------------------------------------------------------------------------------- */

export const TicketStatusSchema = Type.Union([
  Type.Literal('queued'),
  Type.Literal('in_progress'),
  Type.Literal('ready'),
  Type.Literal('cancelled'),
]);
export type TicketStatus = Static<typeof TicketStatusSchema>;

export const TicketItemSchema = Type.Object({
  orderItemId: Uuid,
  name: Type.String(),
  variantName: Type.Union([Type.String(), Type.Null()]),
  quantity: Type.Integer(),
  notes: Type.Union([Type.String(), Type.Null()]),
  modifiers: Type.Array(Type.String()),
  /** `queued` | `in_progress` | `ready` | `served` | `cancelled` — mirrors the order line. */
  prepState: Type.String(),
});
export type TicketItem = Static<typeof TicketItemSchema>;

export const KitchenTicketSchema = Type.Object({
  id: Uuid,
  orderId: Uuid,
  orderNumber: Type.Integer(),
  stationId: Uuid,
  stationName: Type.String(),
  status: TicketStatusSchema,
  priority: Type.Integer(),
  estimateMinutes: Type.Integer(),
  /** Where it is served: a table name, or "Takeaway". */
  tableName: Type.String(),
  orderType: Type.String(),
  items: Type.Array(TicketItemSchema),
  createdAt: Timestamp,
  startedAt: Type.Union([Timestamp, Type.Null()]),
  readyAt: Type.Union([Timestamp, Type.Null()]),
  recallCount: Type.Integer(),
  /** Whole minutes since the ticket was created — the number the kitchen reads first. */
  ageMinutes: Type.Integer(),
  /** True when the ticket is older than its own estimate; the board colours it red. */
  isLate: Type.Boolean(),
});
export type KitchenTicket = Static<typeof KitchenTicketSchema>;

export const KitchenBoardResponseSchema = Type.Object({
  generatedAt: Timestamp,
  stations: Type.Array(KitchenStationSchema),
  tickets: Type.Array(KitchenTicketSchema),
});
export type KitchenBoardResponse = Static<typeof KitchenBoardResponseSchema>;

/** One station's queue, newest first — used by the prep status screen. */
export const PreparationStageSchema = Type.Object({
  ticketId: Uuid,
  orderNumber: Type.Integer(),
  tableName: Type.String(),
  stationName: Type.String(),
  status: TicketStatusSchema,
  estimateMinutes: Type.Integer(),
  /** Minutes actually spent so far (or in total, once ready). */
  elapsedMinutes: Type.Integer(),
  /** Positive = over the estimate. */
  varianceMinutes: Type.Integer(),
  startedAt: Type.Union([Timestamp, Type.Null()]),
  readyAt: Type.Union([Timestamp, Type.Null()]),
});
export type PreparationStage = Static<typeof PreparationStageSchema>;

/* ------------------------------------------------------------------------------------------------
 * Actions on an order
 * ---------------------------------------------------------------------------------------------- */

export const AcceptOrderRequestSchema = Type.Object({
  /** What the restaurant promises. Defaults to the slowest station's default prep time. */
  estimateMinutes: Type.Optional(Type.Integer({ minimum: 0, maximum: 480 })),
});
export type AcceptOrderRequest = Static<typeof AcceptOrderRequestSchema>;

export const RejectOrderRequestSchema = Type.Object({
  reason: Type.String({ minLength: 3, maxLength: 300 }),
  /** Record a refund request at the same time — a refused order is usually a refunded one. */
  requestRefund: Type.Optional(Type.Boolean()),
});
export type RejectOrderRequest = Static<typeof RejectOrderRequestSchema>;

export const SetOrderPriorityRequestSchema = Type.Object({
  priority: Type.Integer({ minimum: 0, maximum: 2 }),
  reason: Type.Optional(Type.String({ maxLength: 200 })),
});
export type SetOrderPriorityRequest = Static<typeof SetOrderPriorityRequestSchema>;

export const ModifyOrderRequestSchema = Type.Object({
  addLines: Type.Optional(Type.Array(BasketLineRequestSchema, { maxItems: 20 })),
  removeItemIds: Type.Optional(Type.Array(Uuid, { maxItems: 50 })),
  /** Why the order changed. Required, and shown to whoever reads the audit trail. */
  reason: Type.String({ minLength: 3, maxLength: 300 }),
});
export type ModifyOrderRequest = Static<typeof ModifyOrderRequestSchema>;

export const OrderEditSchema = Type.Object({
  id: Uuid,
  kind: Type.String(),
  reason: Type.Union([Type.String(), Type.Null()]),
  detail: Type.Unknown(),
  actorUserId: Type.Union([Uuid, Type.Null()]),
  createdAt: Timestamp,
});
export type OrderEdit = Static<typeof OrderEditSchema>;

/* ------------------------------------------------------------------------------------------------
 * Refunds
 * ---------------------------------------------------------------------------------------------- */

export const RefundStatusSchema = Type.Union([
  Type.Literal('requested'),
  Type.Literal('approved'),
  Type.Literal('rejected'),
]);
export type RefundStatus = Static<typeof RefundStatusSchema>;

export const OrderRefundSchema = Type.Object({
  id: Uuid,
  orderId: Uuid,
  amount: Money,
  currency: Type.String(),
  reason: Type.String(),
  status: RefundStatusSchema,
  requestedByUserId: Type.Union([Uuid, Type.Null()]),
  decidedByUserId: Type.Union([Uuid, Type.Null()]),
  decidedAt: Type.Union([Timestamp, Type.Null()]),
  decisionNote: Type.Union([Type.String(), Type.Null()]),
  createdAt: Timestamp,
});
export type OrderRefund = Static<typeof OrderRefundSchema>;

export const RequestRefundRequestSchema = Type.Object({
  /** Omitted means "the whole order". Never more than the order's total. */
  amount: Type.Optional(Money),
  reason: Type.String({ minLength: 3, maxLength: 300 }),
});
export type RequestRefundRequest = Static<typeof RequestRefundRequestSchema>;

export const DecideRefundRequestSchema = Type.Object({
  decision: Type.Union([Type.Literal('approve'), Type.Literal('reject')]),
  note: Type.Optional(Type.String({ maxLength: 300 })),
});
export type DecideRefundRequest = Static<typeof DecideRefundRequestSchema>;

/* ------------------------------------------------------------------------------------------------
 * The board, the attention queue and table service
 * ---------------------------------------------------------------------------------------------- */

export const OperationsSummarySchema = Type.Object({
  currency: Type.String(),
  /** Orders that have been placed but not accepted or rejected. */
  awaitingAcceptance: Type.Integer(),
  inProgress: Type.Integer(),
  readyToServe: Type.Integer(),
  servedToday: Type.Integer(),
  cancelledToday: Type.Integer(),
  /** Tickets past their own estimate, right now. */
  lateTickets: Type.Integer(),
  /** Mean minutes from placed to ready for orders completed today; null until there is one. */
  averagePrepMinutes: Type.Union([Type.String(), Type.Null()]),
  salesToday: Money,
});
export type OperationsSummary = Static<typeof OperationsSummarySchema>;

export const AttentionItemSchema = Type.Object({
  kind: Type.Union([
    Type.Literal('awaiting_acceptance'),
    Type.Literal('late_ticket'),
    Type.Literal('ready_to_serve'),
    Type.Literal('refund_requested'),
  ]),
  severity: Type.Union([Type.Literal('info'), Type.Literal('warning'), Type.Literal('critical')]),
  message: Type.String(),
  orderId: Type.Union([Uuid, Type.Null()]),
  ticketId: Type.Union([Uuid, Type.Null()]),
  refundId: Type.Union([Uuid, Type.Null()]),
  /** How long the condition has existed, in minutes. */
  ageMinutes: Type.Integer(),
});
export type AttentionItem = Static<typeof AttentionItemSchema>;

export const OperationsBoardSchema = Type.Object({
  generatedAt: Timestamp,
  branchId: Uuid,
  summary: OperationsSummarySchema,
  attention: Type.Array(AttentionItemSchema),
  /** The live queue: everything placed, confirmed, preparing or ready. */
  orders: Type.Array(StaffOrderSchema),
});
export type OperationsBoard = Static<typeof OperationsBoardSchema>;

export const LiveTableSchema = Type.Object({
  tableId: Uuid,
  name: Type.String(),
  code: Type.String(),
  area: Type.Union([Type.String(), Type.Null()]),
  seats: Type.Integer(),
  status: Type.String(),
  sessionId: Type.Union([Uuid, Type.Null()]),
  openedAt: Type.Union([Timestamp, Type.Null()]),
  /** Minutes the guests have been sitting, once a session is open. */
  seatedMinutes: Type.Union([Type.Integer(), Type.Null()]),
  orders: Type.Integer(),
  activeOrders: Type.Integer(),
  runningTotal: Money,
  hasReadyOrder: Type.Boolean(),
});
export type LiveTable = Static<typeof LiveTableSchema>;

export const TableServiceResponseSchema = Type.Object({
  generatedAt: Timestamp,
  currency: Type.String(),
  data: Type.Array(LiveTableSchema),
});
export type TableServiceResponse = Static<typeof TableServiceResponseSchema>;

export const CloseSessionRequestSchema = Type.Object({
  reason: Type.Optional(Type.String({ maxLength: 200 })),
});
export type CloseSessionRequest = Static<typeof CloseSessionRequestSchema>;

/* ------------------------------------------------------------------------------------------------
 * History
 * ---------------------------------------------------------------------------------------------- */

export const OrderHistoryResponseSchema = Type.Object({
  data: Type.Array(StaffOrderSchema),
  summary: Type.Object({
    count: Type.Integer(),
    /** Sum of the totals of the orders on this page, not of the whole range. */
    total: Money,
    cancelled: Type.Integer(),
  }),
});
export type OrderHistoryResponse = Static<typeof OrderHistoryResponseSchema>;

export const OrderOperationsDetailSchema = Type.Composite([
  StaffOrderSchema,
  Type.Object({
    edits: Type.Array(OrderEditSchema),
    refunds: Type.Array(OrderRefundSchema),
  }),
]);
export type OrderOperationsDetail = Static<typeof OrderOperationsDetailSchema>;

/* ------------------------------------------------------------------------------------------------
 * Realtime frames for staff
 * ---------------------------------------------------------------------------------------------- */

/**
 * The staff stream. Unlike the guest stream, this one is branch-scoped and carries only a signal:
 * screens re-read the board. Pushing whole boards over a socket would put a second source of truth
 * next to the database, and the board is cheap to read.
 */
export const OperationsEventSchema = Type.Object({
  type: Type.Union([
    Type.Literal('order.placed'),
    Type.Literal('order.updated'),
    Type.Literal('ticket.updated'),
    Type.Literal('refund.updated'),
    Type.Literal('snapshot'),
  ]),
  orderId: Type.Union([Uuid, Type.Null()]),
  ticketId: Type.Union([Uuid, Type.Null()]),
  at: Timestamp,
});
export type OperationsEvent = Static<typeof OperationsEventSchema>;

/** Re-exported for screens that only need the status vocabulary. */
export { OrderStatusSchema };

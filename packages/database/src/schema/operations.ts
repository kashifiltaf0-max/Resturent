/**
 * Kitchen and order operations.
 *
 * The ordering milestone built the guest's side of an order: it exists, it is priced, it can be
 * watched. This file is the restaurant's side — the stations work is routed to, the tickets a kitchen
 * bumps, the trail of what staff changed afterwards, and the refunds a manager authorises.
 *
 * Two decisions are structural rather than cosmetic:
 *
 *  1. **A ticket, not the order, is what a kitchen works.** One order can touch the grill, the cold
 *     section and the bar at once; each needs its own queue position, its own timer and its own
 *     "ready". The order's status is then *derived* — when every ticket is ready the order is ready —
 *     which is what keeps the kitchen board and the guest's phone from disagreeing.
 *  2. **Edits after placement are recorded, not overwritten.** `order_edits` is append-only: an item
 *     removed thirty minutes after the order was accepted is a fact about service, not a correction.
 */
import { sql } from 'drizzle-orm';
import {
  boolean,
  index,
  integer,
  jsonb,
  numeric,
  smallint,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';

import { branches, organizations } from './tenancy';
import { orders } from './ordering';
import { appSchema } from './schema-base';

/* ------------------------------------------------------------------------------------------------
 * Stations — where work happens
 * ---------------------------------------------------------------------------------------------- */

/**
 * A place food is prepared or handed over: grill, cold section, bar, pass.
 *
 * `kind` is what routing keys on, because it survives staffing changes: a new grill station at a busy
 * branch joins the "hot" queue rather than needing every dish re-mapped.
 */
export const kitchenStations = appSchema.table(
  'kitchen_stations',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    organizationId: uuid('organization_id')
      .notNull()
      .references(() => organizations.id, { onDelete: 'cascade' }),
    branchId: uuid('branch_id')
      .notNull()
      .references(() => branches.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    /** `hot` | `cold` | `bar` | `dessert` | `pass` | `other`. */
    kind: text('kind').notNull().default('hot'),
    /** Rough minutes a ticket takes here; used to seed the order estimate. */
    defaultPrepMinutes: integer('default_prep_minutes').notNull().default(10),
    sortOrder: integer('sort_order').notNull().default(0),
    isActive: boolean('is_active').notNull().default(true),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
    deletedAt: timestamp('deleted_at', { withTimezone: true }),
  },
  (table) => [
    uniqueIndex('kitchen_stations_branch_name_key')
      .on(table.branchId, sql`lower(${table.name})`)
      .where(sql`${table.deletedAt} is null`),
    index('kitchen_stations_branch_idx').on(table.branchId, table.sortOrder),
  ],
);

/* ------------------------------------------------------------------------------------------------
 * Tickets — the unit of kitchen work
 * ---------------------------------------------------------------------------------------------- */

export const kitchenTickets = appSchema.table(
  'kitchen_tickets',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    organizationId: uuid('organization_id')
      .notNull()
      .references(() => organizations.id, { onDelete: 'cascade' }),
    branchId: uuid('branch_id')
      .notNull()
      .references(() => branches.id, { onDelete: 'cascade' }),
    orderId: uuid('order_id')
      .notNull()
      .references(() => orders.id, { onDelete: 'cascade' }),
    stationId: uuid('station_id')
      .notNull()
      .references(() => kitchenStations.id, { onDelete: 'restrict' }),
    /** `queued` | `in_progress` | `ready` | `cancelled`. */
    status: text('status').notNull().default('queued'),
    /** Copied from the order at creation so the kitchen queue can sort without a join. */
    priority: smallint('priority').notNull().default(0),
    estimateMinutes: integer('estimate_minutes').notNull().default(10),
    startedAt: timestamp('started_at', { withTimezone: true }),
    readyAt: timestamp('ready_at', { withTimezone: true }),
    /** Set when a ticket is recalled from "ready" — the count matters for honest reporting. */
    recallCount: integer('recall_count').notNull().default(0),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    // One ticket per station per order: adding a dish to a live order adds it to the existing ticket.
    uniqueIndex('kitchen_tickets_order_station_key').on(table.orderId, table.stationId),
    index('kitchen_tickets_queue_idx').on(
      table.branchId,
      table.stationId,
      table.status,
      table.priority,
    ),
  ],
);

/** Which order lines a ticket is responsible for. Append-only: a line is never moved between tickets. */
export const kitchenTicketItems = appSchema.table(
  'kitchen_ticket_items',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    organizationId: uuid('organization_id')
      .notNull()
      .references(() => organizations.id, { onDelete: 'cascade' }),
    ticketId: uuid('ticket_id')
      .notNull()
      .references(() => kitchenTickets.id, { onDelete: 'cascade' }),
    orderItemId: uuid('order_item_id').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex('kitchen_ticket_items_key').on(table.ticketId, table.orderItemId),
    index('kitchen_ticket_items_item_idx').on(table.orderItemId),
  ],
);

/* ------------------------------------------------------------------------------------------------
 * Edits after placement
 * ---------------------------------------------------------------------------------------------- */

/**
 * Append-only record of changes made to an order after the guest submitted it.
 *
 * The `detail` column holds before/after figures for the specific kind, so an auditor can reconstruct
 * what the bill was without replaying the whole order.
 */
export const orderEdits = appSchema.table(
  'order_edits',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    organizationId: uuid('organization_id')
      .notNull()
      .references(() => organizations.id, { onDelete: 'cascade' }),
    branchId: uuid('branch_id')
      .notNull()
      .references(() => branches.id, { onDelete: 'cascade' }),
    orderId: uuid('order_id')
      .notNull()
      .references(() => orders.id, { onDelete: 'cascade' }),
    /** `items_added` | `items_removed` | `priority_changed` | `estimate_changed` | `table_changed`. */
    kind: text('kind').notNull(),
    detail: jsonb('detail').notNull(),
    reason: text('reason'),
    actorUserId: uuid('actor_user_id'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index('order_edits_order_idx').on(table.orderId, table.createdAt)],
);

/* ------------------------------------------------------------------------------------------------
 * Refunds
 * ---------------------------------------------------------------------------------------------- */

/**
 * A refund decision, recorded rather than executed.
 *
 * No payment has been captured in this product yet, so money does not move: what exists is the
 * authorised decision, tied to the order and the person who approved it. When the payments milestone
 * lands, an approved refund becomes the instruction to the provider, with this table as its audit.
 */
export const orderRefunds = appSchema.table(
  'order_refunds',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    organizationId: uuid('organization_id')
      .notNull()
      .references(() => organizations.id, { onDelete: 'cascade' }),
    branchId: uuid('branch_id')
      .notNull()
      .references(() => branches.id, { onDelete: 'cascade' }),
    orderId: uuid('order_id')
      .notNull()
      .references(() => orders.id, { onDelete: 'restrict' }),
    amount: numeric('amount', { precision: 14, scale: 4 }).notNull(),
    currency: text('currency').notNull().default('USD'),
    reason: text('reason').notNull(),
    /** `requested` | `approved` | `rejected`. */
    status: text('status').notNull().default('requested'),
    requestedByUserId: uuid('requested_by_user_id'),
    decidedByUserId: uuid('decided_by_user_id'),
    decidedAt: timestamp('decided_at', { withTimezone: true }),
    decisionNote: text('decision_note'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index('order_refunds_order_idx').on(table.orderId, table.createdAt)],
);

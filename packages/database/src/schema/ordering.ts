/**
 * Guest ordering: dining sessions, orders, their line items, the status trail and reviews.
 *
 * The shape follows `docs/DATABASE_SCHEMA.md` §C.9/C.11/C.19 with two additions this milestone needs:
 *
 *  - `orders.tracking_token_hash` — the guest tracks an order with an opaque token, exactly like a
 *    table QR code. Only the SHA-256 digest is stored, so the database cannot hand out a working
 *    tracking link.
 *  - `orders.idempotency_key` is unique per organization, so a double-tapped "Place order" resolves to
 *    the order it already created instead of a second one.
 *
 * `order_status_history` is append-only for the application role (migration 0006 revokes UPDATE and
 * DELETE): a status trail that can be edited is not a trail.
 */
import { sql } from 'drizzle-orm';
import {
  boolean,
  index,
  integer,
  numeric,
  smallint,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';

import { appSchema } from './schema-base';
import { branches, organizations } from './tenancy';
import { diningTables, tableQrCodes } from './floor';
import { modifiers, productVariants, products } from './catalog';

export const diningSessions = appSchema.table(
  'dining_sessions',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    organizationId: uuid('organization_id')
      .notNull()
      .references(() => organizations.id, { onDelete: 'cascade' }),
    branchId: uuid('branch_id')
      .notNull()
      .references(() => branches.id, { onDelete: 'cascade' }),
    tableId: uuid('table_id')
      .notNull()
      .references(() => diningTables.id, { onDelete: 'restrict' }),
    /** The code the session was opened with, kept for attribution when a code is later rotated. */
    qrCodeId: uuid('qr_code_id').references(() => tableQrCodes.id, { onDelete: 'set null' }),
    /** `open` | `billed` | `closed` | `expired`. `expired` is set by the idle sweep, not by staff. */
    status: text('status').notNull().default('open'),
    guestCount: integer('guest_count'),
    openedAt: timestamp('opened_at', { withTimezone: true }).notNull().defaultNow(),
    /** Bumped on every order: an idle session is the one that can safely expire. */
    lastActivityAt: timestamp('last_activity_at', { withTimezone: true }).notNull().defaultNow(),
    closedAt: timestamp('closed_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    // The floor plan depends on this: a table has at most one live session.
    uniqueIndex('dining_sessions_one_live_per_table')
      .on(table.tableId)
      .where(sql`${table.status} in ('open','billed')`),
    index('dining_sessions_branch_status_idx').on(table.branchId, table.status, table.openedAt),
  ],
);

export const orders = appSchema.table(
  'orders',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    organizationId: uuid('organization_id')
      .notNull()
      .references(() => organizations.id, { onDelete: 'restrict' }),
    branchId: uuid('branch_id')
      .notNull()
      .references(() => branches.id, { onDelete: 'restrict' }),
    /** Human-facing, per branch. Guests quote this at the counter. */
    orderNumber: integer('order_number').notNull(),
    diningSessionId: uuid('dining_session_id').references(() => diningSessions.id, {
      onDelete: 'set null',
    }),
    tableId: uuid('table_id').references(() => diningTables.id, { onDelete: 'set null' }),
    /** `dine_in` | `takeaway` | `counter` | `delivery`. */
    orderType: text('order_type').notNull().default('dine_in'),
    /** `qr` | `pos` | `waiter` | `api`. */
    channel: text('channel').notNull().default('qr'),
    /** `placed` | `confirmed` | `preparing` | `ready` | `served` | `completed` | `cancelled`. */
    status: text('status').notNull().default('placed'),
    /** `unpaid` | `partially_paid` | `paid` | `refunded` | `failed`. Payments arrive in M3. */
    paymentStatus: text('payment_status').notNull().default('unpaid'),
    currency: text('currency').notNull().default('USD'),
    subtotal: numeric('subtotal', { precision: 14, scale: 4 }).notNull().default('0'),
    discountTotal: numeric('discount_total', { precision: 14, scale: 4 }).notNull().default('0'),
    taxTotal: numeric('tax_total', { precision: 14, scale: 4 }).notNull().default('0'),
    serviceCharge: numeric('service_charge', { precision: 14, scale: 4 }).notNull().default('0'),
    grandTotal: numeric('grand_total', { precision: 14, scale: 4 }).notNull().default('0'),
    /** Rates at the moment of sale, so a later tax change does not rewrite this order. */
    taxRate: numeric('tax_rate', { precision: 9, scale: 6 }).notNull().default('0'),
    serviceChargeRate: numeric('service_charge_rate', { precision: 9, scale: 6 })
      .notNull()
      .default('0'),
    guestNotes: text('guest_notes'),
    /** 0 normal, 1 rush, 2 vip — sorts the kitchen queue, never changes the price. */
    priority: smallint('priority').notNull().default(0),
    /** What the restaurant promised the guest, in minutes, at acceptance time. */
    estimatedPrepMinutes: integer('estimated_prep_minutes'),
    estimatedReadyAt: timestamp('estimated_ready_at', { withTimezone: true }),
    acceptedAt: timestamp('accepted_at', { withTimezone: true }),
    acceptedByUserId: uuid('accepted_by_user_id'),
    /** Why an order was refused outright, as distinct from a later cancellation. */
    rejectionReason: text('rejection_reason'),
    placedByUserId: uuid('placed_by_user_id'),
    idempotencyKey: text('idempotency_key'),
    /** SHA-256 of the token the guest holds. The token itself is never stored. */
    trackingTokenHash: text('tracking_token_hash').notNull(),
    version: integer('version').notNull().default(1),
    placedAt: timestamp('placed_at', { withTimezone: true }).notNull().defaultNow(),
    confirmedAt: timestamp('confirmed_at', { withTimezone: true }),
    preparingAt: timestamp('preparing_at', { withTimezone: true }),
    readyAt: timestamp('ready_at', { withTimezone: true }),
    servedAt: timestamp('served_at', { withTimezone: true }),
    completedAt: timestamp('completed_at', { withTimezone: true }),
    cancelledAt: timestamp('cancelled_at', { withTimezone: true }),
    cancellationReason: text('cancellation_reason'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex('orders_branch_number_key').on(table.branchId, table.orderNumber),
    uniqueIndex('orders_tracking_token_key').on(table.trackingTokenHash),
    // The idempotency key is what makes a double-tapped "Place order" harmless.
    uniqueIndex('orders_idempotency_key')
      .on(table.organizationId, table.idempotencyKey)
      .where(sql`${table.idempotencyKey} is not null`),
    index('orders_branch_status_idx').on(table.branchId, table.status, table.placedAt),
    index('orders_session_idx').on(table.diningSessionId, table.placedAt),
  ],
);

export const orderItems = appSchema.table(
  'order_items',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    organizationId: uuid('organization_id')
      .notNull()
      .references(() => organizations.id, { onDelete: 'restrict' }),
    branchId: uuid('branch_id')
      .notNull()
      .references(() => branches.id, { onDelete: 'restrict' }),
    orderId: uuid('order_id')
      .notNull()
      .references(() => orders.id, { onDelete: 'cascade' }),
    /** Nullable so history survives a product being removed from the catalogue. */
    productId: uuid('product_id').references(() => products.id, { onDelete: 'set null' }),
    variantId: uuid('variant_id').references(() => productVariants.id, { onDelete: 'set null' }),
    /** Snapshots: what was sold, at what price, under which tax. */
    productName: text('product_name').notNull(),
    variantName: text('variant_name'),
    sku: text('sku'),
    quantity: integer('quantity').notNull().default(1),
    unitPrice: numeric('unit_price', { precision: 14, scale: 4 }).notNull(),
    unitDiscount: numeric('unit_discount', { precision: 14, scale: 4 }).notNull().default('0'),
    taxRate: numeric('tax_rate', { precision: 9, scale: 6 }).notNull().default('0'),
    taxAmount: numeric('tax_amount', { precision: 14, scale: 4 }).notNull().default('0'),
    lineSubtotal: numeric('line_subtotal', { precision: 14, scale: 4 }).notNull(),
    lineTotal: numeric('line_total', { precision: 14, scale: 4 }).notNull(),
    /** `pending` | `preparing` | `ready` | `served` | `cancelled`. */
    status: text('status').notNull().default('pending'),
    /** The station this line was routed to when the order was accepted. */
    stationId: uuid('station_id'),
    /** `queued` | `in_progress` | `ready` | `served` | `cancelled`. */
    prepState: text('prep_state').notNull().default('queued'),
    prepStartedAt: timestamp('prep_started_at', { withTimezone: true }),
    prepReadyAt: timestamp('prep_ready_at', { withTimezone: true }),
    notes: text('notes'),
    sortOrder: integer('sort_order').notNull().default(0),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('order_items_order_idx').on(table.orderId, table.sortOrder),
    index('order_items_branch_product_idx').on(table.branchId, table.productId, table.createdAt),
  ],
);

export const orderItemModifiers = appSchema.table(
  'order_item_modifiers',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    organizationId: uuid('organization_id')
      .notNull()
      .references(() => organizations.id, { onDelete: 'cascade' }),
    orderItemId: uuid('order_item_id')
      .notNull()
      .references(() => orderItems.id, { onDelete: 'cascade' }),
    modifierId: uuid('modifier_id').references(() => modifiers.id, { onDelete: 'set null' }),
    /** Snapshot of the option as sold, with the delta that was actually applied. */
    modifierName: text('modifier_name').notNull(),
    priceDelta: numeric('price_delta', { precision: 14, scale: 4 }).notNull().default('0'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index('order_item_modifiers_item_idx').on(table.orderItemId)],
);

export const orderStatusHistory = appSchema.table(
  'order_status_history',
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
    fromStatus: text('from_status'),
    toStatus: text('to_status').notNull(),
    changedByUserId: uuid('changed_by_user_id'),
    /** `guest` | `staff` | `system` — who moved it, without pretending a guest is a user. */
    actorType: text('actor_type').notNull().default('staff'),
    reason: text('reason'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index('order_status_history_order_idx').on(table.orderId, table.createdAt)],
);

export const reviews = appSchema.table(
  'reviews',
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
    rating: smallint('rating').notNull(),
    foodRating: smallint('food_rating'),
    serviceRating: smallint('service_rating'),
    comment: text('comment'),
    /** `food_quality` | `wait_time` | `service` | `order_accuracy` | `cleanliness` | `pricing` | `other`. */
    complaintCategory: text('complaint_category'),
    /** True when the row came from a real order, which is the only way in today. */
    isVerifiedPurchase: boolean('is_verified_purchase').notNull().default(true),
    isPublic: boolean('is_public').notNull().default(false),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex('reviews_one_per_order').on(table.orderId),
    index('reviews_branch_recent_idx').on(table.branchId, table.createdAt),
  ],
);

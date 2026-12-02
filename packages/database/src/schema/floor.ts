/**
 * The physical restaurant: opening hours, seating areas, tables, their QR codes, and per-branch
 * settings.
 *
 * A table's QR token is random and stored **hashed**, exactly like an invitation: the printed code
 * cannot be derived from the database, and revoking it means deleting the hash. Resolution therefore
 * goes through `app.table_qr_by_token(text)` (security definer, migration 0004) because the guest is
 * not signed in and no tenant is bound yet.
 */
import { sql } from 'drizzle-orm';
import {
  boolean,
  index,
  integer,
  numeric,
  smallint,
  text,
  time,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';

import { appSchema } from './schema-base';
import { branches, organizations } from './tenancy';
import { menus } from './menus';

export const branchSettings = appSchema.table('branch_settings', {
  id: uuid('id').primaryKey().defaultRandom(),
  organizationId: uuid('organization_id')
    .notNull()
    .references(() => organizations.id, { onDelete: 'cascade' }),
  branchId: uuid('branch_id')
    .notNull()
    .unique()
    .references(() => branches.id, { onDelete: 'cascade' }),
  acceptsDineIn: boolean('accepts_dine_in').notNull().default(true),
  acceptsTakeaway: boolean('accepts_takeaway').notNull().default(true),
  acceptsDelivery: boolean('accepts_delivery').notNull().default(false),
  qrOrderingEnabled: boolean('qr_ordering_enabled').notNull().default(true),
  requireTableSession: boolean('require_table_session').notNull().default(true),
  autoAcceptOrders: boolean('auto_accept_orders').notNull().default(false),
  /** 0.100000 = 10%. Charged on the subtotal unless the branch has no service charge. */
  serviceChargeRate: numeric('service_charge_rate', { precision: 9, scale: 6 })
    .notNull()
    .default('0'),
  serviceChargeTaxable: boolean('service_charge_taxable').notNull().default(true),
  /** The menu this branch serves; null falls back to the restaurant's published menu. */
  menuId: uuid('menu_id').references(() => menus.id, { onDelete: 'set null' }),
  receiptFooter: text('receipt_footer'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export const branchOperatingHours = appSchema.table(
  'branch_operating_hours',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    organizationId: uuid('organization_id')
      .notNull()
      .references(() => organizations.id, { onDelete: 'cascade' }),
    branchId: uuid('branch_id')
      .notNull()
      .references(() => branches.id, { onDelete: 'cascade' }),
    /** 0 = Sunday … 6 = Saturday (matches the organization's `week_starts_on`). */
    dayOfWeek: smallint('day_of_week').notNull(),
    opensAt: time('opens_at'),
    closesAt: time('closes_at'),
    isClosed: boolean('is_closed').notNull().default(false),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex('branch_operating_hours_key').on(table.branchId, table.dayOfWeek),
    index('branch_operating_hours_branch_idx').on(table.branchId),
  ],
);

export const seatingAreas = appSchema.table(
  'seating_areas',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    organizationId: uuid('organization_id')
      .notNull()
      .references(() => organizations.id, { onDelete: 'cascade' }),
    branchId: uuid('branch_id')
      .notNull()
      .references(() => branches.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    sortOrder: integer('sort_order').notNull().default(0),
    isActive: boolean('is_active').notNull().default(true),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
    deletedAt: timestamp('deleted_at', { withTimezone: true }),
  },
  (table) => [
    uniqueIndex('seating_areas_branch_name_key')
      .on(table.branchId, sql`lower(${table.name})`)
      .where(sql`${table.deletedAt} is null`),
    index('seating_areas_branch_idx').on(table.branchId, table.sortOrder),
  ],
);

export const diningTables = appSchema.table(
  'dining_tables',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    organizationId: uuid('organization_id')
      .notNull()
      .references(() => organizations.id, { onDelete: 'cascade' }),
    branchId: uuid('branch_id')
      .notNull()
      .references(() => branches.id, { onDelete: 'cascade' }),
    seatingAreaId: uuid('seating_area_id').references(() => seatingAreas.id, {
      onDelete: 'set null',
    }),
    /** What staff call it: "T4", "Bar 2". */
    name: text('name').notNull(),
    /** Short code for kitchen tickets; unique per branch. */
    code: text('code').notNull(),
    seats: integer('seats').notNull().default(2),
    /** `available` | `occupied` | `reserved` | `inactive`. */
    status: text('status').notNull().default('available'),
    sortOrder: integer('sort_order').notNull().default(0),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
    deletedAt: timestamp('deleted_at', { withTimezone: true }),
  },
  (table) => [
    uniqueIndex('dining_tables_branch_code_key')
      .on(table.branchId, table.code)
      .where(sql`${table.deletedAt} is null`),
    index('dining_tables_branch_idx').on(table.branchId, table.sortOrder),
  ],
);

export const tableQrCodes = appSchema.table(
  'table_qr_codes',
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
      .references(() => diningTables.id, { onDelete: 'cascade' }),
    /** SHA-256 of the printed token. The token itself is never stored. */
    tokenHash: text('token_hash').notNull().unique(),
    label: text('label'),
    /** `active` | `revoked`. Only one active code per table at a time. */
    status: text('status').notNull().default('active'),
    createdBy: uuid('created_by'),
    revokedAt: timestamp('revoked_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('table_qr_codes_table_idx').on(table.tableId, table.status),
    uniqueIndex('table_qr_codes_active_key')
      .on(table.tableId)
      .where(sql`${table.status} = 'active'`),
  ],
);

export const assets = appSchema.table(
  'assets',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    organizationId: uuid('organization_id')
      .notNull()
      .references(() => organizations.id, { onDelete: 'cascade' }),
    /** `product_image` | `logo` | `cover`. */
    kind: text('kind').notNull().default('product_image'),
    mimeType: text('mime_type').notNull(),
    byteSize: integer('byte_size').notNull(),
    /** SHA-256 of the bytes: identical uploads share one file on disk. */
    checksum: text('checksum').notNull(),
    /** Relative path under the upload root; never built from user input. */
    storagePath: text('storage_path').notNull(),
    uploadedBy: uuid('uploaded_by'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('assets_org_idx').on(table.organizationId),
    uniqueIndex('assets_org_checksum_key').on(table.organizationId, table.checksum, table.kind),
  ],
);

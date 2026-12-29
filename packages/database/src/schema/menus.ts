/**
 * Menus, their published versions, and per-branch differences.
 *
 * The unit that guests see is a **published version**: `menu_versions.snapshot` is an immutable JSON
 * document produced at publish time. Nothing reads the live tables to render a menu, which is what
 * makes "what the guest saw last Tuesday" answerable and what stops a half-edited draft from being
 * served.
 *
 * Branch differences are explicit rows (`branch_product_overrides`) instead of copied menus: price,
 * availability and visibility may differ per branch, everything else is shared.
 */
import { sql } from 'drizzle-orm';
import {
  boolean,
  index,
  integer,
  jsonb,
  numeric,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';

import { appSchema } from './schema-base';
import { branches, organizations, restaurants } from './tenancy';
import { products, categories } from './catalog';

export const menus = appSchema.table(
  'menus',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    organizationId: uuid('organization_id')
      .notNull()
      .references(() => organizations.id, { onDelete: 'cascade' }),
    restaurantId: uuid('restaurant_id')
      .notNull()
      .references(() => restaurants.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    description: text('description'),
    /** `draft` while being edited, `published` once a version exists, `archived` when retired. */
    status: text('status').notNull().default('draft'),
    /** The version currently served to guests; null until the first publish. */
    publishedVersionId: uuid('published_version_id'),
    publishedAt: timestamp('published_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
    deletedAt: timestamp('deleted_at', { withTimezone: true }),
  },
  (table) => [
    uniqueIndex('menus_restaurant_name_key')
      .on(table.restaurantId, sql`lower(${table.name})`)
      .where(sql`${table.deletedAt} is null`),
    index('menus_restaurant_idx').on(table.restaurantId),
  ],
);

export const menuCategories = appSchema.table(
  'menu_categories',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    organizationId: uuid('organization_id')
      .notNull()
      .references(() => organizations.id, { onDelete: 'cascade' }),
    menuId: uuid('menu_id')
      .notNull()
      .references(() => menus.id, { onDelete: 'cascade' }),
    categoryId: uuid('category_id')
      .notNull()
      .references(() => categories.id, { onDelete: 'cascade' }),
    sortOrder: integer('sort_order').notNull().default(0),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex('menu_categories_key').on(table.menuId, table.categoryId),
    index('menu_categories_menu_idx').on(table.menuId, table.sortOrder),
  ],
);

export const menuItems = appSchema.table(
  'menu_items',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    organizationId: uuid('organization_id')
      .notNull()
      .references(() => organizations.id, { onDelete: 'cascade' }),
    menuId: uuid('menu_id')
      .notNull()
      .references(() => menus.id, { onDelete: 'cascade' }),
    productId: uuid('product_id')
      .notNull()
      .references(() => products.id, { onDelete: 'cascade' }),
    /** Menu-level price, overriding `products.base_price` for this menu only. */
    priceOverride: numeric('price_override', { precision: 14, scale: 4 }),
    isVisible: boolean('is_visible').notNull().default(true),
    sortOrder: integer('sort_order').notNull().default(0),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex('menu_items_key').on(table.menuId, table.productId),
    index('menu_items_menu_idx').on(table.menuId, table.sortOrder),
  ],
);

export const branchProductOverrides = appSchema.table(
  'branch_product_overrides',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    organizationId: uuid('organization_id')
      .notNull()
      .references(() => organizations.id, { onDelete: 'cascade' }),
    branchId: uuid('branch_id')
      .notNull()
      .references(() => branches.id, { onDelete: 'cascade' }),
    productId: uuid('product_id')
      .notNull()
      .references(() => products.id, { onDelete: 'cascade' }),
    /** Null keeps the menu price. */
    price: numeric('price', { precision: 14, scale: 4 }),
    /** Sold out at this branch right now. */
    isAvailable: boolean('is_available').notNull().default(true),
    /** Hidden from this branch's menu entirely. */
    isVisible: boolean('is_visible').notNull().default(true),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex('branch_product_overrides_key').on(table.branchId, table.productId),
    index('branch_product_overrides_product_idx').on(table.productId),
  ],
);

export const menuVersions = appSchema.table(
  'menu_versions',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    organizationId: uuid('organization_id')
      .notNull()
      .references(() => organizations.id, { onDelete: 'cascade' }),
    menuId: uuid('menu_id')
      .notNull()
      .references(() => menus.id, { onDelete: 'restrict' }),
    /** 1, 2, 3 … per menu. */
    version: integer('version').notNull(),
    /** The frozen menu document, exactly as guests were served it. */
    snapshot: jsonb('snapshot').notNull(),
    note: text('note'),
    publishedBy: uuid('published_by'),
    publishedAt: timestamp('published_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex('menu_versions_key').on(table.menuId, table.version),
    index('menu_versions_menu_idx').on(table.menuId, table.publishedAt),
  ],
);

export const productPriceHistory = appSchema.table(
  'product_price_history',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    organizationId: uuid('organization_id')
      .notNull()
      .references(() => organizations.id, { onDelete: 'cascade' }),
    productId: uuid('product_id')
      .notNull()
      .references(() => products.id, { onDelete: 'cascade' }),
    oldPrice: numeric('old_price', { precision: 14, scale: 4 }),
    newPrice: numeric('new_price', { precision: 14, scale: 4 }).notNull(),
    changedBy: uuid('changed_by'),
    reason: text('reason'),
    changedAt: timestamp('changed_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index('product_price_history_product_idx').on(table.productId, table.changedAt)],
);

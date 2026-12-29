/**
 * Catalogue: what a restaurant sells, what it costs, and how it is modified.
 *
 * Everything here is restaurant-scoped (a brand), not branch-scoped: a menu is written once for the
 * brand and then adjusted per branch through `branchProductOverrides` (see `menus.ts`). That
 * distinction keeps "the burger is 9.50" in one place and makes a per-branch difference an explicit,
 * reviewable row rather than a copied product.
 *
 * Money is `numeric(14,4)` and percentages are `numeric(9,6)` — exact decimals per
 * `docs/engineering/DATABASE_CONVENTIONS.md`, never floats.
 */
import { sql } from 'drizzle-orm';
import {
  boolean,
  index,
  integer,
  numeric,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';

import { appSchema } from './schema-base';
import { restaurants, organizations } from './tenancy';

export const categories = appSchema.table(
  'categories',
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
    /** Menus order categories by this value; ties fall back to name. */
    sortOrder: integer('sort_order').notNull().default(0),
    isActive: boolean('is_active').notNull().default(true),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
    deletedAt: timestamp('deleted_at', { withTimezone: true }),
  },
  (table) => [
    uniqueIndex('categories_restaurant_name_key')
      .on(table.restaurantId, sql`lower(${table.name})`)
      .where(sql`${table.deletedAt} is null`),
    index('categories_restaurant_idx').on(table.restaurantId, table.sortOrder),
  ],
);

export const taxRates = appSchema.table(
  'tax_rates',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    organizationId: uuid('organization_id')
      .notNull()
      .references(() => organizations.id, { onDelete: 'cascade' }),
    /** Null = applies to every restaurant in the organization. */
    restaurantId: uuid('restaurant_id').references(() => restaurants.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    /** 0.160000 = 16%. */
    rate: numeric('rate', { precision: 9, scale: 6 }).notNull(),
    /** Inclusive: price already contains the tax (EU-style menus). */
    isInclusive: boolean('is_inclusive').notNull().default(false),
    isDefault: boolean('is_default').notNull().default(false),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
    deletedAt: timestamp('deleted_at', { withTimezone: true }),
  },
  (table) => [
    uniqueIndex('tax_rates_scope_name_key')
      .on(
        table.organizationId,
        sql`coalesce(${table.restaurantId}, '00000000-0000-0000-0000-000000000000'::uuid)`,
        sql`lower(${table.name})`,
      )
      .where(sql`${table.deletedAt} is null`),
    index('tax_rates_org_idx').on(table.organizationId),
  ],
);

export const products = appSchema.table(
  'products',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    organizationId: uuid('organization_id')
      .notNull()
      .references(() => organizations.id, { onDelete: 'cascade' }),
    restaurantId: uuid('restaurant_id')
      .notNull()
      .references(() => restaurants.id, { onDelete: 'cascade' }),
    categoryId: uuid('category_id')
      .notNull()
      .references(() => categories.id, { onDelete: 'restrict' }),
    name: text('name').notNull(),
    description: text('description'),
    /** Stock-keeping handle; unique per restaurant when present. */
    sku: text('sku'),
    basePrice: numeric('base_price', { precision: 14, scale: 4 }).notNull(),
    taxRateId: uuid('tax_rate_id').references(() => taxRates.id, { onDelete: 'set null' }),
    imageAssetId: uuid('image_asset_id'),
    isActive: boolean('is_active').notNull().default(true),
    isFeatured: boolean('is_featured').notNull().default(false),
    /**
     * Which kind of station cooks this (`hot` | `cold` | `bar` | `dessert` | `pass` | `other`).
     * Routing keys on the kind rather than a station id so a branch can add a second grill without
     * touching the menu.
     */
    stationKind: text('station_kind').notNull().default('hot'),
    sortOrder: integer('sort_order').notNull().default(0),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
    deletedAt: timestamp('deleted_at', { withTimezone: true }),
  },
  (table) => [
    uniqueIndex('products_restaurant_sku_key')
      .on(table.restaurantId, table.sku)
      .where(sql`${table.sku} is not null and ${table.deletedAt} is null`),
    index('products_restaurant_idx').on(table.restaurantId, table.categoryId, table.sortOrder),
    index('products_org_idx').on(table.organizationId),
  ],
);

export const productVariants = appSchema.table(
  'product_variants',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    organizationId: uuid('organization_id')
      .notNull()
      .references(() => organizations.id, { onDelete: 'cascade' }),
    productId: uuid('product_id')
      .notNull()
      .references(() => products.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    /** Absolute price for this variant, not a delta: the menu must not depend on arithmetic. */
    price: numeric('price', { precision: 14, scale: 4 }).notNull(),
    isDefault: boolean('is_default').notNull().default(false),
    sortOrder: integer('sort_order').notNull().default(0),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex('product_variants_name_key').on(table.productId, sql`lower(${table.name})`),
    index('product_variants_product_idx').on(table.productId),
  ],
);

export const modifierGroups = appSchema.table(
  'modifier_groups',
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
    /** 0 = optional group. `maxSelect` bounds how many options one item may take. */
    minSelect: integer('min_select').notNull().default(0),
    maxSelect: integer('max_select').notNull().default(1),
    isRequired: boolean('is_required').notNull().default(false),
    sortOrder: integer('sort_order').notNull().default(0),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
    deletedAt: timestamp('deleted_at', { withTimezone: true }),
  },
  (table) => [
    uniqueIndex('modifier_groups_restaurant_name_key')
      .on(table.restaurantId, sql`lower(${table.name})`)
      .where(sql`${table.deletedAt} is null`),
    index('modifier_groups_restaurant_idx').on(table.restaurantId),
  ],
);

export const modifiers = appSchema.table(
  'modifiers',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    organizationId: uuid('organization_id')
      .notNull()
      .references(() => organizations.id, { onDelete: 'cascade' }),
    groupId: uuid('group_id')
      .notNull()
      .references(() => modifierGroups.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    /** Signed: "Extra cheese" +1.00, "No onions" 0.00, a discount add-on can be negative. */
    priceDelta: numeric('price_delta', { precision: 14, scale: 4 }).notNull().default('0'),
    isActive: boolean('is_active').notNull().default(true),
    sortOrder: integer('sort_order').notNull().default(0),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex('modifiers_group_name_key').on(table.groupId, sql`lower(${table.name})`),
    index('modifiers_group_idx').on(table.groupId, table.sortOrder),
  ],
);

export const productModifierGroups = appSchema.table(
  'product_modifier_groups',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    organizationId: uuid('organization_id')
      .notNull()
      .references(() => organizations.id, { onDelete: 'cascade' }),
    productId: uuid('product_id')
      .notNull()
      .references(() => products.id, { onDelete: 'cascade' }),
    groupId: uuid('group_id')
      .notNull()
      .references(() => modifierGroups.id, { onDelete: 'cascade' }),
    sortOrder: integer('sort_order').notNull().default(0),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex('product_modifier_groups_key').on(table.productId, table.groupId),
    index('product_modifier_groups_product_idx').on(table.productId),
  ],
);

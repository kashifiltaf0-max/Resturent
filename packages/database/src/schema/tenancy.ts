/**
 * Tenancy: organization → restaurant → branch.
 *
 * `organizations` is the billing and isolation boundary (the tenant). A `restaurant` is a brand the
 * organization operates; a `branch` is a physical location of that brand. This three-level shape is
 * what lets one owner run two brands, each with several sites, without those sites seeing each other.
 */
import { sql } from 'drizzle-orm';
import {
  boolean,
  date,
  index,
  integer,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';

import { appSchema } from './schema-base';

export const organizations = appSchema.table(
  'organizations',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    name: text('name').notNull(),
    /** URL-safe, unique across the platform; the tenant's public handle. */
    slug: text('slug').notNull(),
    status: text('status').notNull().default('active'),
    baseCurrency: text('base_currency').notNull().default('USD'),
    defaultTimezone: text('default_timezone').notNull().default('UTC'),
    createdBy: uuid('created_by'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
    deletedAt: timestamp('deleted_at', { withTimezone: true }),
  },
  (table) => [
    uniqueIndex('organizations_slug_key')
      .on(sql`lower(${table.slug})`)
      .where(sql`${table.deletedAt} is null`),
  ],
);

export const organizationSettings = appSchema.table('organization_settings', {
  id: uuid('id').primaryKey().defaultRandom(),
  organizationId: uuid('organization_id')
    .notNull()
    .unique()
    .references(() => organizations.id, { onDelete: 'cascade' }),
  brandName: text('brand_name'),
  supportEmail: text('support_email'),
  supportPhone: text('support_phone'),
  websiteUrl: text('website_url'),
  currency: text('currency').notNull().default('USD'),
  timezone: text('timezone').notNull().default('UTC'),
  locale: text('locale').notNull().default('en'),
  weekStartsOn: integer('week_starts_on').notNull().default(1),
  requireMfa: boolean('require_mfa').notNull().default(false),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export const restaurants = appSchema.table(
  'restaurants',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    organizationId: uuid('organization_id')
      .notNull()
      .references(() => organizations.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    slug: text('slug').notNull(),
    cuisine: text('cuisine'),
    description: text('description'),
    /** Guest-facing contact details, shown on the digital menu. */
    phone: text('phone'),
    email: text('email'),
    websiteUrl: text('website_url'),
    logoAssetId: uuid('logo_asset_id'),
    coverAssetId: uuid('cover_asset_id'),
    status: text('status').notNull().default('active'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
    deletedAt: timestamp('deleted_at', { withTimezone: true }),
  },
  (table) => [
    uniqueIndex('restaurants_org_slug_key')
      .on(table.organizationId, sql`lower(${table.slug})`)
      .where(sql`${table.deletedAt} is null`),
    index('restaurants_org_idx').on(table.organizationId),
  ],
);

export const branches = appSchema.table(
  'branches',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    organizationId: uuid('organization_id')
      .notNull()
      .references(() => organizations.id, { onDelete: 'cascade' }),
    restaurantId: uuid('restaurant_id')
      .notNull()
      .references(() => restaurants.id, { onDelete: 'restrict' }),
    name: text('name').notNull(),
    /** Short code used on receipts and kitchen tickets; unique per organization. */
    code: text('code').notNull(),
    addressLine1: text('address_line1'),
    addressLine2: text('address_line2'),
    city: text('city'),
    countryCode: text('country_code'),
    timezone: text('timezone').notNull().default('UTC'),
    phone: text('phone'),
    status: text('status').notNull().default('active'),
    openedOn: date('opened_on'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
    deletedAt: timestamp('deleted_at', { withTimezone: true }),
  },
  (table) => [
    uniqueIndex('branches_org_code_key')
      .on(table.organizationId, table.code)
      .where(sql`${table.deletedAt} is null`),
    index('branches_restaurant_idx').on(table.restaurantId),
  ],
);

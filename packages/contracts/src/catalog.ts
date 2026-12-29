/**
 * M2 contracts: restaurant profile, branch settings, floor, catalogue and menus.
 *
 * Money crosses the wire as a **decimal string** (`"12.5000"`), not a number: `numeric(14,4)` in
 * PostgreSQL has exact semantics and JSON numbers do not. Clients format it for display and send it
 * back unchanged; every calculation that matters (price preview, publish validation) happens on the
 * server.
 */
import { type Static, Type } from '@sinclair/typebox';

import { Timestamp, Uuid } from './common';

/* ------------------------------------------------------------------------------------------------
 * Primitives
 * ---------------------------------------------------------------------------------------------- */

/** `1200`, `12.5`, `12.50`, `0.0001` — up to four decimals, never negative. */
export const Money = Type.String({
  pattern: '^-?\\d{1,10}(\\.\\d{1,4})?$',
  description:
    'Exact decimal amount as a string. Format for display; do not do arithmetic on it in the client.',
});
export type Money = Static<typeof Money>;

/** `0.160000` = 16%. */
export const Rate = Type.String({
  pattern: '^\\d{1,3}(\\.\\d{1,6})?$',
  description: 'Decimal rate as a string: 0.07 = 7%.',
});
export type Rate = Static<typeof Rate>;

const Time = Type.String({ pattern: '^([01]\\d|2[0-3]):[0-5]\\d$', description: '24-hour HH:MM.' });

export const CategorySchema = Type.Object({
  id: Uuid,
  restaurantId: Uuid,
  name: Type.String(),
  description: Type.Union([Type.String(), Type.Null()]),
  sortOrder: Type.Integer(),
  isActive: Type.Boolean(),
  productCount: Type.Integer({ description: 'Products currently filed under this category.' }),
  createdAt: Timestamp,
  updatedAt: Timestamp,
});
export type Category = Static<typeof CategorySchema>;

export const CreateCategoryRequestSchema = Type.Object({
  name: Type.String({ minLength: 1, maxLength: 80 }),
  description: Type.Optional(Type.Union([Type.String({ maxLength: 400 }), Type.Null()])),
  sortOrder: Type.Optional(Type.Integer({ minimum: 0, maximum: 9999 })),
  isActive: Type.Optional(Type.Boolean()),
});
export type CreateCategoryRequest = Static<typeof CreateCategoryRequestSchema>;

export const UpdateCategoryRequestSchema = Type.Partial(CreateCategoryRequestSchema);
export type UpdateCategoryRequest = Static<typeof UpdateCategoryRequestSchema>;

/* ------------------------------------------------------------------------------------------------
 * Tax rates
 * ---------------------------------------------------------------------------------------------- */

export const TaxRateSchema = Type.Object({
  id: Uuid,
  restaurantId: Type.Union([Uuid, Type.Null()]),
  name: Type.String(),
  rate: Rate,
  isInclusive: Type.Boolean(),
  isDefault: Type.Boolean(),
});
export type TaxRate = Static<typeof TaxRateSchema>;

export const CreateTaxRateRequestSchema = Type.Object({
  name: Type.String({ minLength: 1, maxLength: 60 }),
  rate: Rate,
  isInclusive: Type.Optional(Type.Boolean()),
  isDefault: Type.Optional(Type.Boolean()),
});
export type CreateTaxRateRequest = Static<typeof CreateTaxRateRequestSchema>;

export const UpdateTaxRateRequestSchema = Type.Partial(CreateTaxRateRequestSchema);
export type UpdateTaxRateRequest = Static<typeof UpdateTaxRateRequestSchema>;

/* ------------------------------------------------------------------------------------------------
 * Products, variants and modifiers
 * ---------------------------------------------------------------------------------------------- */

export const ProductVariantSchema = Type.Object({
  id: Uuid,
  name: Type.String(),
  price: Money,
  isDefault: Type.Boolean(),
  sortOrder: Type.Integer(),
});
export type ProductVariant = Static<typeof ProductVariantSchema>;

export const ModifierSchema = Type.Object({
  id: Uuid,
  groupId: Uuid,
  name: Type.String(),
  priceDelta: Money,
  isActive: Type.Boolean(),
  sortOrder: Type.Integer(),
});
export type Modifier = Static<typeof ModifierSchema>;

export const ModifierGroupSchema = Type.Object({
  id: Uuid,
  restaurantId: Uuid,
  name: Type.String(),
  description: Type.Union([Type.String(), Type.Null()]),
  minSelect: Type.Integer(),
  maxSelect: Type.Integer(),
  isRequired: Type.Boolean(),
  sortOrder: Type.Integer(),
  modifiers: Type.Array(ModifierSchema),
});
export type ModifierGroup = Static<typeof ModifierGroupSchema>;

/**
 * Where a dish is cooked. Routing keys on this rather than on a station id so a product stays valid
 * when a branch renames or replaces its stations, and so the menu can be copied to a new branch.
 */
export const ProductStationKindSchema = Type.Union([
  Type.Literal('hot'),
  Type.Literal('cold'),
  Type.Literal('bar'),
  Type.Literal('dessert'),
  Type.Literal('pass'),
  Type.Literal('other'),
]);
export type ProductStationKind = Static<typeof ProductStationKindSchema>;

export const ProductSummarySchema = Type.Object({
  id: Uuid,
  restaurantId: Uuid,
  categoryId: Uuid,
  categoryName: Type.String(),
  name: Type.String(),
  sku: Type.Union([Type.String(), Type.Null()]),
  basePrice: Money,
  taxRateId: Type.Union([Uuid, Type.Null()]),
  imageUrl: Type.Union([Type.String(), Type.Null()]),
  isActive: Type.Boolean(),
  isFeatured: Type.Boolean(),
  sortOrder: Type.Integer(),
  stationKind: ProductStationKindSchema,
  variantCount: Type.Integer(),
});
export type ProductSummary = Static<typeof ProductSummarySchema>;

export const ProductSchema = Type.Composite([
  ProductSummarySchema,
  Type.Object({
    description: Type.Union([Type.String(), Type.Null()]),
    variants: Type.Array(ProductVariantSchema),
    modifierGroups: Type.Array(ModifierGroupSchema),
    createdAt: Timestamp,
    updatedAt: Timestamp,
  }),
]);
export type Product = Static<typeof ProductSchema>;

export const ProductListResponseSchema = Type.Object({
  data: Type.Array(ProductSummarySchema),
});
export type ProductListResponse = Static<typeof ProductListResponseSchema>;

/**
 * One row per price change, oldest last.
 *
 * The table is append-only in the database, so this endpoint can only ever report what happened: it is
 * the answer to "why is this dish 12.00 when the menu says 10.50?".
 */
export const ProductPriceHistoryEntrySchema = Type.Object({
  id: Uuid,
  oldPrice: Type.Union([Money, Type.Null()]),
  newPrice: Money,
  reason: Type.Union([Type.String(), Type.Null()]),
  changedBy: Type.Union([Uuid, Type.Null()]),
  changedAt: Timestamp,
});
export type ProductPriceHistoryEntry = Static<typeof ProductPriceHistoryEntrySchema>;

export const ProductPriceHistoryResponseSchema = Type.Object({
  data: Type.Array(ProductPriceHistoryEntrySchema),
});
export type ProductPriceHistoryResponse = Static<typeof ProductPriceHistoryResponseSchema>;

const VariantInput = Type.Object({
  name: Type.String({ minLength: 1, maxLength: 60 }),
  price: Money,
  isDefault: Type.Optional(Type.Boolean()),
});

export const CreateProductRequestSchema = Type.Object({
  categoryId: Uuid,
  name: Type.String({ minLength: 1, maxLength: 120 }),
  description: Type.Optional(Type.Union([Type.String({ maxLength: 2000 }), Type.Null()])),
  sku: Type.Optional(Type.Union([Type.String({ maxLength: 40 }), Type.Null()])),
  basePrice: Money,
  taxRateId: Type.Optional(Type.Union([Uuid, Type.Null()])),
  isActive: Type.Optional(Type.Boolean()),
  isFeatured: Type.Optional(Type.Boolean()),
  sortOrder: Type.Optional(Type.Integer({ minimum: 0, maximum: 9999 })),
  variants: Type.Optional(Type.Array(VariantInput, { maxItems: 20 })),
  modifierGroupIds: Type.Optional(Type.Array(Uuid, { maxItems: 20 })),
  /** Which station cooks it. Defaults to `hot`, the station every kitchen has. */
  stationKind: Type.Optional(ProductStationKindSchema),
});
export type CreateProductRequest = Static<typeof CreateProductRequestSchema>;

/** Update accepts everything creation does, plus attaching an uploaded image. */
export const UpdateProductRequestSchema = Type.Intersect([
  Type.Partial(CreateProductRequestSchema),
  Type.Object({ imageAssetId: Type.Optional(Type.Union([Uuid, Type.Null()])) }),
]);
export type UpdateProductRequest = Static<typeof UpdateProductRequestSchema>;

export const CreateModifierGroupRequestSchema = Type.Object({
  name: Type.String({ minLength: 1, maxLength: 80 }),
  description: Type.Optional(Type.Union([Type.String({ maxLength: 400 }), Type.Null()])),
  minSelect: Type.Optional(Type.Integer({ minimum: 0, maximum: 20 })),
  maxSelect: Type.Optional(Type.Integer({ minimum: 1, maximum: 20 })),
  isRequired: Type.Optional(Type.Boolean()),
  sortOrder: Type.Optional(Type.Integer({ minimum: 0, maximum: 9999 })),
});
export type CreateModifierGroupRequest = Static<typeof CreateModifierGroupRequestSchema>;

export const UpdateModifierGroupRequestSchema = Type.Partial(CreateModifierGroupRequestSchema);
export type UpdateModifierGroupRequest = Static<typeof UpdateModifierGroupRequestSchema>;

export const UpsertModifierRequestSchema = Type.Object({
  name: Type.String({ minLength: 1, maxLength: 80 }),
  priceDelta: Money,
  isActive: Type.Optional(Type.Boolean()),
  sortOrder: Type.Optional(Type.Integer({ minimum: 0, maximum: 9999 })),
});
export type UpsertModifierRequest = Static<typeof UpsertModifierRequestSchema>;

/** Replaces a product's modifier groups in one call — the editor works on the whole set. */
export const SetProductModifierGroupsRequestSchema = Type.Object({
  groupIds: Type.Array(Uuid, { maxItems: 20 }),
});
export type SetProductModifierGroupsRequest = Static<typeof SetProductModifierGroupsRequestSchema>;

/* ------------------------------------------------------------------------------------------------
 * Menus
 * ---------------------------------------------------------------------------------------------- */

export const MenuStatusSchema = Type.Union([
  Type.Literal('draft'),
  Type.Literal('published'),
  Type.Literal('archived'),
]);
export type MenuStatus = Static<typeof MenuStatusSchema>;

export const MenuSummarySchema = Type.Object({
  id: Uuid,
  restaurantId: Uuid,
  name: Type.String(),
  description: Type.Union([Type.String(), Type.Null()]),
  status: MenuStatusSchema,
  publishedVersion: Type.Union([Type.Integer(), Type.Null()]),
  publishedAt: Type.Union([Timestamp, Type.Null()]),
  itemCount: Type.Integer(),
  updatedAt: Timestamp,
});
export type MenuSummary = Static<typeof MenuSummarySchema>;

export const MenuListResponseSchema = Type.Object({ data: Type.Array(MenuSummarySchema) });
export type MenuListResponse = Static<typeof MenuListResponseSchema>;

export const MenuItemSchema = Type.Object({
  id: Uuid,
  productId: Uuid,
  categoryId: Uuid,
  name: Type.String(),
  description: Type.Union([Type.String(), Type.Null()]),
  /** Price this menu charges: the override when set, otherwise the product's base price. */
  price: Money,
  basePrice: Money,
  priceOverride: Type.Union([Money, Type.Null()]),
  isVisible: Type.Boolean(),
  isActive: Type.Boolean(),
  isFeatured: Type.Boolean(),
  sortOrder: Type.Integer(),
  imageUrl: Type.Union([Type.String(), Type.Null()]),
  variants: Type.Array(ProductVariantSchema),
  modifierGroups: Type.Array(ModifierGroupSchema),
});
export type MenuItem = Static<typeof MenuItemSchema>;

export const MenuCategorySchema = Type.Object({
  categoryId: Uuid,
  name: Type.String(),
  description: Type.Union([Type.String(), Type.Null()]),
  sortOrder: Type.Integer(),
  items: Type.Array(MenuItemSchema),
});
export type MenuCategory = Static<typeof MenuCategorySchema>;

export const MenuDetailSchema = Type.Object({
  id: Uuid,
  restaurantId: Uuid,
  restaurantName: Type.String(),
  name: Type.String(),
  description: Type.Union([Type.String(), Type.Null()]),
  status: MenuStatusSchema,
  publishedVersion: Type.Union([Type.Integer(), Type.Null()]),
  publishedAt: Type.Union([Timestamp, Type.Null()]),
  categories: Type.Array(MenuCategorySchema),
  updatedAt: Timestamp,
});
export type MenuDetail = Static<typeof MenuDetailSchema>;

export const CreateMenuRequestSchema = Type.Object({
  name: Type.String({ minLength: 1, maxLength: 80 }),
  description: Type.Optional(Type.Union([Type.String({ maxLength: 400 }), Type.Null()])),
});
export type CreateMenuRequest = Static<typeof CreateMenuRequestSchema>;

export const UpdateMenuRequestSchema = Type.Object({
  name: Type.Optional(Type.String({ minLength: 1, maxLength: 80 })),
  description: Type.Optional(Type.Union([Type.String({ maxLength: 400 }), Type.Null()])),
  status: Type.Optional(Type.Union([Type.Literal('draft'), Type.Literal('archived')])),
});
export type UpdateMenuRequest = Static<typeof UpdateMenuRequestSchema>;

/** Orders the sections of a menu; ids absent from the list keep their relative order at the end. */
export const SetMenuCategoriesRequestSchema = Type.Object({
  categoryIds: Type.Array(Uuid, { maxItems: 200 }),
});
export type SetMenuCategoriesRequest = Static<typeof SetMenuCategoriesRequestSchema>;

export const MenuItemPatchSchema = Type.Object({
  priceOverride: Type.Optional(Type.Union([Money, Type.Null()])),
  isVisible: Type.Optional(Type.Boolean()),
  sortOrder: Type.Optional(Type.Integer({ minimum: 0, maximum: 9999 })),
});
export type MenuItemPatch = Static<typeof MenuItemPatchSchema>;

export const AddMenuItemsRequestSchema = Type.Object({
  productIds: Type.Array(Uuid, { minItems: 1, maxItems: 100 }),
});
export type AddMenuItemsRequest = Static<typeof AddMenuItemsRequestSchema>;

export const PublishMenuRequestSchema = Type.Object({
  note: Type.Optional(Type.String({ maxLength: 200 })),
});
export type PublishMenuRequest = Static<typeof PublishMenuRequestSchema>;

export const PublishMenuResponseSchema = Type.Object({
  menuId: Uuid,
  version: Type.Integer(),
  versionId: Uuid,
  publishedAt: Timestamp,
  itemCount: Type.Integer(),
  categoryCount: Type.Integer(),
});
export type PublishMenuResponse = Static<typeof PublishMenuResponseSchema>;

export const MenuVersionSummarySchema = Type.Object({
  id: Uuid,
  version: Type.Integer(),
  note: Type.Union([Type.String(), Type.Null()]),
  publishedAt: Timestamp,
  itemCount: Type.Integer(),
});
export type MenuVersionSummary = Static<typeof MenuVersionSummarySchema>;

export const MenuVersionListResponseSchema = Type.Object({
  data: Type.Array(MenuVersionSummarySchema),
});
export type MenuVersionListResponse = Static<typeof MenuVersionListResponseSchema>;

export const MenuVersionDetailSchema = Type.Composite([
  MenuVersionSummarySchema,
  Type.Object({
    snapshot: Type.Unknown({ description: 'Frozen menu document as guests saw it.' }),
  }),
]);
export type MenuVersionDetail = Static<typeof MenuVersionDetailSchema>;

/* ------------------------------------------------------------------------------------------------
 * Pricing
 * ---------------------------------------------------------------------------------------------- */

export const PricePreviewLineSchema = Type.Object({
  productId: Uuid,
  variantId: Type.Union([Uuid, Type.Null()]),
  name: Type.String(),
  unitPrice: Money,
  quantity: Type.Integer(),
  lineTotal: Money,
  modifiers: Type.Array(Type.Object({ id: Uuid, name: Type.String(), priceDelta: Money })),
});
export type PricePreviewLine = Static<typeof PricePreviewLineSchema>;

export const PricePreviewRequestSchema = Type.Object({
  branchId: Type.Optional(Type.Union([Uuid, Type.Null()])),
  lines: Type.Array(
    Type.Object({
      productId: Uuid,
      variantId: Type.Optional(Type.Union([Uuid, Type.Null()])),
      modifierIds: Type.Optional(Type.Array(Uuid, { maxItems: 20 })),
      quantity: Type.Integer({ minimum: 1, maximum: 99 }),
    }),
    { minItems: 1, maxItems: 50 },
  ),
});
export type PricePreviewRequest = Static<typeof PricePreviewRequestSchema>;

export const PricePreviewResponseSchema = Type.Object({
  currency: Type.String(),
  lines: Type.Array(PricePreviewLineSchema),
  subtotal: Money,
  serviceCharge: Money,
  tax: Money,
  total: Money,
  taxRateName: Type.Union([Type.String(), Type.Null()]),
  taxRate: Rate,
  serviceChargeRate: Rate,
});
export type PricePreviewResponse = Static<typeof PricePreviewResponseSchema>;

/* ------------------------------------------------------------------------------------------------
 * Branch settings, opening hours, floor
 * ---------------------------------------------------------------------------------------------- */

export const BranchSettingsSchema = Type.Object({
  branchId: Uuid,
  /** IANA zone the branch's hours are evaluated in. Stored on the branch, not on its settings row. */
  timezone: Type.String(),
  acceptsDineIn: Type.Boolean(),
  acceptsTakeaway: Type.Boolean(),
  acceptsDelivery: Type.Boolean(),
  qrOrderingEnabled: Type.Boolean(),
  requireTableSession: Type.Boolean(),
  autoAcceptOrders: Type.Boolean(),
  serviceChargeRate: Rate,
  serviceChargeTaxable: Type.Boolean(),
  menuId: Type.Union([Uuid, Type.Null()]),
  receiptFooter: Type.Union([Type.String(), Type.Null()]),
  updatedAt: Timestamp,
});
export type BranchSettings = Static<typeof BranchSettingsSchema>;

export const UpdateBranchSettingsRequestSchema = Type.Object({
  timezone: Type.Optional(Type.String({ minLength: 1, maxLength: 60 })),
  acceptsDineIn: Type.Optional(Type.Boolean()),
  acceptsTakeaway: Type.Optional(Type.Boolean()),
  acceptsDelivery: Type.Optional(Type.Boolean()),
  qrOrderingEnabled: Type.Optional(Type.Boolean()),
  requireTableSession: Type.Optional(Type.Boolean()),
  autoAcceptOrders: Type.Optional(Type.Boolean()),
  serviceChargeRate: Type.Optional(Rate),
  serviceChargeTaxable: Type.Optional(Type.Boolean()),
  menuId: Type.Optional(Type.Union([Uuid, Type.Null()])),
  receiptFooter: Type.Optional(Type.Union([Type.String({ maxLength: 400 }), Type.Null()])),
});
export type UpdateBranchSettingsRequest = Static<typeof UpdateBranchSettingsRequestSchema>;

export const OperatingHoursDaySchema = Type.Object({
  dayOfWeek: Type.Integer({ minimum: 0, maximum: 6 }),
  isClosed: Type.Boolean(),
  opensAt: Type.Union([Time, Type.Null()]),
  closesAt: Type.Union([Time, Type.Null()]),
});
export type OperatingHoursDay = Static<typeof OperatingHoursDaySchema>;

export const OperatingHoursResponseSchema = Type.Object({
  branchId: Uuid,
  timezone: Type.String(),
  days: Type.Array(OperatingHoursDaySchema),
  /** Open right now, evaluated in the branch timezone. */
  isOpenNow: Type.Boolean(),
});
export type OperatingHoursResponse = Static<typeof OperatingHoursResponseSchema>;

export const UpdateOperatingHoursRequestSchema = Type.Object({
  days: Type.Array(OperatingHoursDaySchema, { minItems: 7, maxItems: 7 }),
});
export type UpdateOperatingHoursRequest = Static<typeof UpdateOperatingHoursRequestSchema>;

export const SeatingAreaSchema = Type.Object({
  id: Uuid,
  branchId: Uuid,
  name: Type.String(),
  sortOrder: Type.Integer(),
  isActive: Type.Boolean(),
  tableCount: Type.Integer(),
});
export type SeatingArea = Static<typeof SeatingAreaSchema>;

export const CreateSeatingAreaRequestSchema = Type.Object({
  name: Type.String({ minLength: 1, maxLength: 60 }),
  sortOrder: Type.Optional(Type.Integer({ minimum: 0, maximum: 9999 })),
  isActive: Type.Optional(Type.Boolean()),
});
export type CreateSeatingAreaRequest = Static<typeof CreateSeatingAreaRequestSchema>;

export const DiningTableSchema = Type.Object({
  id: Uuid,
  branchId: Uuid,
  seatingAreaId: Type.Union([Uuid, Type.Null()]),
  seatingAreaName: Type.Union([Type.String(), Type.Null()]),
  name: Type.String(),
  code: Type.String(),
  seats: Type.Integer(),
  status: Type.String(),
  sortOrder: Type.Integer(),
  qrCodeId: Type.Union([Uuid, Type.Null()]),
});
export type DiningTable = Static<typeof DiningTableSchema>;

export const FloorPlanSchema = Type.Object({
  branchId: Uuid,
  areas: Type.Array(SeatingAreaSchema),
  tables: Type.Array(DiningTableSchema),
});
export type FloorPlan = Static<typeof FloorPlanSchema>;

export const CreateDiningTableRequestSchema = Type.Object({
  name: Type.String({ minLength: 1, maxLength: 40 }),
  code: Type.String({ minLength: 1, maxLength: 12, pattern: '^[A-Za-z0-9-]+$' }),
  seats: Type.Optional(Type.Integer({ minimum: 1, maximum: 40 })),
  seatingAreaId: Type.Optional(Type.Union([Uuid, Type.Null()])),
  sortOrder: Type.Optional(Type.Integer({ minimum: 0, maximum: 9999 })),
});
export type CreateDiningTableRequest = Static<typeof CreateDiningTableRequestSchema>;

export const UpdateDiningTableRequestSchema = Type.Object({
  name: Type.Optional(Type.String({ minLength: 1, maxLength: 40 })),
  seats: Type.Optional(Type.Integer({ minimum: 1, maximum: 40 })),
  seatingAreaId: Type.Optional(Type.Union([Uuid, Type.Null()])),
  status: Type.Optional(
    Type.Union([
      Type.Literal('available'),
      Type.Literal('occupied'),
      Type.Literal('reserved'),
      Type.Literal('inactive'),
    ]),
  ),
  sortOrder: Type.Optional(Type.Integer({ minimum: 0, maximum: 9999 })),
});
export type UpdateDiningTableRequest = Static<typeof UpdateDiningTableRequestSchema>;

export const QrCodeSchema = Type.Object({
  id: Uuid,
  tableId: Uuid,
  tableName: Type.String(),
  tableCode: Type.String(),
  label: Type.Union([Type.String(), Type.Null()]),
  status: Type.String(),
  createdAt: Timestamp,
  /** Returned once, when the code is generated. The token is not stored and cannot be recovered. */
  url: Type.String(),
  svg: Type.Optional(Type.String({ description: 'QR code as an inline SVG document.' })),
});
export type QrCode = Static<typeof QrCodeSchema>;

export const QrCodeListResponseSchema = Type.Object({
  data: Type.Array(Type.Omit(QrCodeSchema, ['svg'])),
});
export type QrCodeListResponse = Static<typeof QrCodeListResponseSchema>;

/* ------------------------------------------------------------------------------------------------
 * Public guest surface
 * ---------------------------------------------------------------------------------------------- */

export const PublicMenuItemSchema = Type.Object({
  id: Uuid,
  name: Type.String(),
  description: Type.Union([Type.String(), Type.Null()]),
  price: Money,
  isAvailable: Type.Boolean(),
  imageUrl: Type.Union([Type.String(), Type.Null()]),
  variants: Type.Array(
    Type.Object({ id: Uuid, name: Type.String(), price: Money, isDefault: Type.Boolean() }),
  ),
  modifierGroups: Type.Array(
    Type.Object({
      id: Uuid,
      name: Type.String(),
      minSelect: Type.Integer(),
      maxSelect: Type.Integer(),
      isRequired: Type.Boolean(),
      modifiers: Type.Array(Type.Object({ id: Uuid, name: Type.String(), priceDelta: Money })),
    }),
  ),
});
export type PublicMenuItem = Static<typeof PublicMenuItemSchema>;

export const PublicMenuSchema = Type.Object({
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
    isOpenNow: Type.Boolean(),
  }),
  table: Type.Union([
    Type.Object({ id: Uuid, name: Type.String(), code: Type.String() }),
    Type.Null(),
  ]),
  menu: Type.Object({
    id: Uuid,
    name: Type.String(),
    version: Type.Integer(),
    publishedAt: Timestamp,
  }),
  currency: Type.String(),
  categories: Type.Array(
    Type.Object({
      id: Uuid,
      name: Type.String(),
      description: Type.Union([Type.String(), Type.Null()]),
      items: Type.Array(PublicMenuItemSchema),
    }),
  ),
});
export type PublicMenu = Static<typeof PublicMenuSchema>;

export const TableScanSchema = Type.Object({
  qrCodeId: Uuid,
  restaurant: Type.Object({ id: Uuid, name: Type.String(), slug: Type.String() }),
  branch: Type.Object({
    id: Uuid,
    name: Type.String(),
    city: Type.Union([Type.String(), Type.Null()]),
  }),
  table: Type.Object({ id: Uuid, name: Type.String(), code: Type.String(), seats: Type.Integer() }),
});
export type TableScan = Static<typeof TableScanSchema>;

/* ------------------------------------------------------------------------------------------------
 * Restaurant profile + assets
 * ---------------------------------------------------------------------------------------------- */

export const RestaurantProfileSchema = Type.Object({
  id: Uuid,
  organizationId: Uuid,
  name: Type.String(),
  slug: Type.String(),
  cuisine: Type.Union([Type.String(), Type.Null()]),
  description: Type.Union([Type.String(), Type.Null()]),
  phone: Type.Union([Type.String(), Type.Null()]),
  email: Type.Union([Type.String(), Type.Null()]),
  websiteUrl: Type.Union([Type.String(), Type.Null()]),
  logoUrl: Type.Union([Type.String(), Type.Null()]),
  coverUrl: Type.Union([Type.String(), Type.Null()]),
  status: Type.String(),
  branchCount: Type.Integer(),
  createdAt: Timestamp,
  updatedAt: Timestamp,
});
export type RestaurantProfile = Static<typeof RestaurantProfileSchema>;

export const UpdateRestaurantProfileRequestSchema = Type.Object({
  name: Type.Optional(Type.String({ minLength: 1, maxLength: 120 })),
  cuisine: Type.Optional(Type.Union([Type.String({ maxLength: 60 }), Type.Null()])),
  description: Type.Optional(Type.Union([Type.String({ maxLength: 2000 }), Type.Null()])),
  phone: Type.Optional(Type.Union([Type.String({ maxLength: 40 }), Type.Null()])),
  email: Type.Optional(Type.Union([Type.String({ format: 'email', maxLength: 254 }), Type.Null()])),
  websiteUrl: Type.Optional(Type.Union([Type.String({ maxLength: 200 }), Type.Null()])),
  logoAssetId: Type.Optional(Type.Union([Uuid, Type.Null()])),
  coverAssetId: Type.Optional(Type.Union([Uuid, Type.Null()])),
});
export type UpdateRestaurantProfileRequest = Static<typeof UpdateRestaurantProfileRequestSchema>;

export const AssetSchema = Type.Object({
  id: Uuid,
  kind: Type.String(),
  mimeType: Type.String(),
  byteSize: Type.Integer(),
  url: Type.String(),
  createdAt: Timestamp,
});
export type Asset = Static<typeof AssetSchema>;

export const AssetUploadRequestSchema = Type.Object({
  kind: Type.Optional(
    Type.Union([Type.Literal('product_image'), Type.Literal('logo'), Type.Literal('cover')]),
  ),
});
export type AssetUploadRequest = Static<typeof AssetUploadRequestSchema>;

/* ------------------------------------------------------------------------------------------------
 * Lists
 * ---------------------------------------------------------------------------------------------- */

export const CategoryListResponseSchema = Type.Object({ data: Type.Array(CategorySchema) });
export type CategoryListResponse = Static<typeof CategoryListResponseSchema>;

export const TaxRateListResponseSchema = Type.Object({ data: Type.Array(TaxRateSchema) });
export type TaxRateListResponse = Static<typeof TaxRateListResponseSchema>;

export const ModifierGroupListResponseSchema = Type.Object({
  data: Type.Array(ModifierGroupSchema),
});
export type ModifierGroupListResponse = Static<typeof ModifierGroupListResponseSchema>;

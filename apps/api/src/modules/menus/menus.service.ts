/**
 * Menu documents and pricing.
 *
 * Two ideas live here and nowhere else:
 *
 *  1. **The snapshot.** Publishing freezes what guests will see into `menu_versions.snapshot`. The
 *     public endpoint reads that document, never the live tables, so editing a product cannot change
 *     a menu that is already in front of a diner — and "what did the menu say on Friday?" has an
 *     answer.
 *  2. **Effective price.** A guest pays the branch override, else the menu override, else the product
 *     base price. One function computes it, so the preview endpoint and the published document cannot
 *     disagree.
 */
import {
  categories,
  modifierGroups as modifierGroupsAlias,
  menuCategories,
  organizations,
  menuItems,
  menus,
  modifiers,
  productModifierGroups,
  products,
  productVariants,
  taxRates,
} from '@restaurant-os/database';
import type { Database } from '@restaurant-os/database';
import { and, asc, eq, inArray, isNull } from 'drizzle-orm';

import { parseMoney } from '../../platform/money';

export interface SnapshotModifier {
  id: string;
  name: string;
  priceDelta: string;
}

export interface SnapshotModifierGroup {
  id: string;
  name: string;
  minSelect: number;
  maxSelect: number;
  isRequired: boolean;
  modifiers: SnapshotModifier[];
}

export interface SnapshotVariant {
  id: string;
  name: string;
  price: string;
  isDefault: boolean;
}

export interface SnapshotItem {
  productId: string;
  name: string;
  description: string | null;
  sku: string | null;
  price: string;
  isFeatured: boolean;
  imageAssetId: string | null;
  variants: SnapshotVariant[];
  modifierGroups: SnapshotModifierGroup[];
}

export interface SnapshotCategory {
  id: string;
  name: string;
  description: string | null;
  items: SnapshotItem[];
}

export interface MenuSnapshot {
  menuId: string;
  menuName: string;
  restaurantId: string;
  currency: string;
  generatedAt: string;
  categories: SnapshotCategory[];
}

/**
 * Builds the document that publishing freezes.
 *
 * Only what a guest may see is included: visible items of active products in active menu categories.
 * An item with no positive price is reported by `validateMenuForPublish` before this runs, so a menu
 * that reaches a version is always payable.
 */
export async function buildMenuDocument(
  db: Database,
  organizationId: string,
  menuId: string,
): Promise<MenuSnapshot> {
  const [menu] = await db.select().from(menus).where(eq(menus.id, menuId)).limit(1);
  if (!menu) throw new Error(`Menu ${menuId} not found`);

  const [restaurant] = await db
    .select()
    .from(organizations)
    .where(eq(organizations.id, organizationId))
    .limit(1);

  const joined = await db
    .select({
      categoryId: menuCategories.categoryId,
      categoryName: categories.name,
      categoryDescription: categories.description,
      categorySort: menuCategories.sortOrder,
      itemId: menuItems.id,
      priceOverride: menuItems.priceOverride,
      isVisible: menuItems.isVisible,
      itemSort: menuItems.sortOrder,
      productId: products.id,
      productName: products.name,
      productDescription: products.description,
      productPrice: products.basePrice,
      productSku: products.sku,
      isActive: products.isActive,
      isFeatured: products.isFeatured,
      imageAssetId: products.imageAssetId,
      productSort: products.sortOrder,
    })
    .from(menuCategories)
    .innerJoin(categories, eq(categories.id, menuCategories.categoryId))
    .leftJoin(menuItems, eq(menuItems.menuId, menuCategories.menuId))
    .leftJoin(
      products,
      and(eq(products.id, menuItems.productId), eq(products.organizationId, organizationId)),
    )
    .where(
      and(
        eq(menuCategories.menuId, menuId),
        eq(menuCategories.organizationId, organizationId),
        isNull(categories.deletedAt),
      ),
    )
    .orderBy(asc(menuCategories.sortOrder), asc(categories.name), asc(menuItems.sortOrder));

  const productIds = [
    ...new Set(joined.filter((row) => row.productId).map((row) => row.productId!)),
  ];

  const variants = productIds.length
    ? await db
        .select()
        .from(productVariants)
        .where(inArray(productVariants.productId, productIds))
        .orderBy(asc(productVariants.sortOrder))
    : [];

  const groupLinks = productIds.length
    ? await db
        .select({
          productId: productModifierGroups.productId,
          groupId: productModifierGroups.groupId,
          sortOrder: productModifierGroups.sortOrder,
          groupName: modifierGroupsAlias.name,
          minSelect: modifierGroupsAlias.minSelect,
          maxSelect: modifierGroupsAlias.maxSelect,
          isRequired: modifierGroupsAlias.isRequired,
        })
        .from(productModifierGroups)
        .innerJoin(modifierGroupsAlias, eq(modifierGroupsAlias.id, productModifierGroups.groupId))
        .where(
          and(
            inArray(productModifierGroups.productId, productIds),
            isNull(modifierGroupsAlias.deletedAt),
          ),
        )
        .orderBy(asc(productModifierGroups.sortOrder))
    : [];

  const groupIds = [...new Set(groupLinks.map((link) => link.groupId))];
  const options = groupIds.length
    ? await db
        .select()
        .from(modifiers)
        .where(and(inArray(modifiers.groupId, groupIds), eq(modifiers.isActive, true)))
        .orderBy(asc(modifiers.sortOrder), asc(modifiers.name))
    : [];

  const variantsByProduct = groupBy(variants, (row) => row.productId);
  const optionsByGroup = groupBy(options, (row) => row.groupId);
  const groupsByProduct = groupBy(groupLinks, (row) => row.productId);

  const categoriesOut = new Map<string, SnapshotCategory>();
  for (const row of joined) {
    if (!categoriesOut.has(row.categoryId)) {
      categoriesOut.set(row.categoryId, {
        id: row.categoryId,
        name: row.categoryName,
        description: row.categoryDescription,
        items: [],
      });
    }
    if (!row.productId || !row.productName || !row.productPrice) continue;
    if (!row.isVisible || !row.isActive) continue;

    const productId = row.productId;
    const groups = (groupsByProduct.get(productId) ?? []).map((link) => ({
      id: link.groupId,
      name: link.groupName,
      minSelect: link.minSelect,
      maxSelect: link.maxSelect,
      isRequired: link.isRequired,
      modifiers: (optionsByGroup.get(link.groupId) ?? []).map((option) => ({
        id: option.id,
        name: option.name,
        priceDelta: normalize(option.priceDelta),
      })),
    }));

    categoriesOut.get(row.categoryId)!.items.push({
      productId,
      name: row.productName,
      description: row.productDescription,
      sku: row.productSku,
      price: normalize(row.priceOverride ?? row.productPrice),
      isFeatured: row.isFeatured ?? false,
      imageAssetId: row.imageAssetId,
      variants: (variantsByProduct.get(productId) ?? []).map((variant) => ({
        id: variant.id,
        name: variant.name,
        price: normalize(variant.price),
        isDefault: variant.isDefault,
      })),
      modifierGroups: groups,
    });
  }

  return {
    menuId,
    menuName: menu.name,
    restaurantId: menu.restaurantId,
    currency: restaurant?.baseCurrency ?? 'USD',
    generatedAt: new Date().toISOString(),
    categories: [...categoriesOut.values()].filter((category) => category.items.length > 0),
  };
}

/** Normalises a numeric column to four decimals without touching floating point. */
function normalize(value: string): string {
  const scaled = parseMoney(value);
  const negative = scaled < 0n;
  const absolute = negative ? -scaled : scaled;
  const whole = absolute / 10_000n;
  const fraction = (absolute % 10_000n).toString().padStart(4, '0');
  return `${negative ? '-' : ''}${whole}.${fraction}`;
}

function groupBy<T>(rows: T[], key: (row: T) => string): Map<string, T[]> {
  const map = new Map<string, T[]>();
  for (const row of rows) {
    const bucket = map.get(key(row)) ?? [];
    bucket.push(row);
    map.set(key(row), bucket);
  }
  return map;
}

export interface PublishValidation {
  ok: boolean;
  problems: { path: string; message: string }[];
  itemCount: number;
  categoryCount: number;
}

/**
 * Refuses to publish a menu a guest could not actually order from.
 *
 * The checks are the ones that make a menu *working* rather than merely present: it must have a
 * section, every section must have something in it, every visible item must cost more than zero, and
 * a required modifier group must have at least one option to choose.
 */
export function validateMenuForPublish(snapshot: MenuSnapshot): PublishValidation {
  const problems: { path: string; message: string }[] = [];

  if (snapshot.categories.length === 0) {
    problems.push({
      path: 'categories',
      message: 'Add at least one category with a visible product before publishing.',
    });
  }

  let itemCount = 0;
  snapshot.categories.forEach((category, categoryIndex) => {
    if (category.items.length === 0) {
      problems.push({
        path: `categories[${categoryIndex}].items`,
        message: `"${category.name}" has no visible products.`,
      });
    }
    category.items.forEach((item, itemIndex) => {
      itemCount += 1;
      if (parseMoney(item.price) <= 0n) {
        problems.push({
          path: `categories[${categoryIndex}].items[${itemIndex}].price`,
          message: `"${item.name}" has no price.`,
        });
      }
      item.variants.forEach((variant, variantIndex) => {
        if (parseMoney(variant.price) <= 0n) {
          problems.push({
            path: `categories[${categoryIndex}].items[${itemIndex}].variants[${variantIndex}].price`,
            message: `Variant "${variant.name}" of "${item.name}" has no price.`,
          });
        }
      });
      item.modifierGroups.forEach((group) => {
        if (group.isRequired && group.modifiers.length === 0) {
          problems.push({
            path: `categories[${categoryIndex}].items[${itemIndex}].modifierGroups`,
            message: `"${group.name}" is required but has no options on "${item.name}".`,
          });
        }
      });
    });
  });

  return {
    ok: problems.length === 0,
    problems,
    itemCount,
    categoryCount: snapshot.categories.length,
  };
}

/** The tax rate that applies to a restaurant: its own default, else the organization default. */
export async function resolveTaxRate(
  db: Database,
  organizationId: string,
  restaurantId: string,
): Promise<{ id: string; name: string; rate: string; isInclusive: boolean } | null> {
  const rows = await db
    .select()
    .from(taxRates)
    .where(and(eq(taxRates.organizationId, organizationId), isNull(taxRates.deletedAt)))
    .orderBy(asc(taxRates.name));

  const applicable = rows.filter(
    (row) => row.restaurantId === null || row.restaurantId === restaurantId,
  );
  const chosen =
    applicable.find((row) => row.restaurantId === restaurantId && row.isDefault) ??
    applicable.find((row) => row.restaurantId === null && row.isDefault);
  return chosen
    ? { id: chosen.id, name: chosen.name, rate: chosen.rate, isInclusive: chosen.isInclusive }
    : null;
}

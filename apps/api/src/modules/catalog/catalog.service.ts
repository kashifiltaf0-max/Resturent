/**
 * Shared catalogue reads.
 *
 * The catalogue routes, the menu builder and the public menu all need "the product with its variants
 * and modifier groups". It is assembled here once so the three shapes cannot drift.
 */
import {
  modifierGroups,
  modifiers,
  productModifierGroups,
  products,
  productVariants,
} from '@restaurant-os/database';
import type { Database } from '@restaurant-os/database';
import { and, asc, eq, inArray, isNull } from 'drizzle-orm';

import { formatMoney, parseMoney } from '../../platform/money';

export interface ModifierView {
  id: string;
  groupId: string;
  name: string;
  priceDelta: string;
  isActive: boolean;
  sortOrder: number;
}

export interface ModifierGroupView {
  id: string;
  restaurantId: string;
  name: string;
  description: string | null;
  minSelect: number;
  maxSelect: number;
  isRequired: boolean;
  sortOrder: number;
  modifiers: ModifierView[];
}

export interface VariantView {
  id: string;
  name: string;
  price: string;
  isDefault: boolean;
  sortOrder: number;
}

/** Modifier groups with their options, keyed by group id. */
export async function loadModifierGroups(
  db: Database,
  organizationId: string,
  groupIds?: string[],
): Promise<Map<string, ModifierGroupView>> {
  const conditions = [
    eq(modifierGroups.organizationId, organizationId),
    isNull(modifierGroups.deletedAt),
  ];
  if (groupIds) {
    if (groupIds.length === 0) return new Map();
    conditions.push(inArray(modifierGroups.id, groupIds));
  }

  const groups = await db
    .select()
    .from(modifierGroups)
    .where(and(...conditions))
    .orderBy(asc(modifierGroups.sortOrder), asc(modifierGroups.name));

  if (groups.length === 0) return new Map();

  const options = await db
    .select()
    .from(modifiers)
    .where(
      and(
        inArray(
          modifiers.groupId,
          groups.map((group) => group.id),
        ),
        eq(modifiers.organizationId, organizationId),
      ),
    )
    .orderBy(asc(modifiers.sortOrder), asc(modifiers.name));

  const byGroup = new Map<string, ModifierView[]>();
  for (const option of options) {
    const list = byGroup.get(option.groupId) ?? [];
    list.push({
      id: option.id,
      groupId: option.groupId,
      name: option.name,
      priceDelta: formatMoney(parseMoney(option.priceDelta)),
      isActive: option.isActive,
      sortOrder: option.sortOrder,
    });
    byGroup.set(option.groupId, list);
  }

  const result = new Map<string, ModifierGroupView>();
  for (const group of groups) {
    result.set(group.id, {
      id: group.id,
      restaurantId: group.restaurantId,
      name: group.name,
      description: group.description,
      minSelect: group.minSelect,
      maxSelect: group.maxSelect,
      isRequired: group.isRequired,
      sortOrder: group.sortOrder,
      modifiers: byGroup.get(group.id) ?? [],
    });
  }
  return result;
}

/** Variants grouped by product id, in display order. */
export async function loadVariants(
  db: Database,
  organizationId: string,
  productIds: string[],
): Promise<Map<string, VariantView[]>> {
  if (productIds.length === 0) return new Map();

  const rows = await db
    .select()
    .from(productVariants)
    .where(
      and(
        inArray(productVariants.productId, productIds),
        eq(productVariants.organizationId, organizationId),
      ),
    )
    .orderBy(asc(productVariants.sortOrder), asc(productVariants.name));

  const map = new Map<string, VariantView[]>();
  for (const row of rows) {
    const list = map.get(row.productId) ?? [];
    list.push({
      id: row.id,
      name: row.name,
      price: formatMoney(parseMoney(row.price)),
      isDefault: row.isDefault,
      sortOrder: row.sortOrder,
    });
    map.set(row.productId, list);
  }
  return map;
}

/** Modifier-group ids attached to each product, in the order the editor set them. */
export async function loadProductModifierGroupIds(
  db: Database,
  organizationId: string,
  productIds: string[],
): Promise<Map<string, string[]>> {
  if (productIds.length === 0) return new Map();

  const rows = await db
    .select({
      productId: productModifierGroups.productId,
      groupId: productModifierGroups.groupId,
    })
    .from(productModifierGroups)
    .where(
      and(
        inArray(productModifierGroups.productId, productIds),
        eq(productModifierGroups.organizationId, organizationId),
      ),
    )
    .orderBy(asc(productModifierGroups.sortOrder));

  const map = new Map<string, string[]>();
  for (const row of rows) {
    const list = map.get(row.productId) ?? [];
    list.push(row.groupId);
    map.set(row.productId, list);
  }
  return map;
}

/** Products of a restaurant, in display order. */
export async function loadProducts(db: Database, organizationId: string, restaurantId: string) {
  return db
    .select()
    .from(products)
    .where(
      and(
        eq(products.organizationId, organizationId),
        eq(products.restaurantId, restaurantId),
        isNull(products.deletedAt),
      ),
    )
    .orderBy(asc(products.sortOrder), asc(products.name));
}

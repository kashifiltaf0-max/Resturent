import {
  CategoryListResponseSchema,
  CategorySchema,
  CreateCategoryRequestSchema,
  CreateModifierGroupRequestSchema,
  CreateProductRequestSchema,
  CreateTaxRateRequestSchema,
  ErrorEnvelope,
  ModifierGroupListResponseSchema,
  ModifierGroupSchema,
  ModifierSchema,
  ProductListResponseSchema,
  ProductPriceHistoryResponseSchema,
  ProductSchema,
  SetProductModifierGroupsRequestSchema,
  TaxRateListResponseSchema,
  TaxRateSchema,
  UpdateCategoryRequestSchema,
  UpdateModifierGroupRequestSchema,
  UpdateProductRequestSchema,
  UpdateTaxRateRequestSchema,
  UpsertModifierRequestSchema,
} from '@restaurant-os/contracts';
import {
  categories,
  modifierGroups,
  modifiers,
  productModifierGroups,
  productPriceHistory,
  productVariants,
  products,
  restaurants,
  taxRates,
} from '@restaurant-os/database';
import type { Database } from '@restaurant-os/database';
import { and, asc, count, desc, eq, inArray, isNull, ne, sql } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';

import { recordAudit, requestOrigin } from '../../platform/audit/record';
import { AppError } from '../../platform/errors/app-error';
import type { AuthContext } from '../../platform/http/context';
import { requireOrganization } from '../../platform/http/context';
import { formatMoney, moneyOrNull, parseMoney } from '../../platform/money';
import {
  loadModifierGroups,
  loadProductModifierGroupIds,
  loadProducts,
  loadVariants,
} from './catalog.service';

const errors = {
  401: ErrorEnvelope,
  403: ErrorEnvelope,
  404: ErrorEnvelope,
  409: ErrorEnvelope,
  422: ErrorEnvelope,
  500: ErrorEnvelope,
} as const;

const restaurantParams = {
  type: 'object',
  properties: { restaurantId: { type: 'string', format: 'uuid' } },
  required: ['restaurantId'],
} as const;

const categoryParams = {
  type: 'object',
  properties: { categoryId: { type: 'string', format: 'uuid' } },
  required: ['categoryId'],
} as const;

const productParams = {
  type: 'object',
  properties: { productId: { type: 'string', format: 'uuid' } },
  required: ['productId'],
} as const;

const taxRateParams = {
  type: 'object',
  properties: { taxRateId: { type: 'string', format: 'uuid' } },
  required: ['taxRateId'],
} as const;

const groupParams = {
  type: 'object',
  properties: { groupId: { type: 'string', format: 'uuid' } },
  required: ['groupId'],
} as const;

const modifierParams = {
  type: 'object',
  properties: { modifierId: { type: 'string', format: 'uuid' } },
  required: ['modifierId'],
} as const;

export async function catalogRoutes(app: FastifyInstance): Promise<void> {
  const db = () => app.database!.db;

  /* --------------------------------------------------------------------------------------------
   * Scoping helpers
   *
   * Every id that arrives from the client is resolved *inside* the caller's tenant. A restaurant,
   * category or product belonging to someone else is a 404 — never a 403, never a leak.
   * ------------------------------------------------------------------------------------------ */

  async function restaurantInScope(auth: AuthContext | null, restaurantId: string) {
    const organizationId = requireOrganization(auth);
    const [row] = await db()
      .select()
      .from(restaurants)
      .where(and(eq(restaurants.id, restaurantId), isNull(restaurants.deletedAt)))
      .limit(1);
    if (!row || row.organizationId !== organizationId) {
      throw AppError.notFound('The requested restaurant was not found.');
    }
    return row;
  }

  async function categoryInScope(auth: AuthContext | null, categoryId: string) {
    const organizationId = requireOrganization(auth);
    const [row] = await db()
      .select()
      .from(categories)
      .where(and(eq(categories.id, categoryId), isNull(categories.deletedAt)))
      .limit(1);
    if (!row || row.organizationId !== organizationId) {
      throw AppError.notFound('The requested category was not found.');
    }
    return row;
  }

  async function productInScope(auth: AuthContext | null, productId: string) {
    const organizationId = requireOrganization(auth);
    const [row] = await db()
      .select()
      .from(products)
      .where(and(eq(products.id, productId), isNull(products.deletedAt)))
      .limit(1);
    if (!row || row.organizationId !== organizationId) {
      throw AppError.notFound('The requested product was not found.');
    }
    return row;
  }

  async function groupInScope(auth: AuthContext | null, groupId: string) {
    const organizationId = requireOrganization(auth);
    const [row] = await db()
      .select()
      .from(modifierGroups)
      .where(and(eq(modifierGroups.id, groupId), isNull(modifierGroups.deletedAt)))
      .limit(1);
    if (!row || row.organizationId !== organizationId) {
      throw AppError.notFound('The requested modifier group was not found.');
    }
    return row;
  }

  /* ------------------------------------------------------------------------------------------
   * Categories
   * ---------------------------------------------------------------------------------------- */

  app.get(
    '/restaurants/:restaurantId/categories',
    {
      preHandler: [app.authenticate, app.authorize('product.read')],
      schema: {
        tags: ['Catalogue'],
        summary: 'List categories of a restaurant',
        params: restaurantParams,
        response: { 200: CategoryListResponseSchema, ...errors },
      },
    },
    async (request) => {
      const { restaurantId } = request.params as { restaurantId: string };
      const restaurant = await restaurantInScope(request.auth, restaurantId);

      const rows = await db()
        .select()
        .from(categories)
        .where(
          and(
            eq(categories.restaurantId, restaurantId),
            eq(categories.organizationId, restaurant.organizationId),
            isNull(categories.deletedAt),
          ),
        )
        .orderBy(asc(categories.sortOrder), asc(categories.name));

      const counts = new Map<string, number>();
      if (rows.length > 0) {
        const productCounts = await db()
          .select({ categoryId: products.categoryId, value: count(products.id) })
          .from(products)
          .where(
            and(
              inArray(
                products.categoryId,
                rows.map((row) => row.id),
              ),
              isNull(products.deletedAt),
            ),
          )
          .groupBy(products.categoryId);
        for (const row of productCounts) counts.set(row.categoryId, Number(row.value));
      }

      return {
        data: rows.map((row) => serializeCategory(row, counts.get(row.id) ?? 0)),
      };
    },
  );

  app.post(
    '/restaurants/:restaurantId/categories',
    {
      preHandler: [app.authenticate, app.authorize('product.create')],
      schema: {
        tags: ['Catalogue'],
        summary: 'Create a category',
        params: restaurantParams,
        body: CreateCategoryRequestSchema,
        response: { 201: CategorySchema, ...errors },
      },
    },
    async (request, reply) => {
      const { restaurantId } = request.params as { restaurantId: string };
      const restaurant = await restaurantInScope(request.auth, restaurantId);
      const body = request.body as {
        name: string;
        description?: string | null;
        sortOrder?: number;
        isActive?: boolean;
      };

      const [duplicate] = await db()
        .select({ id: categories.id })
        .from(categories)
        .where(
          and(
            eq(categories.restaurantId, restaurantId),
            isNull(categories.deletedAt),
            sqlLowerEquals(categories.name, body.name),
          ),
        )
        .limit(1);
      if (duplicate) {
        throw AppError.conflict('A category with that name already exists on this restaurant.');
      }

      const [created] = await db()
        .insert(categories)
        .values({
          organizationId: restaurant.organizationId,
          restaurantId,
          name: body.name.trim(),
          description: body.description ?? null,
          sortOrder: body.sortOrder ?? 0,
          isActive: body.isActive ?? true,
        })
        .returning();

      await recordAudit(db(), {
        organizationId: restaurant.organizationId,
        actorId: request.auth!.userId,
        action: 'category.created',
        targetType: 'category',
        targetId: created!.id,
        after: { name: created!.name },
        ...requestOrigin(request),
      });

      return reply.code(201).send(serializeCategory(created!, 0));
    },
  );

  app.patch(
    '/categories/:categoryId',
    {
      preHandler: [app.authenticate, app.authorize('product.update')],
      schema: {
        tags: ['Catalogue'],
        summary: 'Update a category',
        params: categoryParams,
        body: UpdateCategoryRequestSchema,
        response: { 200: CategorySchema, ...errors },
      },
    },
    async (request) => {
      const { categoryId } = request.params as { categoryId: string };
      const before = await categoryInScope(request.auth, categoryId);
      const body = request.body as {
        name?: string;
        description?: string | null;
        sortOrder?: number;
        isActive?: boolean;
      };

      if (body.name && body.name.trim().toLowerCase() !== before.name.toLowerCase()) {
        const [duplicate] = await db()
          .select({ id: categories.id })
          .from(categories)
          .where(
            and(
              eq(categories.restaurantId, before.restaurantId),
              isNull(categories.deletedAt),
              ne(categories.id, categoryId),
              sqlLowerEquals(categories.name, body.name),
            ),
          )
          .limit(1);
        if (duplicate) {
          throw AppError.conflict('A category with that name already exists on this restaurant.');
        }
      }

      const [updated] = await db()
        .update(categories)
        .set({
          ...(body.name !== undefined ? { name: body.name.trim() } : {}),
          ...(body.description !== undefined ? { description: body.description } : {}),
          ...(body.sortOrder !== undefined ? { sortOrder: body.sortOrder } : {}),
          ...(body.isActive !== undefined ? { isActive: body.isActive } : {}),
        })
        .where(eq(categories.id, categoryId))
        .returning();

      const [{ value } = { value: 0 }] = await db()
        .select({ value: count(products.id) })
        .from(products)
        .where(and(eq(products.categoryId, categoryId), isNull(products.deletedAt)));

      await recordAudit(db(), {
        organizationId: before.organizationId,
        actorId: request.auth!.userId,
        action: 'category.updated',
        targetType: 'category',
        targetId: categoryId,
        before: { name: before.name, isActive: before.isActive },
        after: { name: updated!.name, isActive: updated!.isActive },
        ...requestOrigin(request),
      });

      return serializeCategory(updated!, Number(value));
    },
  );

  app.delete(
    '/categories/:categoryId',
    {
      preHandler: [app.authenticate, app.authorize('product.delete')],
      schema: {
        tags: ['Catalogue'],
        summary: 'Archive a category',
        params: categoryParams,
        response: { 204: { type: 'null' }, ...errors },
      },
    },
    async (request, reply) => {
      const { categoryId } = request.params as { categoryId: string };
      const before = await categoryInScope(request.auth, categoryId);

      const [{ value } = { value: 0 }] = await db()
        .select({ value: count(products.id) })
        .from(products)
        .where(and(eq(products.categoryId, categoryId), isNull(products.deletedAt)));
      if (Number(value) > 0) {
        throw AppError.conflict(
          'Move or archive the products in this category before archiving it.',
        );
      }

      await db()
        .update(categories)
        .set({ deletedAt: new Date(), isActive: false })
        .where(eq(categories.id, categoryId));

      await recordAudit(db(), {
        organizationId: before.organizationId,
        actorId: request.auth!.userId,
        action: 'category.archived',
        targetType: 'category',
        targetId: categoryId,
        before: { name: before.name },
        ...requestOrigin(request),
      });

      return reply.code(204).send();
    },
  );

  /* ------------------------------------------------------------------------------------------
   * Tax rates
   * ---------------------------------------------------------------------------------------- */

  app.get(
    '/restaurants/:restaurantId/tax-rates',
    {
      preHandler: [app.authenticate, app.authorize('product.read')],
      schema: {
        tags: ['Catalogue'],
        summary: 'List tax rates',
        params: restaurantParams,
        response: { 200: TaxRateListResponseSchema, ...errors },
      },
    },
    async (request) => {
      const { restaurantId } = request.params as { restaurantId: string };
      const restaurant = await restaurantInScope(request.auth, restaurantId);

      const rows = await db()
        .select()
        .from(taxRates)
        .where(
          and(eq(taxRates.organizationId, restaurant.organizationId), isNull(taxRates.deletedAt)),
        )
        .orderBy(asc(taxRates.name));

      // Organization-wide rates (restaurant_id null) apply here too.
      return {
        data: rows
          .filter((row) => row.restaurantId === null || row.restaurantId === restaurantId)
          .map(serializeTaxRate),
      };
    },
  );

  app.post(
    '/restaurants/:restaurantId/tax-rates',
    {
      preHandler: [app.authenticate, app.authorize('product.update')],
      schema: {
        tags: ['Catalogue'],
        summary: 'Create a tax rate',
        params: restaurantParams,
        body: CreateTaxRateRequestSchema,
        response: { 201: TaxRateSchema, ...errors },
      },
    },
    async (request, reply) => {
      const { restaurantId } = request.params as { restaurantId: string };
      const restaurant = await restaurantInScope(request.auth, restaurantId);
      const body = request.body as {
        name: string;
        rate: string;
        isInclusive?: boolean;
        isDefault?: boolean;
      };

      if (body.isDefault) {
        await db()
          .update(taxRates)
          .set({ isDefault: false })
          .where(
            and(
              eq(taxRates.organizationId, restaurant.organizationId),
              eq(taxRates.isDefault, true),
            ),
          );
      }

      const [created] = await db()
        .insert(taxRates)
        .values({
          organizationId: restaurant.organizationId,
          restaurantId,
          name: body.name.trim(),
          rate: body.rate,
          isInclusive: body.isInclusive ?? false,
          isDefault: body.isDefault ?? false,
        })
        .returning();

      await recordAudit(db(), {
        organizationId: restaurant.organizationId,
        actorId: request.auth!.userId,
        action: 'tax_rate.created',
        targetType: 'tax_rate',
        targetId: created!.id,
        after: { name: created!.name, rate: created!.rate },
        ...requestOrigin(request),
      });

      return reply.code(201).send(serializeTaxRate(created!));
    },
  );

  app.patch(
    '/tax-rates/:taxRateId',
    {
      preHandler: [app.authenticate, app.authorize('product.update')],
      schema: {
        tags: ['Catalogue'],
        summary: 'Update a tax rate',
        params: taxRateParams,
        body: UpdateTaxRateRequestSchema,
        response: { 200: TaxRateSchema, ...errors },
      },
    },
    async (request) => {
      const { taxRateId } = request.params as { taxRateId: string };
      const before = await taxRateInScope(request.auth, taxRateId);
      const body = request.body as {
        name?: string;
        rate?: string;
        isInclusive?: boolean;
        isDefault?: boolean;
      };

      if (body.isDefault) {
        await db()
          .update(taxRates)
          .set({ isDefault: false })
          .where(
            and(
              eq(taxRates.organizationId, before.organizationId),
              eq(taxRates.isDefault, true),
              ne(taxRates.id, taxRateId),
            ),
          );
      }

      const [updated] = await db()
        .update(taxRates)
        .set({
          ...(body.name !== undefined ? { name: body.name.trim() } : {}),
          ...(body.rate !== undefined ? { rate: body.rate } : {}),
          ...(body.isInclusive !== undefined ? { isInclusive: body.isInclusive } : {}),
          ...(body.isDefault !== undefined ? { isDefault: body.isDefault } : {}),
        })
        .where(eq(taxRates.id, taxRateId))
        .returning();

      await recordAudit(db(), {
        organizationId: before.organizationId,
        actorId: request.auth!.userId,
        action: 'tax_rate.updated',
        targetType: 'tax_rate',
        targetId: taxRateId,
        before: { rate: before.rate },
        after: { rate: updated!.rate },
        ...requestOrigin(request),
      });

      return serializeTaxRate(updated!);
    },
  );

  app.delete(
    '/tax-rates/:taxRateId',
    {
      preHandler: [app.authenticate, app.authorize('product.delete')],
      schema: {
        tags: ['Catalogue'],
        summary: 'Archive a tax rate',
        params: taxRateParams,
        response: { 204: { type: 'null' }, ...errors },
      },
    },
    async (request, reply) => {
      const { taxRateId } = request.params as { taxRateId: string };
      const before = await taxRateInScope(request.auth, taxRateId);

      await db()
        .update(taxRates)
        .set({ deletedAt: new Date(), isDefault: false })
        .where(eq(taxRates.id, taxRateId));

      await recordAudit(db(), {
        organizationId: before.organizationId,
        actorId: request.auth!.userId,
        action: 'tax_rate.archived',
        targetType: 'tax_rate',
        targetId: taxRateId,
        before: { name: before.name },
        ...requestOrigin(request),
      });

      return reply.code(204).send();
    },
  );

  async function taxRateInScope(auth: AuthContext | null, taxRateId: string) {
    const organizationId = requireOrganization(auth);
    const [row] = await db()
      .select()
      .from(taxRates)
      .where(and(eq(taxRates.id, taxRateId), isNull(taxRates.deletedAt)))
      .limit(1);
    if (!row || row.organizationId !== organizationId) {
      throw AppError.notFound('The requested tax rate was not found.');
    }
    return row;
  }

  /* ------------------------------------------------------------------------------------------
   * Products
   * ---------------------------------------------------------------------------------------- */

  app.get(
    '/restaurants/:restaurantId/products',
    {
      preHandler: [app.authenticate, app.authorize('product.read')],
      schema: {
        tags: ['Catalogue'],
        summary: 'List products of a restaurant',
        params: restaurantParams,
        querystring: {
          type: 'object',
          properties: { categoryId: { type: 'string', format: 'uuid' } },
        },
        response: { 200: ProductListResponseSchema, ...errors },
      },
    },
    async (request) => {
      const { restaurantId } = request.params as { restaurantId: string };
      const restaurant = await restaurantInScope(request.auth, restaurantId);
      const { categoryId } = request.query as { categoryId?: string };

      const rows = await loadProducts(db(), restaurant.organizationId, restaurantId);
      const filtered = categoryId ? rows.filter((row) => row.categoryId === categoryId) : rows;

      const categoryRows = await db()
        .select({ id: categories.id, name: categories.name })
        .from(categories)
        .where(and(eq(categories.restaurantId, restaurantId), isNull(categories.deletedAt)));
      const categoryNames = new Map(categoryRows.map((row) => [row.id, row.name]));

      const variants = await loadVariants(
        db(),
        restaurant.organizationId,
        filtered.map((row) => row.id),
      );

      return {
        data: filtered.map((row) => ({
          id: row.id,
          restaurantId: row.restaurantId,
          categoryId: row.categoryId,
          categoryName: categoryNames.get(row.categoryId) ?? 'Uncategorised',
          name: row.name,
          sku: row.sku,
          basePrice: formatMoney(parseMoney(row.basePrice)),
          taxRateId: row.taxRateId,
          imageUrl: row.imageAssetId ? `/api/v1/assets/${row.imageAssetId}` : null,
          isActive: row.isActive,
          isFeatured: row.isFeatured,
          sortOrder: row.sortOrder,
          stationKind: row.stationKind,
          variantCount: (variants.get(row.id) ?? []).length,
        })),
      };
    },
  );

  app.get(
    '/products/:productId',
    {
      preHandler: [app.authenticate, app.authorize('product.read')],
      schema: {
        tags: ['Catalogue'],
        summary: 'Product detail',
        params: productParams,
        response: { 200: ProductSchema, ...errors },
      },
    },
    async (request) => {
      const { productId } = request.params as { productId: string };
      const product = await productInScope(request.auth, productId);
      return serializeProductDetail(db(), product);
    },
  );

  app.post(
    '/restaurants/:restaurantId/products',
    {
      preHandler: [app.authenticate, app.authorize('product.create')],
      schema: {
        tags: ['Catalogue'],
        summary: 'Create a product',
        params: restaurantParams,
        body: CreateProductRequestSchema,
        response: { 201: ProductSchema, ...errors },
      },
    },
    async (request, reply) => {
      const { restaurantId } = request.params as { restaurantId: string };
      const restaurant = await restaurantInScope(request.auth, restaurantId);
      const body = request.body as CreateProductBody;

      const category = await categoryInScope(request.auth, body.categoryId);
      if (category.restaurantId !== restaurantId) {
        throw AppError.validation('The request payload is invalid.', [
          { path: 'categoryId', message: 'That category belongs to another restaurant.' },
        ]);
      }
      if (body.taxRateId) await taxRateInScope(request.auth, body.taxRateId);
      await assertGroupsInScope(request.auth, body.modifierGroupIds);

      const created = await db().transaction(async (tx) => {
        const [row] = await tx
          .insert(products)
          .values({
            organizationId: restaurant.organizationId,
            restaurantId,
            categoryId: body.categoryId,
            name: body.name.trim(),
            description: body.description ?? null,
            sku: body.sku?.trim() || null,
            basePrice: body.basePrice,
            taxRateId: body.taxRateId ?? null,
            isActive: body.isActive ?? true,
            isFeatured: body.isFeatured ?? false,
            sortOrder: body.sortOrder ?? 0,
            stationKind: body.stationKind ?? 'hot',
          })
          .returning();

        if (body.variants && body.variants.length > 0) {
          await tx.insert(productVariants).values(
            body.variants.map((variant, index) => ({
              organizationId: restaurant.organizationId,
              productId: row!.id,
              name: variant.name.trim(),
              price: variant.price,
              isDefault: variant.isDefault ?? index === 0,
              sortOrder: index,
            })),
          );
        }

        if (body.modifierGroupIds && body.modifierGroupIds.length > 0) {
          await tx.insert(productModifierGroups).values(
            body.modifierGroupIds.map((groupId, index) => ({
              organizationId: restaurant.organizationId,
              productId: row!.id,
              groupId,
              sortOrder: index,
            })),
          );
        }

        await tx.insert(productPriceHistory).values({
          organizationId: restaurant.organizationId,
          productId: row!.id,
          oldPrice: null,
          newPrice: row!.basePrice,
          changedBy: request.auth!.userId,
          reason: 'created',
        });

        return row!;
      });

      await recordAudit(db(), {
        organizationId: restaurant.organizationId,
        actorId: request.auth!.userId,
        action: 'product.created',
        targetType: 'product',
        targetId: created.id,
        after: { name: created.name, basePrice: formatMoney(parseMoney(created.basePrice)) },
        ...requestOrigin(request),
      });

      return reply.code(201).send(await serializeProductDetail(db(), created));
    },
  );

  app.patch(
    '/products/:productId',
    {
      preHandler: [app.authenticate, app.authorize('product.update')],
      schema: {
        tags: ['Catalogue'],
        summary: 'Update a product',
        params: productParams,
        body: UpdateProductRequestSchema,
        response: { 200: ProductSchema, ...errors },
      },
    },
    async (request) => {
      const { productId } = request.params as { productId: string };
      const before = await productInScope(request.auth, productId);
      const body = request.body as Partial<CreateProductBody>;

      if (body.categoryId && body.categoryId !== before.categoryId) {
        const category = await categoryInScope(request.auth, body.categoryId);
        if (category.restaurantId !== before.restaurantId) {
          throw AppError.validation('The request payload is invalid.', [
            { path: 'categoryId', message: 'That category belongs to another restaurant.' },
          ]);
        }
      }
      if (body.taxRateId) await taxRateInScope(request.auth, body.taxRateId);
      if (body.modifierGroupIds) await assertGroupsInScope(request.auth, body.modifierGroupIds);

      const priceChanged =
        body.basePrice !== undefined && parseMoney(body.basePrice) !== parseMoney(before.basePrice);

      const updated = await db().transaction(async (tx) => {
        const [row] = await tx
          .update(products)
          .set({
            ...(body.categoryId !== undefined ? { categoryId: body.categoryId } : {}),
            ...(body.name !== undefined ? { name: body.name.trim() } : {}),
            ...(body.description !== undefined ? { description: body.description } : {}),
            ...(body.sku !== undefined ? { sku: body.sku?.trim() || null } : {}),
            ...(body.basePrice !== undefined ? { basePrice: body.basePrice } : {}),
            ...(body.taxRateId !== undefined ? { taxRateId: body.taxRateId } : {}),
            ...(body.isActive !== undefined ? { isActive: body.isActive } : {}),
            ...(body.isFeatured !== undefined ? { isFeatured: body.isFeatured } : {}),
            ...(body.sortOrder !== undefined ? { sortOrder: body.sortOrder } : {}),
            ...(body.stationKind !== undefined ? { stationKind: body.stationKind } : {}),
            ...(body.imageAssetId !== undefined ? { imageAssetId: body.imageAssetId } : {}),
          })
          .where(eq(products.id, productId))
          .returning();

        // A price change is history, not an edit: the old value stays queryable.
        if (priceChanged) {
          await tx.insert(productPriceHistory).values({
            organizationId: before.organizationId,
            productId,
            oldPrice: before.basePrice,
            newPrice: row!.basePrice,
            changedBy: request.auth!.userId,
            reason: 'updated',
          });
        }

        if (body.variants) {
          await tx.delete(productVariants).where(eq(productVariants.productId, productId));
          if (body.variants.length > 0) {
            await tx.insert(productVariants).values(
              body.variants.map((variant, index) => ({
                organizationId: before.organizationId,
                productId,
                name: variant.name.trim(),
                price: variant.price,
                isDefault: variant.isDefault ?? index === 0,
                sortOrder: index,
              })),
            );
          }
        }

        if (body.modifierGroupIds) {
          await tx
            .delete(productModifierGroups)
            .where(eq(productModifierGroups.productId, productId));
          if (body.modifierGroupIds.length > 0) {
            await tx.insert(productModifierGroups).values(
              body.modifierGroupIds.map((groupId, index) => ({
                organizationId: before.organizationId,
                productId,
                groupId,
                sortOrder: index,
              })),
            );
          }
        }

        return row!;
      });

      await recordAudit(db(), {
        organizationId: before.organizationId,
        actorId: request.auth!.userId,
        action: priceChanged ? 'product.price_changed' : 'product.updated',
        targetType: 'product',
        targetId: productId,
        before: { name: before.name, basePrice: before.basePrice },
        after: { name: updated.name, basePrice: updated.basePrice },
        ...requestOrigin(request),
      });

      return serializeProductDetail(db(), updated);
    },
  );

  app.delete(
    '/products/:productId',
    {
      preHandler: [app.authenticate, app.authorize('product.delete')],
      schema: {
        tags: ['Catalogue'],
        summary: 'Archive a product',
        params: productParams,
        response: { 204: { type: 'null' }, ...errors },
      },
    },
    async (request, reply) => {
      const { productId } = request.params as { productId: string };
      const before = await productInScope(request.auth, productId);

      await db()
        .update(products)
        .set({ deletedAt: new Date(), isActive: false })
        .where(eq(products.id, productId));

      await recordAudit(db(), {
        organizationId: before.organizationId,
        actorId: request.auth!.userId,
        action: 'product.archived',
        targetType: 'product',
        targetId: productId,
        before: { name: before.name },
        ...requestOrigin(request),
      });

      return reply.code(204).send();
    },
  );

  app.get(
    '/products/:productId/price-history',
    {
      preHandler: [app.authenticate, app.authorize('product.read')],
      schema: {
        tags: ['Catalogue'],
        summary: 'Price history of a product',
        description:
          'Every recorded price change, newest first. The rows are append-only: this answers why a price is what it is.',
        params: productParams,
        response: { 200: ProductPriceHistoryResponseSchema, ...errors },
      },
    },
    async (request) => {
      const { productId } = request.params as { productId: string };
      await productInScope(request.auth, productId);

      const rows = await db()
        .select()
        .from(productPriceHistory)
        .where(eq(productPriceHistory.productId, productId))
        .orderBy(desc(productPriceHistory.changedAt))
        .limit(50);

      return {
        data: rows.map((row) => ({
          id: row.id,
          oldPrice: moneyOrNull(row.oldPrice),
          newPrice: formatMoney(parseMoney(row.newPrice)),
          reason: row.reason,
          changedBy: row.changedBy,
          changedAt: row.changedAt.toISOString(),
        })),
      };
    },
  );

  app.put(
    '/products/:productId/modifier-groups',
    {
      preHandler: [app.authenticate, app.authorize('product.update')],
      schema: {
        tags: ['Catalogue'],
        summary: 'Set the modifier groups attached to a product',
        params: productParams,
        body: SetProductModifierGroupsRequestSchema,
        response: { 200: ProductSchema, ...errors },
      },
    },
    async (request) => {
      const { productId } = request.params as { productId: string };
      const product = await productInScope(request.auth, productId);
      const { groupIds } = request.body as { groupIds: string[] };
      await assertGroupsInScope(request.auth, groupIds);

      await db().transaction(async (tx) => {
        await tx
          .delete(productModifierGroups)
          .where(eq(productModifierGroups.productId, productId));
        if (groupIds.length > 0) {
          await tx.insert(productModifierGroups).values(
            groupIds.map((groupId, index) => ({
              organizationId: product.organizationId,
              productId,
              groupId,
              sortOrder: index,
            })),
          );
        }
      });

      return serializeProductDetail(db(), product);
    },
  );

  async function assertGroupsInScope(auth: AuthContext | null, groupIds?: string[]) {
    if (!groupIds || groupIds.length === 0) return;
    const organizationId = requireOrganization(auth);
    const rows = await db()
      .select({ id: modifierGroups.id })
      .from(modifierGroups)
      .where(
        and(
          inArray(modifierGroups.id, groupIds),
          eq(modifierGroups.organizationId, organizationId),
          isNull(modifierGroups.deletedAt),
        ),
      );
    if (rows.length !== groupIds.length) {
      throw AppError.validation('The request payload is invalid.', [
        { path: 'modifierGroupIds', message: 'One or more modifier groups were not found.' },
      ]);
    }
  }

  async function serializeProductDetail(database: Database, product: typeof products.$inferSelect) {
    const [categoryRow] = await database
      .select({ name: categories.name })
      .from(categories)
      .where(eq(categories.id, product.categoryId))
      .limit(1);

    const variants = await loadVariants(database, product.organizationId, [product.id]);
    const groupIds = await loadProductModifierGroupIds(database, product.organizationId, [
      product.id,
    ]);
    const attachedIds = groupIds.get(product.id) ?? [];
    const groups = await loadModifierGroups(database, product.organizationId, attachedIds);

    return {
      id: product.id,
      restaurantId: product.restaurantId,
      categoryId: product.categoryId,
      categoryName: categoryRow?.name ?? 'Uncategorised',
      name: product.name,
      description: product.description,
      sku: product.sku,
      basePrice: formatMoney(parseMoney(product.basePrice)),
      taxRateId: product.taxRateId,
      imageUrl: product.imageAssetId ? `/api/v1/assets/${product.imageAssetId}` : null,
      isActive: product.isActive,
      isFeatured: product.isFeatured,
      sortOrder: product.sortOrder,
      stationKind: product.stationKind,
      variantCount: (variants.get(product.id) ?? []).length,
      variants: variants.get(product.id) ?? [],
      modifierGroups: attachedIds
        .map((groupId) => groups.get(groupId))
        .filter((group): group is NonNullable<typeof group> => Boolean(group)),
      createdAt: product.createdAt.toISOString(),
      updatedAt: product.updatedAt.toISOString(),
    };
  }

  /* ------------------------------------------------------------------------------------------
   * Modifier groups
   * ---------------------------------------------------------------------------------------- */

  app.get(
    '/restaurants/:restaurantId/modifier-groups',
    {
      preHandler: [app.authenticate, app.authorize('product.read')],
      schema: {
        tags: ['Catalogue'],
        summary: 'List modifier groups',
        params: restaurantParams,
        response: { 200: ModifierGroupListResponseSchema, ...errors },
      },
    },
    async (request) => {
      const { restaurantId } = request.params as { restaurantId: string };
      const restaurant = await restaurantInScope(request.auth, restaurantId);

      const rows = await db()
        .select()
        .from(modifierGroups)
        .where(
          and(
            eq(modifierGroups.restaurantId, restaurantId),
            eq(modifierGroups.organizationId, restaurant.organizationId),
            isNull(modifierGroups.deletedAt),
          ),
        )
        .orderBy(asc(modifierGroups.sortOrder), asc(modifierGroups.name));

      const loaded = await loadModifierGroups(
        db(),
        restaurant.organizationId,
        rows.map((row) => row.id),
      );
      return { data: rows.map((row) => loaded.get(row.id)!).filter(Boolean) };
    },
  );

  app.post(
    '/restaurants/:restaurantId/modifier-groups',
    {
      preHandler: [app.authenticate, app.authorize('product.create')],
      schema: {
        tags: ['Catalogue'],
        summary: 'Create a modifier group',
        params: restaurantParams,
        body: CreateModifierGroupRequestSchema,
        response: { 201: ModifierGroupSchema, ...errors },
      },
    },
    async (request, reply) => {
      const { restaurantId } = request.params as { restaurantId: string };
      const restaurant = await restaurantInScope(request.auth, restaurantId);
      const body = request.body as {
        name: string;
        description?: string | null;
        minSelect?: number;
        maxSelect?: number;
        isRequired?: boolean;
        sortOrder?: number;
      };

      const minSelect = body.minSelect ?? 0;
      const maxSelect = body.maxSelect ?? 1;
      if (minSelect > maxSelect) {
        throw AppError.validation('The request payload is invalid.', [
          { path: 'minSelect', message: 'The minimum cannot exceed the maximum.' },
        ]);
      }

      const [created] = await db()
        .insert(modifierGroups)
        .values({
          organizationId: restaurant.organizationId,
          restaurantId,
          name: body.name.trim(),
          description: body.description ?? null,
          minSelect,
          maxSelect,
          isRequired: body.isRequired ?? false,
          sortOrder: body.sortOrder ?? 0,
        })
        .returning();

      await recordAudit(db(), {
        organizationId: restaurant.organizationId,
        actorId: request.auth!.userId,
        action: 'modifier_group.created',
        targetType: 'modifier_group',
        targetId: created!.id,
        after: { name: created!.name },
        ...requestOrigin(request),
      });

      return reply.code(201).send({
        id: created!.id,
        restaurantId: created!.restaurantId,
        name: created!.name,
        description: created!.description,
        minSelect: created!.minSelect,
        maxSelect: created!.maxSelect,
        isRequired: created!.isRequired,
        sortOrder: created!.sortOrder,
        modifiers: [],
      });
    },
  );

  app.patch(
    '/modifier-groups/:groupId',
    {
      preHandler: [app.authenticate, app.authorize('product.update')],
      schema: {
        tags: ['Catalogue'],
        summary: 'Update a modifier group',
        params: groupParams,
        body: UpdateModifierGroupRequestSchema,
        response: { 200: ModifierGroupSchema, ...errors },
      },
    },
    async (request) => {
      const { groupId } = request.params as { groupId: string };
      const before = await groupInScope(request.auth, groupId);
      const body = request.body as {
        name?: string;
        description?: string | null;
        minSelect?: number;
        maxSelect?: number;
        isRequired?: boolean;
        sortOrder?: number;
      };

      const minSelect = body.minSelect ?? before.minSelect;
      const maxSelect = body.maxSelect ?? before.maxSelect;
      if (minSelect > maxSelect) {
        throw AppError.validation('The request payload is invalid.', [
          { path: 'minSelect', message: 'The minimum cannot exceed the maximum.' },
        ]);
      }

      await db()
        .update(modifierGroups)
        .set({
          ...(body.name !== undefined ? { name: body.name.trim() } : {}),
          ...(body.description !== undefined ? { description: body.description } : {}),
          ...(body.minSelect !== undefined ? { minSelect: body.minSelect } : {}),
          ...(body.maxSelect !== undefined ? { maxSelect: body.maxSelect } : {}),
          ...(body.isRequired !== undefined ? { isRequired: body.isRequired } : {}),
          ...(body.sortOrder !== undefined ? { sortOrder: body.sortOrder } : {}),
        })
        .where(eq(modifierGroups.id, groupId));

      const loaded = await loadModifierGroups(db(), before.organizationId, [groupId]);
      await recordAudit(db(), {
        organizationId: before.organizationId,
        actorId: request.auth!.userId,
        action: 'modifier_group.updated',
        targetType: 'modifier_group',
        targetId: groupId,
        before: { name: before.name },
        ...requestOrigin(request),
      });

      return loaded.get(groupId)!;
    },
  );

  app.delete(
    '/modifier-groups/:groupId',
    {
      preHandler: [app.authenticate, app.authorize('product.delete')],
      schema: {
        tags: ['Catalogue'],
        summary: 'Archive a modifier group',
        params: groupParams,
        response: { 204: { type: 'null' }, ...errors },
      },
    },
    async (request, reply) => {
      const { groupId } = request.params as { groupId: string };
      const before = await groupInScope(request.auth, groupId);

      await db()
        .update(modifierGroups)
        .set({ deletedAt: new Date() })
        .where(eq(modifierGroups.id, groupId));

      await recordAudit(db(), {
        organizationId: before.organizationId,
        actorId: request.auth!.userId,
        action: 'modifier_group.archived',
        targetType: 'modifier_group',
        targetId: groupId,
        before: { name: before.name },
        ...requestOrigin(request),
      });

      return reply.code(204).send();
    },
  );

  app.post(
    '/modifier-groups/:groupId/modifiers',
    {
      preHandler: [app.authenticate, app.authorize('product.create')],
      schema: {
        tags: ['Catalogue'],
        summary: 'Add an option to a modifier group',
        params: groupParams,
        body: UpsertModifierRequestSchema,
        response: { 201: ModifierSchema, ...errors },
      },
    },
    async (request, reply) => {
      const { groupId } = request.params as { groupId: string };
      const group = await groupInScope(request.auth, groupId);
      const body = request.body as {
        name: string;
        priceDelta: string;
        isActive?: boolean;
        sortOrder?: number;
      };

      const [created] = await db()
        .insert(modifiers)
        .values({
          organizationId: group.organizationId,
          groupId,
          name: body.name.trim(),
          priceDelta: body.priceDelta,
          isActive: body.isActive ?? true,
          sortOrder: body.sortOrder ?? 0,
        })
        .returning();

      return reply.code(201).send({
        id: created!.id,
        groupId: created!.groupId,
        name: created!.name,
        priceDelta: formatMoney(parseMoney(created!.priceDelta)),
        isActive: created!.isActive,
        sortOrder: created!.sortOrder,
      });
    },
  );

  app.patch(
    '/modifiers/:modifierId',
    {
      preHandler: [app.authenticate, app.authorize('product.update')],
      schema: {
        tags: ['Catalogue'],
        summary: 'Update a modifier option',
        params: modifierParams,
        body: UpsertModifierRequestSchema,
        response: { 200: ModifierSchema, ...errors },
      },
    },
    async (request) => {
      const { modifierId } = request.params as { modifierId: string };
      const organizationId = requireOrganization(request.auth);
      const [before] = await db()
        .select()
        .from(modifiers)
        .where(and(eq(modifiers.id, modifierId), eq(modifiers.organizationId, organizationId)))
        .limit(1);
      if (!before) throw AppError.notFound('The requested modifier was not found.');

      const body = request.body as {
        name: string;
        priceDelta: string;
        isActive?: boolean;
        sortOrder?: number;
      };

      const [updated] = await db()
        .update(modifiers)
        .set({
          name: body.name.trim(),
          priceDelta: body.priceDelta,
          ...(body.isActive !== undefined ? { isActive: body.isActive } : {}),
          ...(body.sortOrder !== undefined ? { sortOrder: body.sortOrder } : {}),
        })
        .where(eq(modifiers.id, modifierId))
        .returning();

      return {
        id: updated!.id,
        groupId: updated!.groupId,
        name: updated!.name,
        priceDelta: formatMoney(parseMoney(updated!.priceDelta)),
        isActive: updated!.isActive,
        sortOrder: updated!.sortOrder,
      };
    },
  );

  app.delete(
    '/modifiers/:modifierId',
    {
      preHandler: [app.authenticate, app.authorize('product.delete')],
      schema: {
        tags: ['Catalogue'],
        summary: 'Remove a modifier option',
        params: modifierParams,
        response: { 204: { type: 'null' }, ...errors },
      },
    },
    async (request, reply) => {
      const { modifierId } = request.params as { modifierId: string };
      const organizationId = requireOrganization(request.auth);
      const [before] = await db()
        .select()
        .from(modifiers)
        .where(and(eq(modifiers.id, modifierId), eq(modifiers.organizationId, organizationId)))
        .limit(1);
      if (!before) throw AppError.notFound('The requested modifier was not found.');

      // Options are deleted outright: they are referenced by menu snapshots, never by live rows.
      await db().delete(modifiers).where(eq(modifiers.id, modifierId));
      return reply.code(204).send();
    },
  );
}

interface CreateProductBody {
  categoryId: string;
  name: string;
  description?: string | null;
  sku?: string | null;
  basePrice: string;
  taxRateId?: string | null;
  isActive?: boolean;
  isFeatured?: boolean;
  sortOrder?: number;
  stationKind?: 'hot' | 'cold' | 'bar' | 'dessert' | 'pass' | 'other';
  variants?: { name: string; price: string; isDefault?: boolean }[];
  modifierGroupIds?: string[];
  imageAssetId?: string | null;
}

type CategoryRow = typeof categories.$inferSelect;
type TaxRateRow = typeof taxRates.$inferSelect;

function serializeCategory(row: CategoryRow, productCount: number) {
  return {
    id: row.id,
    restaurantId: row.restaurantId,
    name: row.name,
    description: row.description,
    sortOrder: row.sortOrder,
    isActive: row.isActive,
    productCount,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

function serializeTaxRate(row: TaxRateRow) {
  return {
    id: row.id,
    restaurantId: row.restaurantId,
    name: row.name,
    rate: row.rate,
    isInclusive: row.isInclusive,
    isDefault: row.isDefault,
  };
}

/** Case-insensitive equality, with the value bound as a parameter rather than interpolated. */
function sqlLowerEquals(column: typeof categories.name, value: string) {
  return eq(sql`lower(${column})`, value.trim().toLowerCase());
}

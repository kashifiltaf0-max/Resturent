import {
  AddMenuItemsRequestSchema,
  CreateMenuRequestSchema,
  ErrorEnvelope,
  MenuDetailSchema,
  MenuItemPatchSchema,
  MenuListResponseSchema,
  MenuSummarySchema,
  MenuVersionDetailSchema,
  MenuVersionListResponseSchema,
  PricePreviewRequestSchema,
  PricePreviewResponseSchema,
  PublishMenuRequestSchema,
  PublishMenuResponseSchema,
  SetMenuCategoriesRequestSchema,
  UpdateMenuRequestSchema,
} from '@restaurant-os/contracts';
import {
  branchProductOverrides,
  branchSettings,
  branches,
  categories,
  menuCategories,
  menuItems,
  menuVersions,
  menus,
  modifiers as modifierOptions,
  organizations,
  productModifierGroups,
  products,
  productVariants,
  restaurants,
} from '@restaurant-os/database';
import { and, asc, count, desc, eq, inArray, isNull, sql } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';

import { recordAudit, requestOrigin } from '../../platform/audit/record';
import { AppError } from '../../platform/errors/app-error';
import {
  assertBranchAccess,
  requireOrganization,
  type AuthContext,
} from '../../platform/http/context';
import { applyRate, formatMoney, multiply, parseMoney, parseRate } from '../../platform/money';
import { loadModifierGroups, loadVariants } from '../catalog/catalog.service';
import {
  buildMenuDocument,
  resolveTaxRate,
  validateMenuForPublish,
  type MenuSnapshot,
} from './menus.service';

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

const menuParams = {
  type: 'object',
  properties: { menuId: { type: 'string', format: 'uuid' } },
  required: ['menuId'],
} as const;

const menuItemParams = {
  type: 'object',
  properties: {
    menuId: { type: 'string', format: 'uuid' },
    itemId: { type: 'string', format: 'uuid' },
  },
  required: ['menuId', 'itemId'],
} as const;

const versionParams = {
  type: 'object',
  properties: {
    menuId: { type: 'string', format: 'uuid' },
    versionId: { type: 'string', format: 'uuid' },
  },
  required: ['menuId', 'versionId'],
} as const;

export async function menuRoutes(app: FastifyInstance): Promise<void> {
  const db = () => app.database!.db;

  /* --------------------------------------------------------------------------------------------
   * Scope helpers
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

  async function menuInScope(auth: AuthContext | null, menuId: string) {
    const organizationId = requireOrganization(auth);
    const [row] = await db()
      .select()
      .from(menus)
      .where(and(eq(menus.id, menuId), isNull(menus.deletedAt)))
      .limit(1);
    if (!row || row.organizationId !== organizationId) {
      throw AppError.notFound('The requested menu was not found.');
    }
    return row;
  }

  /* --------------------------------------------------------------------------------------------
   * Menus
   * ------------------------------------------------------------------------------------------ */

  app.get(
    '/restaurants/:restaurantId/menus',
    {
      preHandler: [app.authenticate, app.authorize('menu.read')],
      schema: {
        tags: ['Menus'],
        summary: 'List menus of a restaurant',
        params: restaurantParams,
        response: { 200: MenuListResponseSchema, ...errors },
      },
    },
    async (request) => {
      const { restaurantId } = request.params as { restaurantId: string };
      const restaurant = await restaurantInScope(request.auth, restaurantId);

      const rows = await db()
        .select()
        .from(menus)
        .where(
          and(
            eq(menus.restaurantId, restaurantId),
            eq(menus.organizationId, restaurant.organizationId),
            isNull(menus.deletedAt),
          ),
        )
        .orderBy(desc(menus.updatedAt));

      const counts =
        rows.length > 0
          ? await db()
              .select({ menuId: menuItems.menuId, value: count(menuItems.id) })
              .from(menuItems)
              .where(
                inArray(
                  menuItems.menuId,
                  rows.map((row) => row.id),
                ),
              )
              .groupBy(menuItems.menuId)
          : [];
      const countByMenu = new Map(counts.map((row) => [row.menuId, Number(row.value)]));

      const versions = await loadPublishedVersions(rows.map((row) => row.publishedVersionId));

      return {
        data: rows.map((row) => ({
          id: row.id,
          restaurantId: row.restaurantId,
          name: row.name,
          description: row.description,
          status: row.status,
          publishedVersion: row.publishedVersionId
            ? (versions.get(row.publishedVersionId) ?? null)
            : null,
          publishedAt: row.publishedAt?.toISOString() ?? null,
          itemCount: countByMenu.get(row.id) ?? 0,
          updatedAt: row.updatedAt.toISOString(),
        })),
      };
    },
  );

  app.post(
    '/restaurants/:restaurantId/menus',
    {
      preHandler: [app.authenticate, app.authorize('menu.create')],
      schema: {
        tags: ['Menus'],
        summary: 'Create a menu (draft)',
        params: restaurantParams,
        body: CreateMenuRequestSchema,
        response: { 201: MenuSummarySchema, ...errors },
      },
    },
    async (request, reply) => {
      const { restaurantId } = request.params as { restaurantId: string };
      const restaurant = await restaurantInScope(request.auth, restaurantId);
      const body = request.body as { name: string; description?: string | null };

      const [duplicate] = await db()
        .select({ id: menus.id })
        .from(menus)
        .where(
          and(
            eq(menus.restaurantId, restaurantId),
            isNull(menus.deletedAt),
            eq(sqlLower(menus.name), body.name.trim().toLowerCase()),
          ),
        )
        .limit(1);
      if (duplicate) throw AppError.conflict('A menu with that name already exists.');

      const [created] = await db()
        .insert(menus)
        .values({
          organizationId: restaurant.organizationId,
          restaurantId,
          name: body.name.trim(),
          description: body.description ?? null,
          status: 'draft',
        })
        .returning();

      await recordAudit(db(), {
        organizationId: restaurant.organizationId,
        actorId: request.auth!.userId,
        action: 'menu.created',
        targetType: 'menu',
        targetId: created!.id,
        after: { name: created!.name },
        ...requestOrigin(request),
      });

      return reply.code(201).send({
        id: created!.id,
        restaurantId,
        name: created!.name,
        description: created!.description,
        status: created!.status,
        publishedVersion: null,
        publishedAt: null,
        itemCount: 0,
        updatedAt: created!.updatedAt.toISOString(),
      });
    },
  );

  app.get(
    '/menus/:menuId',
    {
      preHandler: [app.authenticate, app.authorize('menu.read')],
      schema: {
        tags: ['Menus'],
        summary: 'Menu detail with sections and items',
        params: menuParams,
        response: { 200: MenuDetailSchema, ...errors },
      },
    },
    async (request) => {
      const { menuId } = request.params as { menuId: string };
      const menu = await menuInScope(request.auth, menuId);
      return loadMenuDetail(menu);
    },
  );

  app.patch(
    '/menus/:menuId',
    {
      preHandler: [app.authenticate, app.authorize('menu.update')],
      schema: {
        tags: ['Menus'],
        summary: 'Rename or archive a menu',
        params: menuParams,
        body: UpdateMenuRequestSchema,
        response: { 200: MenuSummarySchema, ...errors },
      },
    },
    async (request) => {
      const { menuId } = request.params as { menuId: string };
      const before = await menuInScope(request.auth, menuId);
      const body = request.body as { name?: string; description?: string | null; status?: string };

      const [updated] = await db()
        .update(menus)
        .set({
          ...(body.name !== undefined ? { name: body.name.trim() } : {}),
          ...(body.description !== undefined ? { description: body.description } : {}),
          ...(body.status !== undefined ? { status: body.status } : {}),
        })
        .where(eq(menus.id, menuId))
        .returning();

      await recordAudit(db(), {
        organizationId: before.organizationId,
        actorId: request.auth!.userId,
        action: body.status === 'archived' ? 'menu.archived' : 'menu.updated',
        targetType: 'menu',
        targetId: menuId,
        before: { name: before.name, status: before.status },
        after: { name: updated!.name, status: updated!.status },
        ...requestOrigin(request),
      });

      const [{ value } = { value: 0 }] = await db()
        .select({ value: count(menuItems.id) })
        .from(menuItems)
        .where(eq(menuItems.menuId, menuId));

      const version = updated!.publishedVersionId
        ? (await loadPublishedVersions([updated!.publishedVersionId])).get(
            updated!.publishedVersionId,
          )
        : null;

      return {
        id: updated!.id,
        restaurantId: updated!.restaurantId,
        name: updated!.name,
        description: updated!.description,
        status: updated!.status,
        publishedVersion: version ?? null,
        publishedAt: updated!.publishedAt?.toISOString() ?? null,
        itemCount: Number(value),
        updatedAt: updated!.updatedAt.toISOString(),
      };
    },
  );

  app.delete(
    '/menus/:menuId',
    {
      preHandler: [app.authenticate, app.authorize('menu.delete')],
      schema: {
        tags: ['Menus'],
        summary: 'Archive a menu',
        params: menuParams,
        response: { 204: { type: 'null' }, ...errors },
      },
    },
    async (request, reply) => {
      const { menuId } = request.params as { menuId: string };
      const before = await menuInScope(request.auth, menuId);

      await db()
        .update(menus)
        .set({ status: 'archived', deletedAt: new Date() })
        .where(eq(menus.id, menuId));

      // A branch pointed at this menu falls back to the restaurant's published menu.
      await db()
        .update(branchSettings)
        .set({ menuId: null })
        .where(eq(branchSettings.menuId, menuId));

      await recordAudit(db(), {
        organizationId: before.organizationId,
        actorId: request.auth!.userId,
        action: 'menu.archived',
        targetType: 'menu',
        targetId: menuId,
        before: { name: before.name },
        ...requestOrigin(request),
      });

      return reply.code(204).send();
    },
  );

  /* --------------------------------------------------------------------------------------------
   * Sections and items
   * ------------------------------------------------------------------------------------------ */

  app.put(
    '/menus/:menuId/categories',
    {
      preHandler: [app.authenticate, app.authorize('menu.update')],
      schema: {
        tags: ['Menus'],
        summary: 'Set the sections of a menu, in order',
        params: menuParams,
        body: SetMenuCategoriesRequestSchema,
        response: { 200: MenuDetailSchema, ...errors },
      },
    },
    async (request) => {
      const { menuId } = request.params as { menuId: string };
      const menu = await menuInScope(request.auth, menuId);
      const { categoryIds } = request.body as { categoryIds: string[] };

      if (categoryIds.length > 0) {
        const rows = await db()
          .select({ id: categories.id, restaurantId: categories.restaurantId })
          .from(categories)
          .where(
            and(
              inArray(categories.id, categoryIds),
              eq(categories.organizationId, menu.organizationId),
              isNull(categories.deletedAt),
            ),
          );
        if (rows.length !== categoryIds.length) {
          throw AppError.validation('The request payload is invalid.', [
            { path: 'categoryIds', message: 'One or more categories were not found.' },
          ]);
        }
        if (rows.some((row) => row.restaurantId !== menu.restaurantId)) {
          throw AppError.validation('The request payload is invalid.', [
            { path: 'categoryIds', message: 'A category belongs to another restaurant.' },
          ]);
        }
      }

      await db().transaction(async (tx) => {
        const existing = await tx
          .select({ categoryId: menuCategories.categoryId })
          .from(menuCategories)
          .where(eq(menuCategories.menuId, menuId));
        const kept = new Set(categoryIds);

        // Removing a section also removes its items from this menu; the products are untouched.
        const removed = existing
          .filter((row) => !kept.has(row.categoryId))
          .map((row) => row.categoryId);
        if (removed.length > 0) {
          const itemsToDrop = await tx
            .select({ id: menuItems.id, productId: menuItems.productId })
            .from(menuItems)
            .where(eq(menuItems.menuId, menuId));
          const productsInRemoved = await tx
            .select({ id: products.id })
            .from(products)
            .where(inArray(products.categoryId, removed));
          const dropIds = new Set(productsInRemoved.map((row) => row.id));
          const dropItemIds = itemsToDrop
            .filter((row) => dropIds.has(row.productId))
            .map((row) => row.id);
          if (dropItemIds.length > 0) {
            await tx.delete(menuItems).where(inArray(menuItems.id, dropItemIds));
          }
          await tx
            .delete(menuCategories)
            .where(
              and(eq(menuCategories.menuId, menuId), inArray(menuCategories.categoryId, removed)),
            );
        }

        for (const [index, categoryId] of categoryIds.entries()) {
          await tx
            .insert(menuCategories)
            .values({ organizationId: menu.organizationId, menuId, categoryId, sortOrder: index })
            .onConflictDoUpdate({
              target: [menuCategories.menuId, menuCategories.categoryId],
              set: { sortOrder: index, updatedAt: new Date() },
            });
        }
      });

      return loadMenuDetail(menu);
    },
  );

  app.post(
    '/menus/:menuId/items',
    {
      preHandler: [app.authenticate, app.authorize('menu.update')],
      schema: {
        tags: ['Menus'],
        summary: 'Add products to a menu',
        params: menuParams,
        body: AddMenuItemsRequestSchema,
        response: { 200: MenuDetailSchema, ...errors },
      },
    },
    async (request) => {
      const { menuId } = request.params as { menuId: string };
      const menu = await menuInScope(request.auth, menuId);
      const { productIds } = request.body as { productIds: string[] };

      const rows = await db()
        .select({ id: products.id, categoryId: products.categoryId })
        .from(products)
        .where(
          and(
            inArray(products.id, productIds),
            eq(products.organizationId, menu.organizationId),
            eq(products.restaurantId, menu.restaurantId),
            isNull(products.deletedAt),
          ),
        );
      if (rows.length !== productIds.length) {
        throw AppError.validation('The request payload is invalid.', [
          {
            path: 'productIds',
            message: 'One or more products were not found on this restaurant.',
          },
        ]);
      }

      await db().transaction(async (tx) => {
        const sections = await tx
          .select({ categoryId: menuCategories.categoryId, sortOrder: menuCategories.sortOrder })
          .from(menuCategories)
          .where(eq(menuCategories.menuId, menuId));
        const sectionIds = new Set(sections.map((row) => row.categoryId));

        // Adding an item implies its section is on the menu: otherwise it would be invisible.
        const missing = [...new Set(rows.map((row) => row.categoryId))].filter(
          (categoryId) => !sectionIds.has(categoryId),
        );
        for (const categoryId of missing) {
          await tx
            .insert(menuCategories)
            .values({
              organizationId: menu.organizationId,
              menuId,
              categoryId,
              sortOrder: sections.length + missing.indexOf(categoryId),
            })
            .onConflictDoNothing();
        }

        const existing = await tx
          .select({ productId: menuItems.productId, sortOrder: menuItems.sortOrder })
          .from(menuItems)
          .where(eq(menuItems.menuId, menuId));
        const existingIds = new Set(existing.map((row) => row.productId));
        let nextSort = existing.reduce((max, row) => Math.max(max, row.sortOrder), 0) + 1;

        const toInsert = rows.filter((row) => !existingIds.has(row.id));
        if (toInsert.length > 0) {
          await tx.insert(menuItems).values(
            toInsert.map((row) => ({
              organizationId: menu.organizationId,
              menuId,
              productId: row.id,
              sortOrder: nextSort++,
            })),
          );
        }
      });

      return loadMenuDetail(menu);
    },
  );

  app.patch(
    '/menus/:menuId/items/:itemId',
    {
      preHandler: [app.authenticate, app.authorize('menu.update')],
      schema: {
        tags: ['Menus'],
        summary: 'Change an item price, visibility or order',
        params: menuItemParams,
        body: MenuItemPatchSchema,
        response: { 200: MenuDetailSchema, ...errors },
      },
    },
    async (request) => {
      const { menuId, itemId } = request.params as { menuId: string; itemId: string };
      const menu = await menuInScope(request.auth, menuId);
      const body = request.body as {
        priceOverride?: string | null;
        isVisible?: boolean;
        sortOrder?: number;
      };

      const [item] = await db()
        .select()
        .from(menuItems)
        .where(and(eq(menuItems.id, itemId), eq(menuItems.menuId, menuId)))
        .limit(1);
      if (!item) throw AppError.notFound('The requested menu item was not found.');

      await db()
        .update(menuItems)
        .set({
          ...(body.priceOverride !== undefined ? { priceOverride: body.priceOverride } : {}),
          ...(body.isVisible !== undefined ? { isVisible: body.isVisible } : {}),
          ...(body.sortOrder !== undefined ? { sortOrder: body.sortOrder } : {}),
        })
        .where(eq(menuItems.id, itemId));

      return loadMenuDetail(menu);
    },
  );

  app.delete(
    '/menus/:menuId/items/:itemId',
    {
      preHandler: [app.authenticate, app.authorize('menu.update')],
      schema: {
        tags: ['Menus'],
        summary: 'Remove an item from a menu',
        params: menuItemParams,
        response: { 200: MenuDetailSchema, ...errors },
      },
    },
    async (request) => {
      const { menuId, itemId } = request.params as { menuId: string; itemId: string };
      const menu = await menuInScope(request.auth, menuId);

      await db()
        .delete(menuItems)
        .where(and(eq(menuItems.id, itemId), eq(menuItems.menuId, menuId)));

      return loadMenuDetail(menu);
    },
  );

  /* --------------------------------------------------------------------------------------------
   * Publishing and versions
   * ------------------------------------------------------------------------------------------ */

  app.post(
    '/menus/:menuId/publish',
    {
      preHandler: [app.authenticate, app.authorize('menu.publish')],
      schema: {
        tags: ['Menus'],
        summary: 'Publish a menu version',
        params: menuParams,
        body: PublishMenuRequestSchema,
        response: { 201: PublishMenuResponseSchema, ...errors },
      },
    },
    async (request, reply) => {
      const { menuId } = request.params as { menuId: string };
      const menu = await menuInScope(request.auth, menuId);
      const body = (request.body ?? {}) as { note?: string };

      if (menu.status === 'archived') {
        throw AppError.conflict('An archived menu cannot be published.');
      }

      const snapshot = await buildMenuDocument(db(), menu.organizationId, menuId);
      const validation = validateMenuForPublish(snapshot);
      if (!validation.ok) {
        throw AppError.validation(
          'This menu is not ready to publish. Fix the listed problems and try again.',
          validation.problems,
        );
      }

      const published = await db().transaction(async (tx) => {
        const [{ value } = { value: 0 }] = await tx
          .select({ value: count(menuVersions.id) })
          .from(menuVersions)
          .where(eq(menuVersions.menuId, menuId));
        const version = Number(value) + 1;
        const publishedAt = new Date();

        const [row] = await tx
          .insert(menuVersions)
          .values({
            organizationId: menu.organizationId,
            menuId,
            version,
            snapshot: snapshot as unknown as Record<string, unknown>,
            note: body.note ?? null,
            publishedBy: request.auth!.userId,
            publishedAt,
          })
          .returning();

        await tx
          .update(menus)
          .set({ status: 'published', publishedVersionId: row!.id, publishedAt })
          .where(eq(menus.id, menuId));

        return row!;
      });

      await recordAudit(db(), {
        organizationId: menu.organizationId,
        actorId: request.auth!.userId,
        action: 'menu.published',
        targetType: 'menu',
        targetId: menuId,
        after: { version: published.version, items: validation.itemCount },
        ...requestOrigin(request),
      });

      return reply.code(201).send({
        menuId,
        version: published.version,
        versionId: published.id,
        publishedAt: published.publishedAt.toISOString(),
        itemCount: validation.itemCount,
        categoryCount: validation.categoryCount,
      });
    },
  );

  app.get(
    '/menus/:menuId/versions',
    {
      preHandler: [app.authenticate, app.authorize('menu.read')],
      schema: {
        tags: ['Menus'],
        summary: 'Published versions of a menu',
        params: menuParams,
        response: { 200: MenuVersionListResponseSchema, ...errors },
      },
    },
    async (request) => {
      const { menuId } = request.params as { menuId: string };
      await menuInScope(request.auth, menuId);

      const rows = await db()
        .select()
        .from(menuVersions)
        .where(eq(menuVersions.menuId, menuId))
        .orderBy(desc(menuVersions.version));

      return {
        data: rows.map((row) => ({
          id: row.id,
          version: row.version,
          note: row.note,
          publishedAt: row.publishedAt.toISOString(),
          itemCount: countSnapshotItems(row.snapshot as unknown as MenuSnapshot),
        })),
      };
    },
  );

  app.get(
    '/menus/:menuId/versions/:versionId',
    {
      preHandler: [app.authenticate, app.authorize('menu.read')],
      schema: {
        tags: ['Menus'],
        summary: 'One published version, with its frozen document',
        params: versionParams,
        response: { 200: MenuVersionDetailSchema, ...errors },
      },
    },
    async (request) => {
      const { menuId, versionId } = request.params as { menuId: string; versionId: string };
      await menuInScope(request.auth, menuId);

      const [row] = await db()
        .select()
        .from(menuVersions)
        .where(and(eq(menuVersions.id, versionId), eq(menuVersions.menuId, menuId)))
        .limit(1);
      if (!row) throw AppError.notFound('The requested menu version was not found.');

      return {
        id: row.id,
        version: row.version,
        note: row.note,
        publishedAt: row.publishedAt.toISOString(),
        itemCount: countSnapshotItems(row.snapshot as unknown as MenuSnapshot),
        snapshot: row.snapshot,
      };
    },
  );

  /* --------------------------------------------------------------------------------------------
   * Server-side pricing
   * ------------------------------------------------------------------------------------------ */

  app.post(
    '/menus/:menuId/price-preview',
    {
      preHandler: [app.authenticate, app.authorize('menu.read')],
      schema: {
        tags: ['Menus'],
        summary: 'Price a basket with this menu (authoritative)',
        params: menuParams,
        body: PricePreviewRequestSchema,
        response: { 200: PricePreviewResponseSchema, ...errors },
      },
    },
    async (request) => {
      const { menuId } = request.params as { menuId: string };
      const menu = await menuInScope(request.auth, menuId);
      const body = request.body as PricePreviewBody;

      const overrides = body.branchId
        ? await db()
            .select()
            .from(branchProductOverrides)
            .where(eq(branchProductOverrides.branchId, body.branchId))
        : [];
      const overrideByProduct = new Map(overrides.map((row) => [row.productId, row]));

      return priceBasket(app, menu, body, overrideByProduct);
    },
  );

  /* --------------------------------------------------------------------------------------------
   * Branch-level differences
   * ------------------------------------------------------------------------------------------ */

  app.get(
    '/branches/:branchId/product-overrides',
    {
      preHandler: [app.authenticate, app.authorize('menu.read')],
      schema: {
        tags: ['Menus'],
        summary: 'Per-branch price and availability overrides',
        params: {
          type: 'object',
          properties: { branchId: { type: 'string', format: 'uuid' } },
          required: ['branchId'],
        },
        response: {
          200: {
            type: 'object',
            properties: {
              data: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    productId: { type: 'string' },
                    productName: { type: 'string' },
                    price: { type: ['string', 'null'] },
                    basePrice: { type: 'string' },
                    isAvailable: { type: 'boolean' },
                    isVisible: { type: 'boolean' },
                  },
                  required: ['productId', 'productName', 'basePrice', 'isAvailable', 'isVisible'],
                },
              },
            },
            required: ['data'],
          },
          ...errors,
        },
      },
    },
    async (request) => {
      const { branchId } = request.params as { branchId: string };
      const branch = await branchInScope(request.auth, branchId);

      const rows = await db()
        .select({
          productId: products.id,
          productName: products.name,
          basePrice: products.basePrice,
          price: branchProductOverrides.price,
          isAvailable: branchProductOverrides.isAvailable,
          isVisible: branchProductOverrides.isVisible,
        })
        .from(products)
        .leftJoin(
          branchProductOverrides,
          and(
            eq(branchProductOverrides.productId, products.id),
            eq(branchProductOverrides.branchId, branchId),
          ),
        )
        .where(
          and(
            eq(products.restaurantId, branch.restaurantId),
            eq(products.organizationId, branch.organizationId),
            isNull(products.deletedAt),
          ),
        )
        .orderBy(asc(products.name));

      return {
        data: rows.map((row) => ({
          productId: row.productId,
          productName: row.productName,
          price: row.price ? formatMoney(parseMoney(row.price)) : null,
          basePrice: formatMoney(parseMoney(row.basePrice)),
          isAvailable: row.isAvailable ?? true,
          isVisible: row.isVisible ?? true,
        })),
      };
    },
  );

  app.put(
    '/branches/:branchId/product-overrides/:productId',
    {
      preHandler: [app.authenticate, app.authorize('menu.publish')],
      schema: {
        tags: ['Menus'],
        summary: 'Set one branch override',
        params: {
          type: 'object',
          properties: {
            branchId: { type: 'string', format: 'uuid' },
            productId: { type: 'string', format: 'uuid' },
          },
          required: ['branchId', 'productId'],
        },
        body: {
          type: 'object',
          properties: {
            price: { type: ['string', 'null'], pattern: '^-?\\d{1,10}(\\.\\d{1,4})?$' },
            isAvailable: { type: 'boolean' },
            isVisible: { type: 'boolean' },
          },
          additionalProperties: false,
        },
        response: {
          200: {
            type: 'object',
            properties: { productId: { type: 'string' }, updated: { type: 'boolean' } },
            required: ['productId', 'updated'],
          },
          ...errors,
        },
      },
    },
    async (request) => {
      const { branchId, productId } = request.params as { branchId: string; productId: string };
      const branch = await branchInScope(request.auth, branchId);
      const body = request.body as {
        price?: string | null;
        isAvailable?: boolean;
        isVisible?: boolean;
      };

      const [product] = await db()
        .select({ id: products.id, restaurantId: products.restaurantId })
        .from(products)
        .where(
          and(
            eq(products.id, productId),
            eq(products.organizationId, branch.organizationId),
            isNull(products.deletedAt),
          ),
        )
        .limit(1);
      if (!product || product.restaurantId !== branch.restaurantId) {
        throw AppError.notFound('The requested product was not found.');
      }

      await db()
        .insert(branchProductOverrides)
        .values({
          organizationId: branch.organizationId,
          branchId,
          productId,
          price: body.price ?? null,
          isAvailable: body.isAvailable ?? true,
          isVisible: body.isVisible ?? true,
        })
        .onConflictDoUpdate({
          target: [branchProductOverrides.branchId, branchProductOverrides.productId],
          set: {
            ...(body.price !== undefined ? { price: body.price } : {}),
            ...(body.isAvailable !== undefined ? { isAvailable: body.isAvailable } : {}),
            ...(body.isVisible !== undefined ? { isVisible: body.isVisible } : {}),
            updatedAt: new Date(),
          },
        });

      await recordAudit(db(), {
        organizationId: branch.organizationId,
        branchId,
        actorId: request.auth!.userId,
        action: 'branch.product_override_set',
        targetType: 'product',
        targetId: productId,
        after: { price: body.price ?? null, isAvailable: body.isAvailable ?? true },
        ...requestOrigin(request),
      });

      return { productId, updated: true };
    },
  );

  app.delete(
    '/branches/:branchId/product-overrides/:productId',
    {
      preHandler: [app.authenticate, app.authorize('menu.publish')],
      schema: {
        tags: ['Menus'],
        summary: 'Remove a branch override (back to the menu price)',
        params: {
          type: 'object',
          properties: {
            branchId: { type: 'string', format: 'uuid' },
            productId: { type: 'string', format: 'uuid' },
          },
          required: ['branchId', 'productId'],
        },
        response: { 204: { type: 'null' }, ...errors },
      },
    },
    async (request, reply) => {
      const { branchId, productId } = request.params as { branchId: string; productId: string };
      const branch = await branchInScope(request.auth, branchId);

      await db()
        .delete(branchProductOverrides)
        .where(
          and(
            eq(branchProductOverrides.branchId, branchId),
            eq(branchProductOverrides.productId, productId),
          ),
        );

      await recordAudit(db(), {
        organizationId: branch.organizationId,
        branchId,
        actorId: request.auth!.userId,
        action: 'branch.product_override_removed',
        targetType: 'product',
        targetId: productId,
        ...requestOrigin(request),
      });

      return reply.code(204).send();
    },
  );

  /* ------------------------------------------------------------------------------------------
   * Helpers
   * ---------------------------------------------------------------------------------------- */

  async function branchInScope(auth: AuthContext | null, branchId: string) {
    const organizationId = requireOrganization(auth);
    const [row] = await db()
      .select()
      .from(branches)
      .where(and(eq(branches.id, branchId), isNull(branches.deletedAt)))
      .limit(1);
    if (!row || row.organizationId !== organizationId) {
      throw AppError.notFound('The requested branch was not found.');
    }
    assertBranchAccess(auth!, branchId);
    return row;
  }

  async function loadPublishedVersions(ids: (string | null)[]) {
    const wanted = ids.filter((id): id is string => Boolean(id));
    if (wanted.length === 0) return new Map<string, number>();
    const rows = await db()
      .select({ id: menuVersions.id, version: menuVersions.version })
      .from(menuVersions)
      .where(inArray(menuVersions.id, wanted));
    return new Map(rows.map((row) => [row.id, row.version]));
  }

  /** Rebuilds the editable view: sections in order, items with their catalogue detail. */
  async function loadMenuDetail(menu: typeof menus.$inferSelect) {
    const [restaurant] = await db()
      .select({ name: restaurants.name })
      .from(restaurants)
      .where(eq(restaurants.id, menu.restaurantId))
      .limit(1);

    const sections = await db()
      .select({
        categoryId: menuCategories.categoryId,
        sortOrder: menuCategories.sortOrder,
        name: categories.name,
        description: categories.description,
      })
      .from(menuCategories)
      .innerJoin(categories, eq(categories.id, menuCategories.categoryId))
      .where(and(eq(menuCategories.menuId, menu.id), isNull(categories.deletedAt)))
      .orderBy(asc(menuCategories.sortOrder), asc(categories.name));

    const items = await db()
      .select({
        id: menuItems.id,
        productId: menuItems.productId,
        priceOverride: menuItems.priceOverride,
        isVisible: menuItems.isVisible,
        sortOrder: menuItems.sortOrder,
        categoryId: products.categoryId,
        name: products.name,
        description: products.description,
        basePrice: products.basePrice,
        isActive: products.isActive,
        isFeatured: products.isFeatured,
        imageAssetId: products.imageAssetId,
      })
      .from(menuItems)
      .innerJoin(products, eq(products.id, menuItems.productId))
      .where(and(eq(menuItems.menuId, menu.id), isNull(products.deletedAt)))
      .orderBy(asc(menuItems.sortOrder), asc(products.name));

    const productIds = items.map((item) => item.productId);
    const variants = await loadVariants(db(), menu.organizationId, productIds);
    const groups = await loadModifierGroups(db(), menu.organizationId);

    const groupLinks = productIds.length
      ? await db()
          .select({
            productId: productModifierGroups.productId,
            groupId: productModifierGroups.groupId,
          })
          .from(productModifierGroups)
          .where(inArray(productModifierGroups.productId, productIds))
          .orderBy(asc(productModifierGroups.sortOrder))
      : [];
    const groupsByProduct = new Map<string, string[]>();
    for (const link of groupLinks) {
      const list = groupsByProduct.get(link.productId) ?? [];
      list.push(link.groupId);
      groupsByProduct.set(link.productId, list);
    }

    const version = menu.publishedVersionId
      ? (await loadPublishedVersions([menu.publishedVersionId])).get(menu.publishedVersionId)
      : null;

    return {
      id: menu.id,
      restaurantId: menu.restaurantId,
      restaurantName: restaurant?.name ?? '',
      name: menu.name,
      description: menu.description,
      status: menu.status,
      publishedVersion: version ?? null,
      publishedAt: menu.publishedAt?.toISOString() ?? null,
      categories: sections.map((section) => ({
        categoryId: section.categoryId,
        name: section.name,
        description: section.description,
        sortOrder: section.sortOrder,
        items: items
          .filter((item) => item.categoryId === section.categoryId)
          .map((item) => ({
            id: item.id,
            productId: item.productId,
            categoryId: item.categoryId,
            name: item.name,
            description: item.description,
            price: formatMoney(parseMoney(item.priceOverride ?? item.basePrice)),
            basePrice: formatMoney(parseMoney(item.basePrice)),
            priceOverride: item.priceOverride ? formatMoney(parseMoney(item.priceOverride)) : null,
            isVisible: item.isVisible,
            isActive: item.isActive,
            isFeatured: item.isFeatured,
            sortOrder: item.sortOrder,
            imageUrl: item.imageAssetId ? `/api/v1/assets/${item.imageAssetId}` : null,
            variants: variants.get(item.productId) ?? [],
            modifierGroups: (groupsByProduct.get(item.productId) ?? [])
              .map((groupId) => groups.get(groupId))
              .filter((group): group is NonNullable<typeof group> => Boolean(group)),
          })),
      })),
      updatedAt: menu.updatedAt.toISOString(),
    };
  }

  /**
   * Prices a basket. This is the authoritative answer: the client's arithmetic is a rendering detail,
   * and the server decides what a guest owes.
   */
  async function priceBasket(
    instance: FastifyInstance,
    menu: typeof menus.$inferSelect,
    body: PricePreviewBody,
    overrideByProduct: Map<string, typeof branchProductOverrides.$inferSelect>,
  ) {
    const [branch] = body.branchId
      ? await db().select().from(branches).where(eq(branches.id, body.branchId)).limit(1)
      : [];

    if (body.branchId && !branch) throw AppError.notFound('The requested branch was not found.');

    const settings = body.branchId
      ? (
          await db()
            .select()
            .from(branchSettings)
            .where(eq(branchSettings.branchId, body.branchId))
            .limit(1)
        )[0]
      : undefined;

    const taxRate = await resolveTaxRate(db(), menu.organizationId, menu.restaurantId);

    const [organization] = await db()
      .select({ baseCurrency: organizations.baseCurrency })
      .from(organizations)
      .where(eq(organizations.id, menu.organizationId))
      .limit(1);

    const lines = [] as {
      productId: string;
      variantId: string | null;
      name: string;
      unitPrice: string;
      quantity: number;
      lineTotal: string;
      modifiers: { id: string; name: string; priceDelta: string }[];
    }[];

    const productIds = body.lines.map((line) => line.productId);
    const productRows = await db()
      .select()
      .from(products)
      .where(and(inArray(products.id, productIds), isNull(products.deletedAt)));
    const productById = new Map(productRows.map((row) => [row.id, row]));

    // Only products that are actually on this menu can be priced through it.
    const onMenu = await db()
      .select({
        productId: menuItems.productId,
        priceOverride: menuItems.priceOverride,
        isVisible: menuItems.isVisible,
      })
      .from(menuItems)
      .where(eq(menuItems.menuId, menu.id));
    const menuItemByProduct = new Map(onMenu.map((row) => [row.productId, row]));

    const groupIds = new Set<string>();
    const modifierIds = new Set<string>();
    for (const line of body.lines) for (const id of line.modifierIds ?? []) modifierIds.add(id);

    const modifierRows = modifierIds.size
      ? await db()
          .select()
          .from(modifierOptions)
          .where(inArray(modifierOptions.id, [...modifierIds]))
      : [];
    const modifierById = new Map(modifierRows.map((row) => [row.id, row]));
    for (const row of modifierRows) groupIds.add(row.groupId);

    const variantIds = body.lines
      .map((line) => line.variantId)
      .filter((id): id is string => Boolean(id));
    const variantRows = variantIds.length
      ? await db().select().from(productVariants).where(inArray(productVariants.id, variantIds))
      : [];
    const variantById = new Map(variantRows.map((row) => [row.id, row]));

    let subtotal = 0n;

    for (const line of body.lines) {
      const product = productById.get(line.productId);
      const menuItem = menuItemByProduct.get(line.productId);
      if (!product || !menuItem) {
        throw AppError.validation('The request payload is invalid.', [
          { path: 'lines', message: `Product ${line.productId} is not on this menu.` },
        ]);
      }
      if (!menuItem.isVisible || !product.isActive) {
        throw AppError.conflict(`"${product.name}" is not available right now.`);
      }

      const override = overrideByProduct.get(line.productId);
      if (override && !override.isAvailable) {
        throw AppError.conflict(`"${product.name}" is sold out at this branch.`);
      }

      const base = override?.price ?? menuItem.priceOverride ?? product.basePrice;

      let unit = parseMoney(base);
      let variantId: string | null = null;
      if (line.variantId) {
        const variant = variantById.get(line.variantId);
        if (!variant || variant.productId !== product.id) {
          throw AppError.validation('The request payload is invalid.', [
            {
              path: 'lines',
              message: `Variant ${line.variantId} does not belong to that product.`,
            },
          ]);
        }
        unit = parseMoney(variant.price);
        variantId = variant.id;
      }

      const chosenModifiers = (line.modifierIds ?? []).map((id) => {
        const modifier = modifierById.get(id);
        if (!modifier) {
          throw AppError.validation('The request payload is invalid.', [
            { path: 'lines', message: `Modifier ${id} was not found.` },
          ]);
        }
        if (!modifier.isActive) {
          throw AppError.conflict(`"${modifier.name}" is no longer offered.`);
        }
        return modifier;
      });

      for (const modifier of chosenModifiers) unit += parseMoney(modifier.priceDelta);

      const lineTotal = multiply(unit, line.quantity);
      subtotal += lineTotal;

      lines.push({
        productId: product.id,
        variantId,
        name: product.name,
        unitPrice: formatMoney(unit),
        quantity: line.quantity,
        lineTotal: formatMoney(lineTotal),
        modifiers: chosenModifiers.map((modifier) => ({
          id: modifier.id,
          name: modifier.name,
          priceDelta: formatMoney(parseMoney(modifier.priceDelta)),
        })),
      });
    }

    const serviceChargeRate = parseRate(settings?.serviceChargeRate ?? '0');
    const serviceCharge = applyRate(subtotal, serviceChargeRate);
    const taxableBase =
      settings?.serviceChargeTaxable === false ? subtotal : subtotal + serviceCharge;
    const tax = taxRate ? applyRate(taxableBase, parseRate(taxRate.rate)) : 0n;
    const total = subtotal + serviceCharge + tax;

    return {
      currency: organization?.baseCurrency ?? 'USD',
      lines,
      subtotal: formatMoney(subtotal),
      serviceCharge: formatMoney(serviceCharge),
      tax: formatMoney(tax),
      total: formatMoney(total),
      taxRateName: taxRate?.name ?? null,
      taxRate: taxRate?.rate ?? '0.000000',
      serviceChargeRate: settings?.serviceChargeRate ?? '0.000000',
    };
  }
}

interface PricePreviewBody {
  branchId?: string | null;
  lines: {
    productId: string;
    variantId?: string | null;
    modifierIds?: string[];
    quantity: number;
  }[];
}

function countSnapshotItems(snapshot: MenuSnapshot | null | undefined): number {
  if (!snapshot?.categories) return 0;
  return snapshot.categories.reduce((total, category) => total + category.items.length, 0);
}

function sqlLower(column: Parameters<typeof eq>[0]) {
  return sql`lower(${column})`;
}

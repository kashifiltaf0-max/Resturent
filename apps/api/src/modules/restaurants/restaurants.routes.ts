import {
  CreateRestaurantRequestSchema,
  ErrorEnvelope,
  RestaurantListResponseSchema,
  RestaurantProfileSchema,
  RestaurantSchema,
  UpdateRestaurantProfileRequestSchema,
  UpdateRestaurantRequestSchema,
} from '@restaurant-os/contracts';
import { branches, restaurants } from '@restaurant-os/database';
import { and, count, eq, isNull, sql } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';

import { recordAudit, requestOrigin } from '../../platform/audit/record';
import { AppError } from '../../platform/errors/app-error';
import { requireOrganization } from '../../platform/http/context';
import { assertTenant } from '../../platform/http/tenant-guard';
import { slugify } from '../auth/auth.service';

const errors = {
  401: ErrorEnvelope,
  403: ErrorEnvelope,
  404: ErrorEnvelope,
  409: ErrorEnvelope,
  422: ErrorEnvelope,
  500: ErrorEnvelope,
} as const;

const orgParams = {
  type: 'object',
  properties: { organizationId: { type: 'string', format: 'uuid' } },
  required: ['organizationId'],
} as const;

const restaurantParams = {
  type: 'object',
  properties: { restaurantId: { type: 'string', format: 'uuid' } },
  required: ['restaurantId'],
} as const;

export async function restaurantRoutes(app: FastifyInstance): Promise<void> {
  app.get(
    '/organizations/:organizationId/restaurants',
    {
      preHandler: [app.authenticate, app.authorize('restaurant.read')],
      schema: {
        tags: ['Restaurants'],
        summary: 'List restaurants',
        params: orgParams,
        response: { 200: RestaurantListResponseSchema, ...errors },
      },
    },
    async (request) => {
      const { organizationId } = request.params as { organizationId: string };
      assertTenant(request.auth, organizationId);

      const rows = await app
        .database!.db.select({
          id: restaurants.id,
          organizationId: restaurants.organizationId,
          name: restaurants.name,
          slug: restaurants.slug,
          cuisine: restaurants.cuisine,
          description: restaurants.description,
          status: restaurants.status,
          createdAt: restaurants.createdAt,
          branchCount: count(branches.id),
        })
        .from(restaurants)
        .leftJoin(
          branches,
          and(eq(branches.restaurantId, restaurants.id), isNull(branches.deletedAt)),
        )
        .where(and(eq(restaurants.organizationId, organizationId), isNull(restaurants.deletedAt)))
        .groupBy(restaurants.id)
        .orderBy(restaurants.name);

      return { data: rows.map(serializeRestaurant) };
    },
  );

  app.post(
    '/organizations/:organizationId/restaurants',
    {
      preHandler: [app.authenticate, app.authorize('restaurant.create')],
      schema: {
        tags: ['Restaurants'],
        summary: 'Create a restaurant',
        description: 'A restaurant is a brand; branches (locations) are created under it.',
        params: orgParams,
        body: CreateRestaurantRequestSchema,
        response: { 201: RestaurantSchema, ...errors },
      },
    },
    async (request, reply) => {
      const { organizationId } = request.params as { organizationId: string };
      const auth = request.auth!;
      assertTenant(auth, organizationId);

      const body = request.body as {
        name: string;
        slug?: string;
        cuisine?: string;
        description?: string;
      };
      const slug = body.slug ?? slugify(body.name, 'restaurant');

      const existing = await app
        .database!.db.select({ id: restaurants.id })
        .from(restaurants)
        .where(
          and(
            eq(restaurants.organizationId, organizationId),
            sql`lower(${restaurants.slug}) = ${slug}`,
            isNull(restaurants.deletedAt),
          ),
        )
        .limit(1);

      if (existing.length > 0) {
        throw AppError.conflict('A restaurant with this slug already exists in the organization.');
      }

      const [created] = await app
        .database!.db.insert(restaurants)
        .values({
          organizationId,
          name: body.name.trim(),
          slug,
          cuisine: body.cuisine ?? null,
          description: body.description ?? null,
        })
        .returning();

      if (!created) throw new Error('The restaurant was not created.');

      await recordAudit(app.database!.db, {
        organizationId,
        actorId: auth.userId,
        action: 'restaurant.created',
        targetType: 'restaurant',
        targetId: created.id,
        after: { name: created.name, slug: created.slug },
        ...requestOrigin(request),
      });

      return reply.code(201).send(serializeRestaurant({ ...created, branchCount: 0 }));
    },
  );

  app.get(
    '/restaurants/:restaurantId',
    {
      preHandler: [app.authenticate, app.authorize('restaurant.read')],
      schema: {
        tags: ['Restaurants'],
        summary: 'Restaurant detail',
        params: restaurantParams,
        response: { 200: RestaurantSchema, ...errors },
      },
    },
    async (request) => {
      const { restaurantId } = request.params as { restaurantId: string };
      const auth = request.auth!;

      const [row] = await app
        .database!.db.select()
        .from(restaurants)
        .where(and(eq(restaurants.id, restaurantId), isNull(restaurants.deletedAt)))
        .limit(1);

      // Tenant check on the row itself, not only on the token: a id from another tenant is a 404.
      if (!row || row.organizationId !== auth.organizationId) {
        throw AppError.notFound('The requested restaurant was not found.');
      }

      const [{ value } = { value: 0 }] = await app
        .database!.db.select({ value: count(branches.id) })
        .from(branches)
        .where(and(eq(branches.restaurantId, restaurantId), isNull(branches.deletedAt)));

      return serializeRestaurant({ ...row, branchCount: value });
    },
  );

  app.patch(
    '/restaurants/:restaurantId',
    {
      preHandler: [app.authenticate, app.authorize('restaurant.update')],
      schema: {
        tags: ['Restaurants'],
        summary: 'Update a restaurant',
        params: restaurantParams,
        body: UpdateRestaurantRequestSchema,
        response: { 200: RestaurantSchema, ...errors },
      },
    },
    async (request) => {
      const { restaurantId } = request.params as { restaurantId: string };
      const auth = request.auth!;
      const body = request.body as {
        name?: string;
        cuisine?: string | null;
        description?: string | null;
        status?: 'active' | 'archived';
      };

      const [before] = await app
        .database!.db.select()
        .from(restaurants)
        .where(eq(restaurants.id, restaurantId))
        .limit(1);
      if (!before) throw AppError.notFound('The requested restaurant was not found.');
      assertTenant(auth, before.organizationId);

      const [updated] = await app
        .database!.db.update(restaurants)
        .set({
          ...(body.name !== undefined ? { name: body.name.trim() } : {}),
          ...(body.cuisine !== undefined ? { cuisine: body.cuisine } : {}),
          ...(body.description !== undefined ? { description: body.description } : {}),
          ...(body.status !== undefined ? { status: body.status } : {}),
        })
        .where(eq(restaurants.id, restaurantId))
        .returning();

      if (!updated) throw AppError.notFound('The requested restaurant was not found.');

      await recordAudit(app.database!.db, {
        organizationId: before.organizationId,
        actorId: auth.userId,
        action: 'restaurant.updated',
        targetType: 'restaurant',
        targetId: restaurantId,
        before: { name: before.name, status: before.status },
        after: { name: updated.name, status: updated.status },
        ...requestOrigin(request),
      });

      return serializeRestaurant({ ...updated, branchCount: 0 });
    },
  );

  /* ------------------------------------------------------------------------------------------
   * Restaurant profile (M2)
   *
   * Not the same thing as `PATCH /restaurants/:id`: that one is the tenant-facing record (name, slug,
   * status). This is the guest-facing identity — cuisine, contact details, logo, cover — and it is what
   * the digital menu renders.
   * ---------------------------------------------------------------------------------------- */

  app.get(
    '/restaurants/:restaurantId/profile',
    {
      preHandler: [app.authenticate, app.authorize('restaurant.read')],
      schema: {
        tags: ['Restaurants'],
        summary: 'Restaurant profile',
        params: restaurantParams,
        response: { 200: RestaurantProfileSchema, ...errors },
      },
    },
    async (request) => {
      const { restaurantId } = request.params as { restaurantId: string };
      const [row] = await app
        .database!.db.select()
        .from(restaurants)
        .where(and(eq(restaurants.id, restaurantId), isNull(restaurants.deletedAt)))
        .limit(1);
      if (!row || row.organizationId !== requireOrganization(request.auth)) {
        throw AppError.notFound('The requested restaurant was not found.');
      }

      const [{ value } = { value: 0 }] = await app
        .database!.db.select({ value: count(branches.id) })
        .from(branches)
        .where(and(eq(branches.restaurantId, restaurantId), isNull(branches.deletedAt)));

      return serializeProfile(row, Number(value));
    },
  );

  app.patch(
    '/restaurants/:restaurantId/profile',
    {
      preHandler: [app.authenticate, app.authorize('restaurant.update')],
      schema: {
        tags: ['Restaurants'],
        summary: 'Update the guest-facing profile',
        params: restaurantParams,
        body: UpdateRestaurantProfileRequestSchema,
        response: { 200: RestaurantProfileSchema, ...errors },
      },
    },
    async (request) => {
      const { restaurantId } = request.params as { restaurantId: string };
      const body = request.body as {
        name?: string;
        cuisine?: string | null;
        description?: string | null;
        phone?: string | null;
        email?: string | null;
        websiteUrl?: string | null;
        logoAssetId?: string | null;
        coverAssetId?: string | null;
      };

      const [before] = await app
        .database!.db.select()
        .from(restaurants)
        .where(and(eq(restaurants.id, restaurantId), isNull(restaurants.deletedAt)))
        .limit(1);
      if (!before || before.organizationId !== requireOrganization(request.auth)) {
        throw AppError.notFound('The requested restaurant was not found.');
      }

      const [updated] = await app
        .database!.db.update(restaurants)
        .set({
          ...(body.name !== undefined ? { name: body.name.trim() } : {}),
          ...(body.cuisine !== undefined ? { cuisine: body.cuisine } : {}),
          ...(body.description !== undefined ? { description: body.description } : {}),
          ...(body.phone !== undefined ? { phone: body.phone } : {}),
          ...(body.email !== undefined ? { email: body.email } : {}),
          ...(body.websiteUrl !== undefined ? { websiteUrl: body.websiteUrl } : {}),
          ...(body.logoAssetId !== undefined ? { logoAssetId: body.logoAssetId } : {}),
          ...(body.coverAssetId !== undefined ? { coverAssetId: body.coverAssetId } : {}),
        })
        .where(eq(restaurants.id, restaurantId))
        .returning();

      await recordAudit(app.database!.db, {
        organizationId: before.organizationId,
        actorId: request.auth!.userId,
        action: 'restaurant.profile_updated',
        targetType: 'restaurant',
        targetId: restaurantId,
        before: { name: before.name, cuisine: before.cuisine },
        after: { name: updated!.name, cuisine: updated!.cuisine },
        ...requestOrigin(request),
      });

      const [{ value } = { value: 0 }] = await app
        .database!.db.select({ value: count(branches.id) })
        .from(branches)
        .where(and(eq(branches.restaurantId, restaurantId), isNull(branches.deletedAt)));

      return serializeProfile(updated!, Number(value));
    },
  );
}

type RestaurantProfileRow = typeof restaurants.$inferSelect;

function serializeProfile(row: RestaurantProfileRow, branchCount: number) {
  return {
    id: row.id,
    organizationId: row.organizationId,
    name: row.name,
    slug: row.slug,
    cuisine: row.cuisine,
    description: row.description,
    phone: row.phone,
    email: row.email,
    websiteUrl: row.websiteUrl,
    logoUrl: row.logoAssetId ? `/api/v1/assets/${row.logoAssetId}` : null,
    coverUrl: row.coverAssetId ? `/api/v1/assets/${row.coverAssetId}` : null,
    status: row.status,
    branchCount,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

type RestaurantRow = typeof restaurants.$inferSelect;

type RestaurantView = Pick<
  RestaurantRow,
  'id' | 'organizationId' | 'name' | 'slug' | 'cuisine' | 'description' | 'status' | 'createdAt'
> & { branchCount?: number | bigint | null };

function serializeRestaurant(row: RestaurantView) {
  return {
    id: row.id,
    organizationId: row.organizationId,
    name: row.name,
    slug: row.slug,
    cuisine: row.cuisine,
    description: row.description,
    status: row.status,
    branchCount: Number(row.branchCount ?? 0),
    createdAt: row.createdAt.toISOString(),
  };
}

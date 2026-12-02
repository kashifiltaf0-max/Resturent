import {
  BranchListResponseSchema,
  BranchSchema,
  CreateBranchRequestSchema,
  ErrorEnvelope,
  UpdateBranchRequestSchema,
} from '@restaurant-os/contracts';
import { branches, organizations, restaurants } from '@restaurant-os/database';
import { and, eq, inArray, isNull } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';

import { recordAudit, requestOrigin } from '../../platform/audit/record';
import { AppError } from '../../platform/errors/app-error';
import { assertBranchAccess, requireOrganization } from '../../platform/http/context';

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

const branchParams = {
  type: 'object',
  properties: { branchId: { type: 'string', format: 'uuid' } },
  required: ['branchId'],
} as const;

export async function branchRoutes(app: FastifyInstance): Promise<void> {
  /** Every branch the caller may see — the data behind the branch selector. */
  app.get(
    '/branches',
    {
      preHandler: [app.authenticate, app.authorize('branch.read')],
      schema: {
        tags: ['Branches'],
        summary: 'List visible branches',
        response: { 200: BranchListResponseSchema, ...errors },
      },
    },
    async (request) => {
      const auth = request.auth!;
      const organizationId = requireOrganization(auth);
      const scope = auth.branches;

      const conditions = [eq(branches.organizationId, organizationId), isNull(branches.deletedAt)];
      if (scope !== null) {
        if (scope.length === 0) return { data: [] };
        conditions.push(inArray(branches.id, scope));
      }

      const rows = await app
        .database!.db.select()
        .from(branches)
        .where(and(...conditions))
        .orderBy(branches.name);

      return { data: rows.map(serializeBranch) };
    },
  );

  app.get(
    '/restaurants/:restaurantId/branches',
    {
      preHandler: [app.authenticate, app.authorize('branch.read')],
      schema: {
        tags: ['Branches'],
        summary: 'Branches of a restaurant',
        params: restaurantParams,
        response: { 200: BranchListResponseSchema, ...errors },
      },
    },
    async (request) => {
      const { restaurantId } = request.params as { restaurantId: string };
      const auth = request.auth!;

      const [restaurant] = await app
        .database!.db.select({ organizationId: restaurants.organizationId })
        .from(restaurants)
        .where(and(eq(restaurants.id, restaurantId), isNull(restaurants.deletedAt)))
        .limit(1);

      if (!restaurant) throw AppError.notFound('The requested restaurant was not found.');
      if (restaurant.organizationId !== auth.organizationId) {
        throw AppError.notFound('The requested restaurant was not found.');
      }

      const rows = await app
        .database!.db.select()
        .from(branches)
        .where(and(eq(branches.restaurantId, restaurantId), isNull(branches.deletedAt)))
        .orderBy(branches.name);

      const visible =
        auth.branches === null ? rows : rows.filter((row) => auth.branches!.includes(row.id));
      return { data: visible.map(serializeBranch) };
    },
  );

  app.post(
    '/restaurants/:restaurantId/branches',
    {
      preHandler: [app.authenticate, app.authorize('branch.create')],
      schema: {
        tags: ['Branches'],
        summary: 'Create a branch',
        params: restaurantParams,
        body: CreateBranchRequestSchema,
        response: { 201: BranchSchema, ...errors },
      },
    },
    async (request, reply) => {
      const { restaurantId } = request.params as { restaurantId: string };
      const auth = request.auth!;
      const organizationId = requireOrganization(auth);

      const [restaurant] = await app
        .database!.db.select()
        .from(restaurants)
        .where(and(eq(restaurants.id, restaurantId), isNull(restaurants.deletedAt)))
        .limit(1);

      if (!restaurant || restaurant.organizationId !== organizationId) {
        throw AppError.notFound('The requested restaurant was not found.');
      }

      const body = request.body as {
        name: string;
        code: string;
        addressLine1?: string;
        addressLine2?: string;
        city?: string;
        countryCode?: string;
        timezone?: string;
        phone?: string;
      };

      const [duplicate] = await app
        .database!.db.select({ id: branches.id })
        .from(branches)
        .where(
          and(
            eq(branches.organizationId, organizationId),
            eq(branches.code, body.code.toUpperCase()),
            isNull(branches.deletedAt),
          ),
        )
        .limit(1);

      if (duplicate) {
        throw AppError.conflict('A branch with this code already exists in the organization.');
      }

      // A branch without an explicit zone inherits the tenant's, not UTC: hours are evaluated in this
      // zone, and a WIAL restaurant in Islamabad open "11:00–23:30" must not mean UTC.
      const [organization] = await app
        .database!.db.select({ defaultTimezone: organizations.defaultTimezone })
        .from(organizations)
        .where(eq(organizations.id, organizationId))
        .limit(1);

      const [created] = await app
        .database!.db.insert(branches)
        .values({
          organizationId,
          restaurantId,
          name: body.name.trim(),
          code: body.code.toUpperCase(),
          addressLine1: body.addressLine1 ?? null,
          addressLine2: body.addressLine2 ?? null,
          city: body.city ?? null,
          countryCode: body.countryCode?.toUpperCase() ?? null,
          timezone: body.timezone ?? organization?.defaultTimezone ?? 'UTC',
          phone: body.phone ?? null,
        })
        .returning();

      if (!created) throw new Error('The branch was not created.');

      await recordAudit(app.database!.db, {
        organizationId,
        branchId: created.id,
        actorId: auth.userId,
        action: 'branch.created',
        targetType: 'branch',
        targetId: created.id,
        after: { name: created.name, code: created.code },
        ...requestOrigin(request),
      });

      return reply.code(201).send(serializeBranch(created));
    },
  );

  app.get(
    '/branches/:branchId',
    {
      preHandler: [app.authenticate, app.authorize('branch.read')],
      schema: {
        tags: ['Branches'],
        summary: 'Branch detail',
        params: branchParams,
        response: { 200: BranchSchema, ...errors },
      },
    },
    async (request) => {
      const { branchId } = request.params as { branchId: string };
      const auth = request.auth!;
      assertBranchAccess(auth, branchId);

      const [row] = await app
        .database!.db.select()
        .from(branches)
        .where(and(eq(branches.id, branchId), isNull(branches.deletedAt)))
        .limit(1);

      if (!row || row.organizationId !== auth.organizationId) {
        throw AppError.notFound('The requested branch was not found.');
      }

      return serializeBranch(row);
    },
  );

  app.patch(
    '/branches/:branchId',
    {
      preHandler: [app.authenticate, app.authorize('branch.update')],
      schema: {
        tags: ['Branches'],
        summary: 'Update a branch',
        params: branchParams,
        body: UpdateBranchRequestSchema,
        response: { 200: BranchSchema, ...errors },
      },
    },
    async (request) => {
      const { branchId } = request.params as { branchId: string };
      const auth = request.auth!;
      assertBranchAccess(auth, branchId);

      const body = request.body as Record<string, unknown>;

      const [before] = await app
        .database!.db.select()
        .from(branches)
        .where(eq(branches.id, branchId))
        .limit(1);
      if (!before || before.organizationId !== auth.organizationId) {
        throw AppError.notFound('The requested branch was not found.');
      }

      const [updated] = await app
        .database!.db.update(branches)
        .set({
          ...(body['name'] !== undefined ? { name: body['name'] as string } : {}),
          ...(body['addressLine1'] !== undefined
            ? { addressLine1: body['addressLine1'] as string | null }
            : {}),
          ...(body['addressLine2'] !== undefined
            ? { addressLine2: body['addressLine2'] as string | null }
            : {}),
          ...(body['city'] !== undefined ? { city: body['city'] as string | null } : {}),
          ...(body['countryCode'] !== undefined
            ? { countryCode: (body['countryCode'] as string | null)?.toUpperCase() ?? null }
            : {}),
          ...(body['timezone'] !== undefined ? { timezone: body['timezone'] as string } : {}),
          ...(body['phone'] !== undefined ? { phone: body['phone'] as string | null } : {}),
          ...(body['status'] !== undefined ? { status: body['status'] as string } : {}),
        })
        .where(eq(branches.id, branchId))
        .returning();

      if (!updated) throw AppError.notFound('The requested branch was not found.');

      await recordAudit(app.database!.db, {
        organizationId: before.organizationId,
        branchId,
        actorId: auth.userId,
        action: 'branch.updated',
        targetType: 'branch',
        targetId: branchId,
        before: { name: before.name, status: before.status },
        after: { name: updated.name, status: updated.status },
        ...requestOrigin(request),
      });

      return serializeBranch(updated);
    },
  );
}

type BranchRow = typeof branches.$inferSelect;

export function serializeBranch(row: BranchRow) {
  return {
    id: row.id,
    organizationId: row.organizationId,
    restaurantId: row.restaurantId,
    name: row.name,
    code: row.code,
    addressLine1: row.addressLine1,
    addressLine2: row.addressLine2,
    city: row.city,
    countryCode: row.countryCode,
    timezone: row.timezone,
    phone: row.phone,
    status: row.status,
    createdAt: row.createdAt.toISOString(),
  };
}

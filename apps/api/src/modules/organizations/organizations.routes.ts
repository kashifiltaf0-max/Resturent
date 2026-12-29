import {
  CreateOrganizationRequestSchema,
  ErrorEnvelope,
  OrganizationListResponseSchema,
  OrganizationSchema,
  OrganizationSettingsSchema,
  UpdateOrganizationRequestSchema,
  UpdateOrganizationSettingsRequestSchema,
} from '@restaurant-os/contracts';
import { organizationSettings, organizations } from '@restaurant-os/database';
import { and, eq, isNull } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';

import { recordAudit, requestOrigin } from '../../platform/audit/record';
import { AppError } from '../../platform/errors/app-error';
import { assertTenant } from '../../platform/http/tenant-guard';
import { createOrganizationForUser, currentAccess, slugify } from '../auth/auth.service';

const errors = {
  401: ErrorEnvelope,
  403: ErrorEnvelope,
  404: ErrorEnvelope,
  409: ErrorEnvelope,
  422: ErrorEnvelope,
  500: ErrorEnvelope,
} as const;

export async function organizationRoutes(app: FastifyInstance): Promise<void> {
  app.get(
    '/organizations',
    {
      preHandler: [app.authenticate],
      schema: {
        tags: ['Organizations'],
        summary: 'Organizations the caller belongs to',
        response: { 200: OrganizationListResponseSchema, ...errors },
      },
    },
    async (request) => {
      const access = await currentAccess(
        app.database!,
        request.auth!.userId,
        request.auth!.organizationId,
      );
      return { data: access.organizations };
    },
  );

  app.post(
    '/organizations',
    {
      preHandler: [app.authenticate],
      schema: {
        tags: ['Organizations'],
        summary: 'Create an organization',
        description:
          'The caller becomes its owner. The returned session is scoped to the new tenant.',
        body: CreateOrganizationRequestSchema,
        response: { 201: OrganizationSchema, ...errors },
      },
    },
    async (request, reply) => {
      const auth = request.auth!;
      const body = request.body as {
        name: string;
        slug?: string;
        currency?: string;
        timezone?: string;
      };

      const slug = body.slug ?? slugify(body.name);

      // Slugs are the public part of the tenant's address, so they are unique. Checking first turns a
      // duplicate into a sentence the caller can act on instead of a 500 from the unique index.
      const [taken] = await app
        .database!.db.select({ id: organizations.id })
        .from(organizations)
        .where(eq(organizations.slug, slug))
        .limit(1);
      if (taken) {
        throw AppError.conflict(
          `The address "${slug}" is already taken. Choose a different name or provide a slug.`,
        );
      }

      const created = await createOrganizationForUser(app.database!, {
        userId: auth.userId,
        email: '',
        name: body.name.trim(),
        slug,
        currency: (body.currency ?? 'USD').toUpperCase(),
        timezone: body.timezone ?? 'UTC',
      });

      const organization = await app
        .database!.db.select()
        .from(organizations)
        .where(eq(organizations.id, created.organizationId))
        .limit(1);

      const row = organization[0];
      if (!row) throw new Error('The organization was not created.');

      await recordAudit(app.database!.db, {
        organizationId: created.organizationId,
        actorId: auth.userId,
        action: 'organization.created',
        targetType: 'organization',
        targetId: created.organizationId,
        after: { name: row.name, slug: row.slug },
        ...requestOrigin(request),
      });

      return reply.code(201).send({
        id: row.id,
        name: row.name,
        slug: row.slug,
        status: row.status,
        baseCurrency: row.baseCurrency,
        defaultTimezone: row.defaultTimezone,
        createdAt: row.createdAt.toISOString(),
        updatedAt: row.updatedAt.toISOString(),
      });
    },
  );

  app.get(
    '/organizations/:organizationId',
    {
      preHandler: [app.authenticate, app.authorize('organization.read')],
      schema: {
        tags: ['Organizations'],
        summary: 'Organization profile',
        params: idParams,
        response: { 200: OrganizationSchema, ...errors },
      },
    },
    async (request) => {
      const { organizationId } = request.params as { organizationId: string };
      assertTenant(request.auth, organizationId);

      const [row] = await app
        .database!.db.select()
        .from(organizations)
        .where(and(eq(organizations.id, organizationId), isNull(organizations.deletedAt)))
        .limit(1);

      if (!row) throw AppError.notFound('The requested organization was not found.');
      return serializeOrganization(row);
    },
  );

  app.patch(
    '/organizations/:organizationId',
    {
      preHandler: [app.authenticate, app.authorize('organization.update')],
      schema: {
        tags: ['Organizations'],
        summary: 'Update the organization profile',
        params: idParams,
        body: UpdateOrganizationRequestSchema,
        response: { 200: OrganizationSchema, ...errors },
      },
    },
    async (request) => {
      const { organizationId } = request.params as { organizationId: string };
      const auth = request.auth!;
      assertTenant(auth, organizationId);

      const body = request.body as {
        name?: string;
        baseCurrency?: string;
        defaultTimezone?: string;
      };

      const [before] = await app
        .database!.db.select()
        .from(organizations)
        .where(eq(organizations.id, organizationId))
        .limit(1);
      if (!before) throw AppError.notFound('The requested organization was not found.');

      const [updated] = await app
        .database!.db.update(organizations)
        .set({
          ...(body.name !== undefined ? { name: body.name.trim() } : {}),
          ...(body.baseCurrency !== undefined
            ? { baseCurrency: body.baseCurrency.toUpperCase() }
            : {}),
          ...(body.defaultTimezone !== undefined ? { defaultTimezone: body.defaultTimezone } : {}),
        })
        .where(eq(organizations.id, organizationId))
        .returning();

      if (!updated) throw AppError.notFound('The requested organization was not found.');

      await recordAudit(app.database!.db, {
        organizationId,
        actorId: auth.userId,
        actorEmail: null,
        action: 'organization.updated',
        targetType: 'organization',
        targetId: organizationId,
        before: { name: before.name, baseCurrency: before.baseCurrency },
        after: { name: updated.name, baseCurrency: updated.baseCurrency },
        ...requestOrigin(request),
      });

      return serializeOrganization(updated);
    },
  );

  app.get(
    '/organizations/:organizationId/settings',
    {
      preHandler: [app.authenticate, app.authorize('organization.read')],
      schema: {
        tags: ['Organizations'],
        summary: 'Organization settings',
        params: idParams,
        response: { 200: OrganizationSettingsSchema, ...errors },
      },
    },
    async (request) => {
      const { organizationId } = request.params as { organizationId: string };
      assertTenant(request.auth, organizationId);

      const [row] = await app
        .database!.db.select()
        .from(organizationSettings)
        .where(eq(organizationSettings.organizationId, organizationId))
        .limit(1);

      if (!row) throw AppError.notFound('The organization settings were not found.');
      return serializeSettings(row);
    },
  );

  app.patch(
    '/organizations/:organizationId/settings',
    {
      preHandler: [app.authenticate, app.authorize('organization.update')],
      schema: {
        tags: ['Organizations'],
        summary: 'Update organization settings',
        params: idParams,
        body: UpdateOrganizationSettingsRequestSchema,
        response: { 200: OrganizationSettingsSchema, ...errors },
      },
    },
    async (request) => {
      const { organizationId } = request.params as { organizationId: string };
      const auth = request.auth!;
      assertTenant(auth, organizationId);

      const body = request.body as Record<string, unknown>;
      const [before] = await app
        .database!.db.select()
        .from(organizationSettings)
        .where(eq(organizationSettings.organizationId, organizationId))
        .limit(1);
      if (!before) throw AppError.notFound('The organization settings were not found.');

      const [updated] = await app
        .database!.db.update(organizationSettings)
        .set({
          ...(body['brandName'] !== undefined
            ? { brandName: body['brandName'] as string | null }
            : {}),
          ...(body['supportEmail'] !== undefined
            ? { supportEmail: body['supportEmail'] as string | null }
            : {}),
          ...(body['supportPhone'] !== undefined
            ? { supportPhone: body['supportPhone'] as string | null }
            : {}),
          ...(body['websiteUrl'] !== undefined
            ? { websiteUrl: body['websiteUrl'] as string | null }
            : {}),
          ...(body['currency'] !== undefined
            ? { currency: (body['currency'] as string).toUpperCase() }
            : {}),
          ...(body['timezone'] !== undefined ? { timezone: body['timezone'] as string } : {}),
          ...(body['locale'] !== undefined ? { locale: body['locale'] as string } : {}),
          ...(body['weekStartsOn'] !== undefined
            ? { weekStartsOn: body['weekStartsOn'] as number }
            : {}),
          ...(body['requireMfa'] !== undefined
            ? { requireMfa: body['requireMfa'] as boolean }
            : {}),
        })
        .where(eq(organizationSettings.organizationId, organizationId))
        .returning();

      if (!updated) throw AppError.notFound('The organization settings were not found.');

      await recordAudit(app.database!.db, {
        organizationId,
        actorId: auth.userId,
        action: 'organization.settings_updated',
        targetType: 'organization_settings',
        targetId: organizationId,
        before: { brandName: before.brandName, timezone: before.timezone },
        after: { brandName: updated.brandName, timezone: updated.timezone },
        ...requestOrigin(request),
      });

      return serializeSettings(updated);
    },
  );
}

const idParams = {
  type: 'object',
  properties: { organizationId: { type: 'string', format: 'uuid' } },
  required: ['organizationId'],
} as const;

type OrganizationRow = typeof organizations.$inferSelect;
type SettingsRow = typeof organizationSettings.$inferSelect;

function serializeOrganization(row: OrganizationRow) {
  return {
    id: row.id,
    name: row.name,
    slug: row.slug,
    status: row.status,
    baseCurrency: row.baseCurrency,
    defaultTimezone: row.defaultTimezone,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

function serializeSettings(row: SettingsRow) {
  return {
    organizationId: row.organizationId,
    brandName: row.brandName,
    supportEmail: row.supportEmail,
    supportPhone: row.supportPhone,
    websiteUrl: row.websiteUrl,
    currency: row.currency,
    timezone: row.timezone,
    locale: row.locale,
    weekStartsOn: row.weekStartsOn,
    requireMfa: row.requireMfa,
  };
}

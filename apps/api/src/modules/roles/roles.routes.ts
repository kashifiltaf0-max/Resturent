import {
  CreateRoleRequestSchema,
  ErrorEnvelope,
  MessageResponseSchema,
  PermissionListResponseSchema,
  RoleListResponseSchema,
  RoleSchema,
  UpdateRoleRequestSchema,
} from '@restaurant-os/contracts';
import { permissions, rolePermissions, roles, userRoleAssignments } from '@restaurant-os/database';
import { and, eq, inArray, isNull, or, sql } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';

import { recordAudit, requestOrigin } from '../../platform/audit/record';
import { AppError } from '../../platform/errors/app-error';
import { assertTenant } from '../../platform/http/tenant-guard';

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

const roleParams = {
  type: 'object',
  properties: { roleId: { type: 'string', format: 'uuid' } },
  required: ['roleId'],
} as const;

export async function roleRoutes(app: FastifyInstance): Promise<void> {
  app.get(
    '/permissions',
    {
      preHandler: [app.authenticate, app.authorize('role.read')],
      schema: {
        tags: ['Roles'],
        summary: 'Permission catalogue',
        response: { 200: PermissionListResponseSchema, ...errors },
      },
    },
    async () => {
      const rows = await app.database!.db.select().from(permissions).orderBy(permissions.code);
      return {
        data: rows.map((row) => ({
          id: row.id,
          code: row.code,
          resource: row.resource,
          action: row.action,
          description: row.description,
        })),
      };
    },
  );

  app.get(
    '/organizations/:organizationId/roles',
    {
      preHandler: [app.authenticate, app.authorize('role.read')],
      schema: {
        tags: ['Roles'],
        summary: 'Roles available to the organization',
        description: 'System roles plus any roles the organization defined.',
        params: orgParams,
        response: { 200: RoleListResponseSchema, ...errors },
      },
    },
    async (request) => {
      const { organizationId } = request.params as { organizationId: string };
      assertTenant(request.auth, organizationId);

      const roleRows = await app
        .database!.db.select()
        .from(roles)
        .where(or(eq(roles.organizationId, organizationId), isNull(roles.organizationId)))
        .orderBy(roles.isSystem, roles.name);

      const grants = await app
        .database!.db.select({ roleId: rolePermissions.roleId, code: permissions.code })
        .from(rolePermissions)
        .innerJoin(permissions, eq(permissions.id, rolePermissions.permissionId));

      const counts = await app
        .database!.db.select({
          roleId: userRoleAssignments.roleId,
          total: sql<number>`count(*)::int`,
        })
        .from(userRoleAssignments)
        .where(eq(userRoleAssignments.organizationId, organizationId))
        .groupBy(userRoleAssignments.roleId);

      return {
        data: roleRows.map((role) => ({
          id: role.id,
          organizationId: role.organizationId,
          code: role.code,
          name: role.name,
          description: role.description,
          isSystem: role.isSystem,
          permissions: grants.filter((g) => g.roleId === role.id).map((g) => g.code),
          memberCount: Number(counts.find((c) => c.roleId === role.id)?.total ?? 0),
        })),
      };
    },
  );

  app.post(
    '/organizations/:organizationId/roles',
    {
      preHandler: [app.authenticate, app.authorize('role.manage')],
      schema: {
        tags: ['Roles'],
        summary: 'Create a custom role',
        params: orgParams,
        body: CreateRoleRequestSchema,
        response: { 201: RoleSchema, ...errors },
      },
    },
    async (request, reply) => {
      const { organizationId } = request.params as { organizationId: string };
      const auth = request.auth!;
      assertTenant(auth, organizationId);

      const body = request.body as { name: string; description?: string; permissions: string[] };
      const code = body.name
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '_')
        .replace(/^_+|_+$/g, '')
        .slice(0, 40);

      const permissionsToGrant = await app
        .database!.db.select()
        .from(permissions)
        .where(inArray(permissions.code, body.permissions));

      if (permissionsToGrant.length !== new Set(body.permissions).size) {
        throw AppError.validation('One or more permissions do not exist.');
      }

      const created = await app.database!.db.transaction(async (tx) => {
        const [role] = await tx
          .insert(roles)
          .values({
            organizationId,
            code: code.length > 0 ? code : 'custom_role',
            name: body.name.trim(),
            description: body.description ?? null,
            isSystem: false,
          })
          .onConflictDoNothing()
          .returning();

        if (!role) throw AppError.conflict('A role with this name already exists.');

        await tx.insert(rolePermissions).values(
          permissionsToGrant.map((permission) => ({
            roleId: role.id,
            permissionId: permission.id,
          })),
        );

        return role;
      });

      await recordAudit(app.database!.db, {
        organizationId,
        actorId: auth.userId,
        action: 'role.created',
        targetType: 'role',
        targetId: created.id,
        after: { name: created.name, permissions: body.permissions },
        ...requestOrigin(request),
      });

      return reply.code(201).send({
        id: created.id,
        organizationId: created.organizationId,
        code: created.code,
        name: created.name,
        description: created.description,
        isSystem: created.isSystem,
        permissions: body.permissions,
        memberCount: 0,
      });
    },
  );

  app.patch(
    '/roles/:roleId',
    {
      preHandler: [app.authenticate, app.authorize('role.manage')],
      schema: {
        tags: ['Roles'],
        summary: 'Update a custom role',
        description: 'System roles are fixed: they are the baseline every tenant can rely on.',
        params: roleParams,
        body: UpdateRoleRequestSchema,
        response: { 200: RoleSchema, ...errors },
      },
    },
    async (request) => {
      const { roleId } = request.params as { roleId: string };
      const auth = request.auth!;

      const [role] = await app
        .database!.db.select()
        .from(roles)
        .where(eq(roles.id, roleId))
        .limit(1);
      if (!role) throw AppError.notFound('The requested role was not found.');
      if (role.organizationId !== auth.organizationId) {
        throw AppError.notFound('The requested role was not found.');
      }
      if (role.isSystem) throw AppError.forbidden('System roles cannot be edited.');

      const body = request.body as {
        name?: string;
        description?: string | null;
        permissions?: string[];
      };

      const updated = await app.database!.db.transaction(async (tx) => {
        const [row] = await tx
          .update(roles)
          .set({
            ...(body.name !== undefined ? { name: body.name.trim() } : {}),
            ...(body.description !== undefined ? { description: body.description } : {}),
          })
          .where(eq(roles.id, roleId))
          .returning();

        if (body.permissions) {
          const catalogue = await tx
            .select()
            .from(permissions)
            .where(inArray(permissions.code, body.permissions));
          if (catalogue.length !== new Set(body.permissions).size) {
            throw AppError.validation('One or more permissions do not exist.');
          }
          await tx.delete(rolePermissions).where(eq(rolePermissions.roleId, roleId));
          if (catalogue.length > 0) {
            await tx
              .insert(rolePermissions)
              .values(catalogue.map((p) => ({ roleId, permissionId: p.id })));
          }
        }

        return row;
      });

      if (!updated) throw AppError.notFound('The requested role was not found.');

      const grants = await app
        .database!.db.select({ code: permissions.code })
        .from(rolePermissions)
        .innerJoin(permissions, eq(permissions.id, rolePermissions.permissionId))
        .where(eq(rolePermissions.roleId, roleId));

      await recordAudit(app.database!.db, {
        organizationId: role.organizationId!,
        actorId: auth.userId,
        action: 'role.updated',
        targetType: 'role',
        targetId: roleId,
        after: { name: updated.name, permissions: grants.map((g) => g.code) },
        ...requestOrigin(request),
      });

      return {
        id: updated.id,
        organizationId: updated.organizationId,
        code: updated.code,
        name: updated.name,
        description: updated.description,
        isSystem: updated.isSystem,
        permissions: grants.map((g) => g.code),
        memberCount: 0,
      };
    },
  );

  app.delete(
    '/roles/:roleId',
    {
      preHandler: [app.authenticate, app.authorize('role.manage')],
      schema: {
        tags: ['Roles'],
        summary: 'Delete a custom role',
        params: roleParams,
        response: { 200: MessageResponseSchema, ...errors },
      },
    },
    async (request, reply) => {
      const { roleId } = request.params as { roleId: string };
      const auth = request.auth!;

      const [role] = await app
        .database!.db.select()
        .from(roles)
        .where(eq(roles.id, roleId))
        .limit(1);
      if (!role || role.organizationId !== auth.organizationId) {
        throw AppError.notFound('The requested role was not found.');
      }
      if (role.isSystem) throw AppError.forbidden('System roles cannot be deleted.');

      const assigned = await app
        .database!.db.select({ id: userRoleAssignments.id })
        .from(userRoleAssignments)
        .where(
          and(
            eq(userRoleAssignments.roleId, roleId),
            eq(userRoleAssignments.organizationId, auth.organizationId!),
          ),
        )
        .limit(1);

      if (assigned.length > 0) {
        throw AppError.conflict('This role is still assigned to members. Reassign them first.');
      }

      await app.database!.db.delete(roles).where(eq(roles.id, roleId));

      await recordAudit(app.database!.db, {
        organizationId: auth.organizationId!,
        actorId: auth.userId,
        action: 'role.deleted',
        targetType: 'role',
        targetId: roleId,
        before: { name: role.name },
        ...requestOrigin(request),
      });

      return reply.code(200).send({ message: 'Role deleted.' });
    },
  );
}

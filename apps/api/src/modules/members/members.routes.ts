import {
  AssignRoleRequestSchema,
  ErrorEnvelope,
  InvitationListResponseSchema,
  InviteMemberRequestSchema,
  MemberListResponseSchema,
  MessageResponseSchema,
} from '@restaurant-os/contracts';
import {
  invitations,
  memberships,
  roles,
  userProfiles,
  users,
  userRoleAssignments,
} from '@restaurant-os/database';
import { and, eq, isNull, or } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';

import { createOpaqueToken } from '../../platform/auth/tokens';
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

const membershipParams = {
  type: 'object',
  properties: { membershipId: { type: 'string', format: 'uuid' } },
  required: ['membershipId'],
} as const;

const assignmentParams = {
  type: 'object',
  properties: {
    membershipId: { type: 'string', format: 'uuid' },
    assignmentId: { type: 'string', format: 'uuid' },
  },
  required: ['membershipId', 'assignmentId'],
} as const;

const INVITATION_TTL_DAYS = 7;

export async function memberRoutes(app: FastifyInstance): Promise<void> {
  app.get(
    '/organizations/:organizationId/members',
    {
      preHandler: [app.authenticate, app.authorize('member.read')],
      schema: {
        tags: ['Members'],
        summary: 'List members',
        params: orgParams,
        response: { 200: MemberListResponseSchema, ...errors },
      },
    },
    async (request) => {
      const { organizationId } = request.params as { organizationId: string };
      assertTenant(request.auth, organizationId);

      const rows = await app
        .database!.db.select({
          membershipId: memberships.id,
          userId: users.id,
          email: users.email,
          status: memberships.status,
          fullName: userProfiles.fullName,
          joinedAt: memberships.createdAt,
        })
        .from(memberships)
        .innerJoin(users, eq(users.id, memberships.userId))
        .leftJoin(userProfiles, eq(userProfiles.userId, users.id))
        .where(eq(memberships.organizationId, organizationId))
        .orderBy(memberships.createdAt);

      const assignments = await app
        .database!.db.select({
          assignmentId: userRoleAssignments.id,
          membershipId: userRoleAssignments.membershipId,
          roleId: roles.id,
          roleCode: roles.code,
          roleName: roles.name,
          branchId: userRoleAssignments.branchId,
        })
        .from(userRoleAssignments)
        .innerJoin(roles, eq(roles.id, userRoleAssignments.roleId))
        .where(eq(userRoleAssignments.organizationId, organizationId));

      return {
        data: rows.map((row) => ({
          membershipId: row.membershipId,
          userId: row.userId,
          email: row.email,
          fullName: row.fullName ?? null,
          status: row.status,
          roles: assignments
            .filter((assignment) => assignment.membershipId === row.membershipId)
            .map((assignment) => ({
              assignmentId: assignment.assignmentId,
              roleId: assignment.roleId,
              roleCode: assignment.roleCode,
              roleName: assignment.roleName,
              branchId: assignment.branchId,
            })),
          joinedAt: row.joinedAt.toISOString(),
        })),
      };
    },
  );

  app.post(
    '/organizations/:organizationId/invitations',
    {
      preHandler: [app.authenticate, app.authorize('member.invite')],
      schema: {
        tags: ['Members'],
        summary: 'Invite a member',
        description:
          'Creates a single-use invitation. The accept link is returned to the inviter because email delivery arrives in M3.',
        params: orgParams,
        body: InviteMemberRequestSchema,
        response: { 201: InvitationListResponseSchema, ...errors },
      },
    },
    async (request, reply) => {
      const { organizationId } = request.params as { organizationId: string };
      const auth = request.auth!;
      assertTenant(auth, organizationId);

      const body = request.body as { email: string; roleId: string; branchId?: string | null };
      const email = body.email.trim().toLowerCase();

      const [role] = await app
        .database!.db.select({ id: roles.id, name: roles.name })
        .from(roles)
        .where(
          and(
            eq(roles.id, body.roleId),
            or(eq(roles.organizationId, organizationId), isNull(roles.organizationId)),
          ),
        )
        .limit(1);

      if (!role) throw AppError.validation('Unknown role for this organization.');

      if (body.branchId) {
        const visible = auth.branches;
        if (visible !== null && !visible.includes(body.branchId)) {
          throw AppError.validation('You cannot invite someone to a branch outside your scope.');
        }
      }

      const alreadyMember = await app
        .database!.db.select({ id: memberships.id })
        .from(memberships)
        .innerJoin(users, eq(users.id, memberships.userId))
        .where(and(eq(memberships.organizationId, organizationId), eq(users.email, email)))
        .limit(1);

      if (alreadyMember.length > 0) {
        throw AppError.conflict('This person is already a member of the organization.');
      }

      const { token, hash } = createOpaqueToken();
      const expiresAt = new Date(Date.now() + INVITATION_TTL_DAYS * 86_400_000);

      const [created] = await app
        .database!.db.insert(invitations)
        .values({
          organizationId,
          email,
          roleId: body.roleId,
          branchId: body.branchId ?? null,
          tokenHash: hash,
          invitedBy: auth.userId,
          expiresAt,
        })
        .returning();

      if (!created) throw new Error('The invitation was not created.');

      await recordAudit(app.database!.db, {
        organizationId,
        actorId: auth.userId,
        action: 'member.invited',
        targetType: 'invitation',
        targetId: created.id,
        after: { email, roleId: body.roleId, branchId: body.branchId ?? null },
        ...requestOrigin(request),
      });

      return reply.code(201).send({
        data: [
          {
            id: created.id,
            email: created.email,
            roleId: created.roleId,
            roleName: role.name,
            branchId: created.branchId,
            expiresAt: created.expiresAt.toISOString(),
            acceptedAt: null,
            acceptUrl: `${app.config.appPublicUrl}/accept-invitation?token=${token}`,
          },
        ],
      });
    },
  );

  app.get(
    '/organizations/:organizationId/invitations',
    {
      preHandler: [app.authenticate, app.authorize('member.read')],
      schema: {
        tags: ['Members'],
        summary: 'List invitations',
        params: orgParams,
        response: { 200: InvitationListResponseSchema, ...errors },
      },
    },
    async (request) => {
      const { organizationId } = request.params as { organizationId: string };
      assertTenant(request.auth, organizationId);

      const rows = await app
        .database!.db.select({
          id: invitations.id,
          email: invitations.email,
          roleId: invitations.roleId,
          roleName: roles.name,
          branchId: invitations.branchId,
          expiresAt: invitations.expiresAt,
          acceptedAt: invitations.acceptedAt,
        })
        .from(invitations)
        .innerJoin(roles, eq(roles.id, invitations.roleId))
        .where(and(eq(invitations.organizationId, organizationId), isNull(invitations.revokedAt)))
        .orderBy(invitations.createdAt);

      return {
        data: rows.map((row) => ({
          id: row.id,
          email: row.email,
          roleId: row.roleId,
          roleName: row.roleName,
          branchId: row.branchId,
          expiresAt: row.expiresAt.toISOString(),
          acceptedAt: row.acceptedAt ? row.acceptedAt.toISOString() : null,
        })),
      };
    },
  );

  app.post(
    '/members/:membershipId/roles',
    {
      preHandler: [app.authenticate, app.authorize('role.assign')],
      schema: {
        tags: ['Members'],
        summary: 'Grant a role to a member',
        params: membershipParams,
        body: AssignRoleRequestSchema,
        response: { 200: MessageResponseSchema, ...errors },
      },
    },
    async (request, reply) => {
      const { membershipId } = request.params as { membershipId: string };
      const auth = request.auth!;
      const body = request.body as { roleId: string; branchId?: string | null };

      const [membership] = await app
        .database!.db.select()
        .from(memberships)
        .where(eq(memberships.id, membershipId))
        .limit(1);
      if (!membership || membership.organizationId !== auth.organizationId) {
        throw AppError.notFound('The requested member was not found.');
      }

      const [role] = await app
        .database!.db.select({ id: roles.id, organizationId: roles.organizationId })
        .from(roles)
        .where(eq(roles.id, body.roleId))
        .limit(1);
      if (!role || (role.organizationId !== null && role.organizationId !== auth.organizationId)) {
        throw AppError.validation('Unknown role for this organization.');
      }

      if (body.branchId) {
        const visible = auth.branches;
        if (visible !== null && !visible.includes(body.branchId)) {
          throw AppError.forbidden('That branch is outside your scope.');
        }
      }

      await app
        .database!.db.insert(userRoleAssignments)
        .values({
          organizationId: membership.organizationId,
          membershipId,
          roleId: body.roleId,
          branchId: body.branchId ?? null,
        })
        .onConflictDoNothing();

      await recordAudit(app.database!.db, {
        organizationId: membership.organizationId,
        actorId: auth.userId,
        action: 'role.assigned',
        targetType: 'membership',
        targetId: membershipId,
        after: { roleId: body.roleId, branchId: body.branchId ?? null },
        ...requestOrigin(request),
      });

      return reply.code(200).send({ message: 'Role assigned.' });
    },
  );

  app.delete(
    '/members/:membershipId/roles/:assignmentId',
    {
      preHandler: [app.authenticate, app.authorize('role.assign')],
      schema: {
        tags: ['Members'],
        summary: 'Revoke a role from a member',
        params: assignmentParams,
        response: { 200: MessageResponseSchema, ...errors },
      },
    },
    async (request, reply) => {
      const { membershipId, assignmentId } = request.params as {
        membershipId: string;
        assignmentId: string;
      };
      const auth = request.auth!;

      const [membership] = await app
        .database!.db.select()
        .from(memberships)
        .where(eq(memberships.id, membershipId))
        .limit(1);
      if (!membership || membership.organizationId !== auth.organizationId) {
        throw AppError.notFound('The requested member was not found.');
      }

      const remaining = await app
        .database!.db.select({ id: userRoleAssignments.id })
        .from(userRoleAssignments)
        .where(eq(userRoleAssignments.membershipId, membershipId));

      // Never leave a member with no role: that is indistinguishable from a bug for the operator.
      if (remaining.length <= 1) {
        throw AppError.conflict('A member must keep at least one role.');
      }

      await app
        .database!.db.delete(userRoleAssignments)
        .where(
          and(
            eq(userRoleAssignments.id, assignmentId),
            eq(userRoleAssignments.membershipId, membershipId),
          ),
        );

      await recordAudit(app.database!.db, {
        organizationId: membership.organizationId,
        actorId: auth.userId,
        action: 'role.revoked',
        targetType: 'membership',
        targetId: membershipId,
        before: { assignmentId },
        ...requestOrigin(request),
      });

      return reply.code(200).send({ message: 'Role revoked.' });
    },
  );

  app.delete(
    '/members/:membershipId',
    {
      preHandler: [app.authenticate, app.authorize('member.remove')],
      schema: {
        tags: ['Members'],
        summary: 'Remove a member',
        description:
          'Ends access immediately: the membership is deleted and their sessions are revoked.',
        params: membershipParams,
        response: { 200: MessageResponseSchema, ...errors },
      },
    },
    async (request, reply) => {
      const { membershipId } = request.params as { membershipId: string };
      const auth = request.auth!;

      const [membership] = await app
        .database!.db.select()
        .from(memberships)
        .where(eq(memberships.id, membershipId))
        .limit(1);
      if (!membership || membership.organizationId !== auth.organizationId) {
        throw AppError.notFound('The requested member was not found.');
      }

      if (membership.userId === auth.userId) {
        throw AppError.conflict('You cannot remove your own membership.');
      }

      // The owner is the only role that can manage roles and close the organization: losing the last
      // one would strand the tenant with nobody able to fix it.
      const ownerRows = await app
        .database!.db.select({ membershipId: userRoleAssignments.membershipId })
        .from(userRoleAssignments)
        .innerJoin(roles, eq(roles.id, userRoleAssignments.roleId))
        .where(
          and(eq(userRoleAssignments.organizationId, auth.organizationId), eq(roles.code, 'owner')),
        );

      const isOwner = ownerRows.some((row) => row.membershipId === membershipId);
      if (isOwner && ownerRows.length <= 1) {
        throw AppError.conflict('The organization must keep at least one owner.');
      }

      await app.database!.db.delete(memberships).where(eq(memberships.id, membershipId));

      await recordAudit(app.database!.db, {
        organizationId: membership.organizationId,
        actorId: auth.userId,
        action: 'member.removed',
        targetType: 'membership',
        targetId: membershipId,
        before: { userId: membership.userId },
        ...requestOrigin(request),
      });

      return reply.code(200).send({ message: 'Member removed.' });
    },
  );
}

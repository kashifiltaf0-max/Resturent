import {
  ChangePasswordRequestSchema,
  ErrorEnvelope,
  MeResponseSchema,
  MessageResponseSchema,
  UpdateProfileRequestSchema,
} from '@restaurant-os/contracts';
import { sessions, userProfiles, users } from '@restaurant-os/database';
import { and, eq, isNull, ne } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';

import { hashPassword, verifyPassword } from '../../platform/auth/password';
import { recordAudit, requestOrigin } from '../../platform/audit/record';
import { AppError } from '../../platform/errors/app-error';
import { currentAccess } from '../auth/auth.service';

const errors = {
  401: ErrorEnvelope,
  403: ErrorEnvelope,
  404: ErrorEnvelope,
  422: ErrorEnvelope,
  500: ErrorEnvelope,
} as const;

export async function userRoutes(app: FastifyInstance): Promise<void> {
  app.patch(
    '/users/me',
    {
      preHandler: [app.authenticate],
      schema: {
        tags: ['Account'],
        summary: 'Update own profile',
        description:
          'Self-service: no organization permission is required to edit your own account.',
        body: UpdateProfileRequestSchema,
        response: { 200: MeResponseSchema, ...errors },
      },
    },
    async (request) => {
      const auth = request.auth!;
      const body = request.body as {
        fullName?: string;
        phone?: string | null;
        jobTitle?: string | null;
        locale?: string;
        timezone?: string | null;
      };

      await app
        .database!.db.update(userProfiles)
        .set({
          ...(body.fullName !== undefined ? { fullName: body.fullName.trim() } : {}),
          ...(body.phone !== undefined ? { phone: body.phone } : {}),
          ...(body.jobTitle !== undefined ? { jobTitle: body.jobTitle } : {}),
          ...(body.locale !== undefined ? { locale: body.locale } : {}),
          ...(body.timezone !== undefined ? { timezone: body.timezone } : {}),
        })
        .where(eq(userProfiles.userId, auth.userId));

      const access = await currentAccess(app.database!, auth.userId, auth.organizationId);

      await recordAudit(app.database!.db, {
        organizationId: auth.organizationId,
        actorId: auth.userId,
        action: 'profile.updated',
        targetType: 'user',
        targetId: auth.userId,
        after: { fields: Object.keys(body) },
        ...requestOrigin(request),
      });

      return {
        user: access.user,
        activeOrganizationId: auth.organizationId,
        organizations: access.organizations,
        roles: access.roles,
        permissions: access.permissions,
        branches: access.branches,
      };
    },
  );

  app.post(
    '/users/me/password',
    {
      preHandler: [app.authenticate],
      schema: {
        tags: ['Account'],
        summary: 'Change own password',
        description: 'Requires the current password and revokes every other session.',
        body: ChangePasswordRequestSchema,
        response: { 200: MessageResponseSchema, ...errors },
      },
    },
    async (request, reply) => {
      const auth = request.auth!;
      const body = request.body as { currentPassword: string; newPassword: string };

      const [user] = await app
        .database!.db.select({ id: users.id, passwordHash: users.passwordHash })
        .from(users)
        .where(eq(users.id, auth.userId))
        .limit(1);

      if (!user) throw AppError.unauthenticated('The account no longer exists.');
      if (!(await verifyPassword(body.currentPassword, user.passwordHash))) {
        throw AppError.unauthenticated('The current password is incorrect.');
      }

      const passwordHash = await hashPassword(body.newPassword);

      await app.database!.db.transaction(async (tx) => {
        await tx.update(users).set({ passwordHash }).where(eq(users.id, auth.userId));
        // Keep the session that made the change; drop everything else.
        await tx
          .update(sessions)
          .set({ revokedAt: new Date() })
          .where(
            and(
              eq(sessions.userId, auth.userId),
              ne(sessions.id, auth.sessionId),
              isNull(sessions.revokedAt),
            ),
          );
      });

      await recordAudit(app.database!.db, {
        organizationId: auth.organizationId,
        actorId: auth.userId,
        action: 'password.changed',
        targetType: 'user',
        targetId: auth.userId,
        ...requestOrigin(request),
      });

      return reply.code(200).send({ message: 'Password updated. Other sessions were signed out.' });
    },
  );
}

import { AuditLogListResponseSchema, ErrorEnvelope } from '@restaurant-os/contracts';
import { auditLogs } from '@restaurant-os/database';
import { and, desc, eq } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';

import { assertTenant } from '../../platform/http/tenant-guard';

const errors = {
  401: ErrorEnvelope,
  403: ErrorEnvelope,
  404: ErrorEnvelope,
  422: ErrorEnvelope,
  500: ErrorEnvelope,
} as const;

export async function auditRoutes(app: FastifyInstance): Promise<void> {
  app.get(
    '/organizations/:organizationId/audit-logs',
    {
      preHandler: [app.authenticate, app.authorize('audit.read')],
      schema: {
        tags: ['Audit'],
        summary: 'Administrative audit trail',
        description:
          'Newest first. Append-only: entries are written in the same transaction as the change they describe.',
        params: {
          type: 'object',
          properties: { organizationId: { type: 'string', format: 'uuid' } },
          required: ['organizationId'],
        },
        querystring: {
          type: 'object',
          properties: { limit: { type: 'integer', minimum: 1, maximum: 200, default: 50 } },
        },
        response: { 200: AuditLogListResponseSchema, ...errors },
      },
    },
    async (request) => {
      const { organizationId } = request.params as { organizationId: string };
      assertTenant(request.auth, organizationId);

      const { limit = 50 } = request.query as { limit?: number };

      const rows = await app
        .database!.db.select()
        .from(auditLogs)
        .where(and(eq(auditLogs.organizationId, organizationId)))
        .orderBy(desc(auditLogs.createdAt))
        .limit(limit);

      return {
        data: rows.map((row) => ({
          id: row.id,
          action: row.action,
          actorType: row.actorType,
          actorId: row.actorId,
          actorEmail: row.actorEmail,
          targetType: row.targetType,
          targetId: row.targetId,
          requestId: row.requestId,
          createdAt: row.createdAt.toISOString(),
        })),
      };
    },
  );
}

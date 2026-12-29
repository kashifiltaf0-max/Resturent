import type { Database } from '@restaurant-os/database';
import { auditLogs } from '@restaurant-os/database';

export interface AuditEntry {
  organizationId: string | null;
  branchId?: string | null;
  actorType?: 'user' | 'system' | 'ai' | 'platform_admin';
  actorId?: string | null;
  actorEmail?: string | null;
  /** Dotted verb: `organization.updated`, `member.invited`, `role.assigned`. */
  action: string;
  targetType?: string | null;
  targetId?: string | null;
  before?: Record<string, unknown> | null;
  after?: Record<string, unknown> | null;
  requestId?: string | null;
  ipAddress?: string | null;
  userAgent?: string | null;
}

/**
 * Appends an entry to the audit trail.
 *
 * Called inside the same transaction as the change it describes, so an audited action either
 * happened and is recorded, or did not happen at all. The table is append-only for the application
 * role (see migration 0001) — there is no update or delete path here.
 */
export async function recordAudit(db: Database, entry: AuditEntry): Promise<void> {
  await db.insert(auditLogs).values({
    organizationId: entry.organizationId,
    branchId: entry.branchId ?? null,
    actorType: entry.actorType ?? 'user',
    actorId: entry.actorId ?? null,
    actorEmail: entry.actorEmail ?? null,
    action: entry.action,
    targetType: entry.targetType ?? null,
    targetId: entry.targetId ?? null,
    before: entry.before ?? null,
    after: entry.after ?? null,
    requestId: entry.requestId ?? null,
    ipAddress: entry.ipAddress ?? null,
    userAgent: entry.userAgent ?? null,
  });
}

/** Normalises a request's provenance for the audit entry. */
export function requestOrigin(request: {
  id: string;
  ip: string;
  headers: Record<string, unknown>;
}): { requestId: string; ipAddress: string; userAgent: string | null } {
  const agent = request.headers['user-agent'];
  return {
    requestId: request.id,
    ipAddress: request.ip,
    userAgent: typeof agent === 'string' ? agent.slice(0, 300) : null,
  };
}

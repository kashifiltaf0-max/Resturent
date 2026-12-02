/**
 * Platform infrastructure that every module depends on: the audit trail and the transactional
 * outbox. Both are append-only — the application has no update or delete path for either.
 */
import { index, integer, jsonb, text, timestamp, uuid } from 'drizzle-orm/pg-core';
import { sql } from 'drizzle-orm';

import { appSchema } from './schema-base';

export const auditLogs = appSchema.table(
  'audit_logs',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    organizationId: uuid('organization_id'),
    branchId: uuid('branch_id'),
    /** `user` | `system` | `ai` | `platform_admin` */
    actorType: text('actor_type').notNull().default('user'),
    actorId: uuid('actor_id'),
    actorEmail: text('actor_email'),
    /** Dotted verb: `organization.updated`, `member.invited`, `role.assigned`. */
    action: text('action').notNull(),
    targetType: text('target_type'),
    targetId: uuid('target_id'),
    before: jsonb('before'),
    after: jsonb('after'),
    requestId: text('request_id'),
    ipAddress: text('ip_address'),
    userAgent: text('user_agent'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('audit_logs_org_time_idx').on(table.organizationId, table.createdAt),
    index('audit_logs_target_idx').on(table.targetType, table.targetId),
  ],
);

export const outboxEvents = appSchema.table(
  'outbox_events',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    organizationId: uuid('organization_id'),
    branchId: uuid('branch_id'),
    name: text('name').notNull(),
    aggregateType: text('aggregate_type').notNull(),
    aggregateId: uuid('aggregate_id').notNull(),
    payload: jsonb('payload')
      .notNull()
      .default(sql`'{}'::jsonb`),
    actorType: text('actor_type').notNull().default('user'),
    actorId: uuid('actor_id'),
    correlationId: uuid('correlation_id'),
    availableAt: timestamp('available_at', { withTimezone: true }).notNull().defaultNow(),
    attempts: integer('attempts').notNull().default(0),
    processedAt: timestamp('processed_at', { withTimezone: true }),
    failedAt: timestamp('failed_at', { withTimezone: true }),
    lastError: text('last_error'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('outbox_events_pending_idx')
      .on(table.availableAt)
      .where(sql`${table.processedAt} is null and ${table.failedAt} is null`),
  ],
);

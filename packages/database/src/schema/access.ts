/**
 * Access control: membership in a tenant, and the roles granted inside it.
 *
 * Three separate ideas, deliberately not merged:
 *  - `memberships`     — "this person belongs to this organization" (the tenancy grant)
 *  - `roles` + `permissions` — "what a job title may do" (system roles are global, org_id null)
 *  - `user_role_assignments` — "this member holds this role, at this branch or organization-wide"
 *
 * Authorization is always resolved from these tables at request time. Nothing is trusted from the
 * client, and nothing is cached long enough for a revoked role to keep working.
 */
import { sql } from 'drizzle-orm';
import { boolean, index, text, timestamp, uniqueIndex, uuid } from 'drizzle-orm/pg-core';

import { appSchema } from './schema-base';
import { organizations } from './tenancy';
import { users } from './identity';

/** A role not scoped to an organization is a system role available to every tenant. */
const NO_ORGANIZATION = '00000000-0000-0000-0000-000000000000';

export const memberships = appSchema.table(
  'memberships',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    organizationId: uuid('organization_id')
      .notNull()
      .references(() => organizations.id, { onDelete: 'cascade' }),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    status: text('status').notNull().default('active'),
    invitedBy: uuid('invited_by'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex('memberships_org_user_key').on(table.organizationId, table.userId),
    index('memberships_user_idx').on(table.userId),
  ],
);

export const roles = appSchema.table(
  'roles',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    /** Null = system role shared by all tenants. */
    organizationId: uuid('organization_id').references(() => organizations.id, {
      onDelete: 'cascade',
    }),
    code: text('code').notNull(),
    name: text('name').notNull(),
    description: text('description'),
    isSystem: boolean('is_system').notNull().default(false),
    /** System roles are immutable: they are the floor every tenant can rely on. */
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex('roles_scope_code_key').on(
      sql`coalesce(${table.organizationId}, ${sql.raw(`'${NO_ORGANIZATION}'::uuid`)})`,
      table.code,
    ),
  ],
);

export const permissions = appSchema.table('permissions', {
  id: uuid('id').primaryKey().defaultRandom(),
  code: text('code').notNull().unique(),
  resource: text('resource').notNull(),
  action: text('action').notNull(),
  description: text('description'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export const rolePermissions = appSchema.table(
  'role_permissions',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    roleId: uuid('role_id')
      .notNull()
      .references(() => roles.id, { onDelete: 'cascade' }),
    permissionId: uuid('permission_id')
      .notNull()
      .references(() => permissions.id, { onDelete: 'cascade' }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [uniqueIndex('role_permissions_key').on(table.roleId, table.permissionId)],
);

export const userRoleAssignments = appSchema.table(
  'user_role_assignments',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    organizationId: uuid('organization_id')
      .notNull()
      .references(() => organizations.id, { onDelete: 'cascade' }),
    membershipId: uuid('membership_id')
      .notNull()
      .references(() => memberships.id, { onDelete: 'cascade' }),
    roleId: uuid('role_id')
      .notNull()
      .references(() => roles.id, { onDelete: 'restrict' }),
    /** Null = the role applies to every branch in the organization. */
    branchId: uuid('branch_id'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex('user_role_assignments_key').on(
      table.membershipId,
      table.roleId,
      sql`coalesce(${table.branchId}, ${sql.raw(`'${NO_ORGANIZATION}'::uuid`)})`,
    ),
    index('user_role_assignments_membership_idx').on(table.membershipId),
  ],
);

export const invitations = appSchema.table(
  'invitations',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    organizationId: uuid('organization_id')
      .notNull()
      .references(() => organizations.id, { onDelete: 'cascade' }),
    email: text('email').notNull(),
    roleId: uuid('role_id')
      .notNull()
      .references(() => roles.id, { onDelete: 'restrict' }),
    branchId: uuid('branch_id'),
    /** SHA-256 of the invite token; the token is shown once to the inviter. */
    tokenHash: text('token_hash').notNull().unique(),
    invitedBy: uuid('invited_by').references(() => users.id, { onDelete: 'set null' }),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    acceptedAt: timestamp('accepted_at', { withTimezone: true }),
    revokedAt: timestamp('revoked_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('invitations_org_idx').on(table.organizationId, table.createdAt),
    index('invitations_email_idx').on(sql`lower(${table.email})`),
  ],
);

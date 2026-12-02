/**
 * Database schema — PostgreSQL, logical schema `app`.
 *
 * Every table here is generated from, and must match, `docs/DATABASE_SCHEMA.md`. M1 (platform core)
 * ships tenancy, identity, access control, audit and the outbox; the remaining domain tables arrive
 * with the milestones that use them (see `docs/DEVELOPMENT_MASTER_PLAN.md` §5).
 *
 * Conventions (docs/engineering/DATABASE_CONVENTIONS.md):
 *  - `organization_id uuid not null` on every tenant-owned table; `branch_id` where branch-scoped.
 *  - surrogate `uuid` primary keys (`gen_random_uuid()`), never sequential ids exposed over HTTP.
 *  - `created_at` / `updated_at` as `timestamptz not null default now()`.
 *  - money as `numeric(14, 4)`; quantities as `numeric(14, 6)`; never floating point.
 *  - soft deletion via `deleted_at timestamptz` on mutable catalogue tables only.
 */
export { appSchema } from './schema-base';

export { passwordResetTokens, sessions, userProfiles, users } from './identity';
export { branches, organizationSettings, organizations, restaurants } from './tenancy';
export {
  invitations,
  memberships,
  permissions,
  rolePermissions,
  roles,
  userRoleAssignments,
} from './access';
export { auditLogs, outboxEvents } from './platform';

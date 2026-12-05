/**
 * Database schema — PostgreSQL, logical schema `app`.
 *
 * Every table here is generated from, and must match, `docs/DATABASE_SCHEMA.md`. M1 (platform core)
 * ships tenancy, identity, access control, audit and the outbox; M2 adds the catalogue, menus,
 * published menu versions, per-branch overrides, the floor (areas, tables, QR codes) and assets; M2b
 * adds guest ordering (dining sessions, orders, their history and reviews); M2c adds kitchen
 * operations (stations, tickets, post-placement edits, refund decisions); M3 adds money (bills, the
 * payment ledger, receipts and the cash drawer). The remaining domain tables arrive with the milestones
 * that use them (see `docs/DEVELOPMENT_MASTER_PLAN.md` §5).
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
export {
  categories,
  modifierGroups,
  modifiers,
  productModifierGroups,
  products,
  productVariants,
  taxRates,
} from './catalog';
export {
  branchProductOverrides,
  menuCategories,
  menuItems,
  menus,
  menuVersions,
  productPriceHistory,
} from './menus';
export {
  diningSessions,
  orderItemModifiers,
  orderItems,
  orderStatusHistory,
  orders,
  reviews,
} from './ordering';
export {
  kitchenStations,
  kitchenTicketItems,
  kitchenTickets,
  orderEdits,
  orderRefunds,
} from './operations';
export {
  assets,
  branchOperatingHours,
  branchSettings,
  diningTables,
  seatingAreas,
  tableQrCodes,
} from './floor';
export {
  billItems,
  bills,
  paymentMethods,
  paymentTransactions,
  paymentWebhookEvents,
  payments,
  posShifts,
  receipts,
} from './payments';

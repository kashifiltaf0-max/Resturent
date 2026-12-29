import { and, eq } from 'drizzle-orm';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';

import {
  memberships,
  permissions as permissionsTable,
  rolePermissions,
  roles,
  userRoleAssignments,
  withTenant,
} from '@restaurant-os/database';

import { verifyAccessToken } from '../auth/jwt';
import type { AppConfig } from '../config/env';
import { AppError } from '../errors/app-error';

/**
 * What the server knows about the caller, resolved from the database on every request.
 *
 * Nothing here is taken from the token except the user id, the session id and the active
 * organization. Roles and permissions are read fresh, so removing someone from a role takes effect
 * on their next request rather than whenever a token happens to expire.
 */
export interface AuthContext {
  userId: string;
  sessionId: string;
  organizationId: string | null;
  membershipId: string | null;
  roles: string[];
  permissions: string[];
  /** `null` = every branch; an array limits a branch-scoped role. */
  branches: string[] | null;
}

declare module 'fastify' {
  interface FastifyRequest {
    auth: AuthContext | null;
  }
  interface FastifyInstance {
    /** Resolves the bearer token into `request.auth`, or rejects with 401. */
    authenticate: (request: FastifyRequest, reply: FastifyReply) => Promise<void>;
    /** Rejects unless the caller holds `permission` in the active organization. */
    authorize: (
      permission: string,
    ) => (request: FastifyRequest, reply: FastifyReply) => Promise<void>;
  }
}

function bearerToken(request: FastifyRequest): string {
  const header = request.headers.authorization;
  if (!header) throw AppError.unauthenticated('An Authorization header is required.');
  const [scheme, value] = header.split(' ');
  if (scheme?.toLowerCase() !== 'bearer' || !value) {
    throw AppError.unauthenticated('Use the "Bearer <token>" authorization scheme.');
  }
  return value;
}

/** Reads the caller's access from the database for the tenant bound in their token. */
async function resolveAuth(request: FastifyRequest, config: AppConfig): Promise<AuthContext> {
  const database = request.server.database;
  if (!database) throw AppError.dependencyUnavailable('The database is not configured.');

  const claims = await verifyAccessToken(config, bearerToken(request));

  const context: AuthContext = {
    userId: claims.sub,
    sessionId: claims.sid,
    organizationId: claims.org,
    membershipId: null,
    roles: [],
    permissions: [],
    branches: null,
  };

  if (!claims.org) return context;

  const organizationId = claims.org;
  const rows = await withTenant(database, organizationId, (db) =>
    db
      .select({
        membershipId: memberships.id,
        roleCode: roles.code,
        permissionCode: permissionsTable.code,
        branchId: userRoleAssignments.branchId,
      })
      .from(memberships)
      .innerJoin(userRoleAssignments, eq(userRoleAssignments.membershipId, memberships.id))
      .innerJoin(roles, eq(roles.id, userRoleAssignments.roleId))
      .leftJoin(rolePermissions, eq(rolePermissions.roleId, roles.id))
      .leftJoin(permissionsTable, eq(permissionsTable.id, rolePermissions.permissionId))
      .where(
        and(eq(memberships.organizationId, organizationId), eq(memberships.userId, claims.sub)),
      ),
  );

  // No membership row means the account has no access to this tenant — the token is stale, or the
  // membership was removed. Both are authentication failures, not authorization ones.
  if (rows.length === 0) {
    throw AppError.unauthenticated('Your access to this organization has ended. Sign in again.');
  }

  const roleCodes = new Set<string>();
  const permissionCodes = new Set<string>();
  const branches = new Set<string>();
  let organizationWide = false;
  let membershipId: string | null = null;

  for (const row of rows) {
    membershipId = row.membershipId;
    roleCodes.add(row.roleCode);
    if (row.permissionCode) permissionCodes.add(row.permissionCode);
    if (row.branchId) branches.add(row.branchId);
    else organizationWide = true;
  }

  return {
    ...context,
    membershipId,
    roles: [...roleCodes],
    permissions: [...permissionCodes],
    branches: organizationWide ? null : [...branches],
  };
}

export function registerAuthContext(app: FastifyInstance, config: AppConfig): void {
  app.decorateRequest('auth', null);

  app.decorate('authenticate', async (request: FastifyRequest) => {
    request.auth = await resolveAuth(request, config);
  });

  app.decorate('authorize', (permission: string) => {
    return async (request: FastifyRequest) => {
      const auth = request.auth;
      if (!auth) throw AppError.unauthenticated();

      // Permission checks are meaningless without a tenant: the caller must finish onboarding.
      if (!auth.organizationId) {
        throw AppError.forbidden('Create or join an organization before using this resource.');
      }
      if (!auth.permissions.includes(permission)) {
        throw AppError.forbidden(`This action requires the "${permission}" permission.`);
      }
    };
  });
}

/**
 * Guards a branch-scoped resource. A caller whose roles are limited to specific branches gets a
 * 404 for anything else — the branch must not even be revealed to exist.
 */
export function assertBranchAccess(auth: AuthContext, branchId: string): void {
  if (auth.branches === null) return;
  if (!auth.branches.includes(branchId)) {
    throw AppError.notFound('The requested branch was not found.');
  }
}

/** Fails fast in a handler when a route needs a tenant but the caller has not selected one. */
export function requireOrganization(auth: AuthContext | null): string {
  if (!auth) throw AppError.unauthenticated();
  if (!auth.organizationId) {
    throw AppError.forbidden('Select an organization before using this resource.');
  }
  return auth.organizationId;
}

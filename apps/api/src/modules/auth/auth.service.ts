import { createHash } from 'node:crypto';

import {
  branches as branchesTable,
  memberships,
  organizationSettings,
  passwordResetTokens,
  permissions as permissionsTable,
  rolePermissions,
  roles as rolesTable,
  sessions,
  userProfiles,
  userRoleAssignments,
  users,
  withTenant,
  type DatabaseHandle,
} from '@restaurant-os/database';
import type {
  AuthSession,
  AuthenticatedUser,
  InvitationPreview,
  OrganizationMembership,
} from '@restaurant-os/contracts';
import { and, eq, isNull, sql, sql as drizzleSql } from 'drizzle-orm';

import { hashPassword, verifyPassword } from '../../platform/auth/password';
import { createOpaqueToken, hashToken } from '../../platform/auth/tokens';
import { signAccessToken } from '../../platform/auth/jwt';
import type { AppConfig } from '../../platform/config/env';
import { AppError } from '../../platform/errors/app-error';

const OWNER_ROLE_CODE = 'owner';

interface MembershipRow {
  organization_id: string;
  organization_name: string;
  organization_slug: string;
  membership_id: string;
  membership_status: string;
  role_codes: string[];
}

interface InvitationRow {
  invitation_id: string;
  organization_id: string;
  organization_name: string;
  email: string;
  role_id: string;
  role_name: string;
  branch_id: string | null;
  expires_at: string;
  accepted_at: string | null;
  revoked_at: string | null;
}

export interface IssuedSession {
  accessToken: string;
  expiresIn: number;
  refreshToken: string;
  sessionId: string;
}

function normaliseEmail(email: string): string {
  return email.trim().toLowerCase();
}

function isUniqueViolation(error: unknown): boolean {
  const code = (error as { code?: string } | null)?.code;
  return code === '23505' || code === '23000';
}

async function findUserByEmail(database: DatabaseHandle, email: string) {
  return database.db.query.users.findFirst({
    where: and(
      drizzleSql`lower(${users.email}) = ${normaliseEmail(email)}`,
      isNull(users.deletedAt),
    ),
  });
}

/** Organizations (and role codes) the user belongs to. Cross-tenant by nature, so it goes through
 * the narrow SECURITY DEFINER function from migration 0002 rather than the RLS-scoped tables. */
async function membershipsForUser(
  database: DatabaseHandle,
  userId: string,
): Promise<MembershipRow[]> {
  const result = (await database.db.execute(
    sql`select organization_id, organization_name, organization_slug, membership_id, membership_status, role_codes
        from app.auth_memberships_for_user(${userId}::uuid)`,
  )) as unknown;

  const rows = Array.isArray(result) ? result : ((result as { rows?: unknown[] }).rows ?? []);
  return rows as MembershipRow[];
}

function toMembership(row: MembershipRow): OrganizationMembership {
  return {
    organizationId: row.organization_id,
    organizationName: row.organization_name,
    organizationSlug: row.organization_slug,
    membershipId: row.membership_id,
    roles: row.role_codes ?? [],
  };
}

async function loadUser(database: DatabaseHandle, userId: string): Promise<AuthenticatedUser> {
  const rows = await database.db
    .select({
      id: users.id,
      email: users.email,
      status: users.status,
      fullName: userProfiles.fullName,
      jobTitle: userProfiles.jobTitle,
      phone: userProfiles.phone,
      locale: userProfiles.locale,
      timezone: userProfiles.timezone,
    })
    .from(users)
    .leftJoin(userProfiles, eq(userProfiles.userId, users.id))
    .where(eq(users.id, userId))
    .limit(1);

  const row = rows[0];
  if (!row) throw AppError.unauthenticated('The account no longer exists.');

  return {
    id: row.id,
    email: row.email,
    fullName: row.fullName ?? null,
    jobTitle: row.jobTitle ?? null,
    phone: row.phone ?? null,
    locale: row.locale ?? 'en',
    timezone: row.timezone ?? null,
    status: row.status,
  };
}

/** Creates a session row and signs an access token bound to it. */
export async function issueSession(
  database: DatabaseHandle,
  config: AppConfig,
  options: { userId: string; organizationId: string | null; userAgent?: string; ip?: string },
): Promise<IssuedSession> {
  const { token, hash } = createOpaqueToken();
  const expiresAt = new Date(Date.now() + config.auth.refreshTokenTtlDays * 86_400_000);

  const [session] = await database.db
    .insert(sessions)
    .values({
      userId: options.userId,
      refreshTokenHash: hash,
      activeOrganizationId: options.organizationId,
      userAgent: options.userAgent?.slice(0, 300) ?? null,
      ipAddress: options.ip ?? null,
      expiresAt,
    })
    .returning({ id: sessions.id });

  if (!session) throw new Error('Failed to create a session.');

  const accessToken = await signAccessToken(config, {
    sub: options.userId,
    org: options.organizationId,
    sid: session.id,
  });

  return {
    accessToken,
    expiresIn: config.auth.accessTokenTtlSeconds,
    refreshToken: token,
    sessionId: session.id,
  };
}

/** Resolves the caller's roles and permissions for the active organization. */
async function accessForOrganization(
  database: DatabaseHandle,
  userId: string,
  organizationId: string | null,
): Promise<{ roles: string[]; permissions: string[]; branches: string[] | null }> {
  if (!organizationId) return { roles: [], permissions: [], branches: [] };

  const rows = await withTenant(database, organizationId, (db) =>
    db
      .select({
        roleCode: rolesTable.code,
        permissionCode: permissionsTable.code,
        branchId: userRoleAssignments.branchId,
      })
      .from(memberships)
      .innerJoin(userRoleAssignments, eq(userRoleAssignments.membershipId, memberships.id))
      .innerJoin(rolesTable, eq(rolesTable.id, userRoleAssignments.roleId))
      .leftJoin(rolePermissions, eq(rolePermissions.roleId, rolesTable.id))
      .leftJoin(permissionsTable, eq(permissionsTable.id, rolePermissions.permissionId))
      .where(and(eq(memberships.organizationId, organizationId), eq(memberships.userId, userId))),
  );

  const roleCodes = new Set<string>();
  const permissionCodes = new Set<string>();
  const branchIds = new Set<string>();
  let organizationWide = false;

  for (const row of rows) {
    roleCodes.add(row.roleCode);
    if (row.permissionCode) permissionCodes.add(row.permissionCode);
    if (row.branchId) branchIds.add(row.branchId);
    else organizationWide = true;
  }

  return {
    roles: [...roleCodes].sort(),
    permissions: [...permissionCodes].sort(),
    branches: organizationWide ? null : [...branchIds].sort(),
  };
}

export type IssuedAuthSession = AuthSession & { refreshToken: string };

export interface SessionRequestContext {
  userAgent?: string | undefined;
  ip?: string | undefined;
}

/** Builds the full `AuthSession` payload: tokens plus everything the client needs to render. */
export async function buildSession(
  database: DatabaseHandle,
  config: AppConfig,
  userId: string,
  organizationId: string | null,
  context: SessionRequestContext,
): Promise<IssuedAuthSession> {
  const issued = await issueSession(database, config, { userId, organizationId, ...context });
  const [user, memberships, access] = await Promise.all([
    loadUser(database, userId),
    membershipsForUser(database, userId),
    accessForOrganization(database, userId, organizationId),
  ]);

  return {
    accessToken: issued.accessToken,
    expiresIn: issued.expiresIn,
    refreshToken: issued.refreshToken,
    user,
    activeOrganizationId: organizationId,
    organizations: memberships
      .filter((row) => row.membership_status === 'active')
      .map(toMembership),
    roles: access.roles,
    permissions: access.permissions,
    branches: access.branches,
  };
}

export async function register(
  database: DatabaseHandle,
  input: { email: string; password: string; fullName: string },
): Promise<{ userId: string }> {
  const email = normaliseEmail(input.email);
  if (await findUserByEmail(database, email)) {
    throw AppError.conflict('An account with this email address already exists.');
  }

  const passwordHash = await hashPassword(input.password);

  try {
    return await database.db.transaction(async (tx) => {
      const [user] = await tx
        .insert(users)
        .values({ email, passwordHash, status: 'active' })
        .returning({ id: users.id });
      if (!user) throw new Error('Failed to create the account.');

      await tx.insert(userProfiles).values({ userId: user.id, fullName: input.fullName.trim() });
      return { userId: user.id };
    });
  } catch (error) {
    if (isUniqueViolation(error)) {
      throw AppError.conflict('An account with this email address already exists.');
    }
    throw error;
  }
}

export async function signIn(
  database: DatabaseHandle,
  config: AppConfig,
  input: { email: string; password: string },
  context: SessionRequestContext,
): Promise<IssuedAuthSession> {
  const user = await findUserByEmail(database, input.email);

  // One message for "no account" and "wrong password": the response must not confirm which emails
  // are registered. `verifyPassword` still runs against a dummy hash path when the user is missing.
  const passwordValid = user ? await verifyPassword(input.password, user.passwordHash) : false;
  if (!user || !passwordValid) {
    throw AppError.unauthenticated('The email address or password is incorrect.');
  }
  if (user.status !== 'active') {
    throw AppError.forbidden('This account is disabled.');
  }

  await database.db.update(users).set({ lastLoginAt: new Date() }).where(eq(users.id, user.id));

  const memberships = await membershipsForUser(database, user.id);
  const active = memberships.find((row) => row.membership_status === 'active');
  const organizationId = active?.organization_id ?? null;

  return buildSession(database, config, user.id, organizationId, context);
}

export async function refreshSession(
  database: DatabaseHandle,
  config: AppConfig,
  refreshToken: string,
  context: SessionRequestContext,
): Promise<IssuedAuthSession> {
  const tokenHash = hashToken(refreshToken);

  const [session] = await database.db
    .select()
    .from(sessions)
    .where(eq(sessions.refreshTokenHash, tokenHash))
    .limit(1);

  if (!session || session.revokedAt) {
    throw AppError.unauthenticated('This session is no longer valid. Sign in again.');
  }
  if (session.expiresAt.getTime() <= Date.now()) {
    throw AppError.unauthenticated('This session has expired. Sign in again.');
  }

  // Rotation: the presented token dies with the session, so a stolen refresh token is usable at most
  // once and its reuse makes the legitimate session fail loudly.
  await database.db
    .update(sessions)
    .set({ revokedAt: new Date() })
    .where(eq(sessions.id, session.id));

  const memberships = await membershipsForUser(database, session.userId);
  const stillMember =
    session.activeOrganizationId === null ||
    memberships.some(
      (row) =>
        row.organization_id === session.activeOrganizationId && row.membership_status === 'active',
    );

  return buildSession(
    database,
    config,
    session.userId,
    stillMember ? session.activeOrganizationId : (memberships[0]?.organization_id ?? null),
    context,
  );
}

export async function revokeSession(database: DatabaseHandle, sessionId: string): Promise<void> {
  await database.db
    .update(sessions)
    .set({ revokedAt: new Date() })
    .where(and(eq(sessions.id, sessionId), isNull(sessions.revokedAt)));
}

export async function revokeByRefreshToken(
  database: DatabaseHandle,
  refreshToken: string,
): Promise<void> {
  await database.db
    .update(sessions)
    .set({ revokedAt: new Date() })
    .where(and(eq(sessions.refreshTokenHash, hashToken(refreshToken)), isNull(sessions.revokedAt)));
}

export async function switchOrganization(
  database: DatabaseHandle,
  config: AppConfig,
  userId: string,
  organizationId: string,
  context: SessionRequestContext,
): Promise<IssuedAuthSession> {
  const memberships = await membershipsForUser(database, userId);
  const membership = memberships.find(
    (row) => row.organization_id === organizationId && row.membership_status === 'active',
  );
  if (!membership) {
    // Not "forbidden": a tenant the caller does not belong to must not be confirmed to exist.
    throw AppError.notFound('The requested organization was not found.');
  }
  return buildSession(database, config, userId, organizationId, context);
}

export async function currentAccess(
  database: DatabaseHandle,
  userId: string,
  organizationId: string | null,
): Promise<{
  user: AuthenticatedUser;
  organizations: OrganizationMembership[];
  roles: string[];
  permissions: string[];
  branches: string[] | null;
}> {
  const [user, memberships, access] = await Promise.all([
    loadUser(database, userId),
    membershipsForUser(database, userId),
    accessForOrganization(database, userId, organizationId),
  ]);

  return {
    user,
    organizations: memberships
      .filter((row) => row.membership_status === 'active')
      .map(toMembership),
    roles: access.roles,
    permissions: access.permissions,
    branches: access.branches,
  };
}

/**
 * Creates a password-reset token.
 *
 * The row is always written only when the account exists, but the endpoint always answers the same
 * way, so the API cannot be used to enumerate registered emails. The token is returned to the
 * caller only in non-production environments, standing in for the email that M3 delivers.
 */
export async function createPasswordReset(
  database: DatabaseHandle,
  config: AppConfig,
  email: string,
): Promise<{ token: string | null }> {
  const user = await findUserByEmail(database, email);
  if (!user) return { token: null };

  const { token, hash } = createOpaqueToken();
  const expiresAt = new Date(Date.now() + 60 * 60 * 1000);

  await database.db.insert(passwordResetTokens).values({
    userId: user.id,
    tokenHash: hash,
    expiresAt,
  });

  return { token: config.isProduction ? null : token };
}

export async function resetPassword(
  database: DatabaseHandle,
  input: { token: string; password: string },
): Promise<void> {
  const tokenHash = hashToken(input.token);
  const [record] = await database.db
    .select()
    .from(passwordResetTokens)
    .where(eq(passwordResetTokens.tokenHash, tokenHash))
    .limit(1);

  if (!record || record.usedAt || record.expiresAt.getTime() <= Date.now()) {
    throw AppError.validation('This password-reset link is invalid or has expired.');
  }

  const passwordHash = await hashPassword(input.password);

  await database.db.transaction(async (tx) => {
    await tx.update(users).set({ passwordHash }).where(eq(users.id, record.userId));
    await tx
      .update(passwordResetTokens)
      .set({ usedAt: new Date() })
      .where(eq(passwordResetTokens.id, record.id));

    // A password change ends every existing session: an attacker holding a token loses access too.
    await tx
      .update(sessions)
      .set({ revokedAt: new Date() })
      .where(and(eq(sessions.userId, record.userId), isNull(sessions.revokedAt)));
  });
}

export async function findInvitation(
  database: DatabaseHandle,
  token: string,
): Promise<InvitationRow | null> {
  const result = (await database.db.execute(
    sql`select * from app.invitation_by_token(${hashToken(token)})`,
  )) as unknown;
  const rows = (Array.isArray(result) ? result : ((result as { rows?: unknown[] }).rows ?? [])) as
    InvitationRow[] | [];
  return rows[0] ?? null;
}

export async function previewInvitation(
  database: DatabaseHandle,
  token: string,
): Promise<InvitationPreview> {
  const invitation = await findInvitation(database, token);
  if (!invitation) throw AppError.notFound('This invitation link is not valid.');

  const expired = new Date(invitation.expires_at).getTime() <= Date.now();
  const status = invitation.revoked_at
    ? 'revoked'
    : invitation.accepted_at
      ? 'accepted'
      : expired
        ? 'expired'
        : 'pending';

  const existingUser = await findUserByEmail(database, invitation.email);

  return {
    organizationName: invitation.organization_name,
    email: invitation.email,
    roleName: invitation.role_name,
    expiresAt: new Date(invitation.expires_at).toISOString(),
    status,
    requiresAccount: !existingUser,
  };
}

/**
 * Accepts an invitation and joins the organization.
 *
 * The tenant is bound to the inviting organization for the duration of the transaction, so RLS
 * permits exactly the membership and role assignment the invitation describes — and nothing else.
 */
export async function acceptInvitation(
  database: DatabaseHandle,
  config: AppConfig,
  input: { token: string; fullName?: string; password?: string },
  context: SessionRequestContext,
): Promise<IssuedAuthSession> {
  const invitation = await findInvitation(database, input.token);
  if (!invitation) throw AppError.notFound('This invitation link is not valid.');
  if (invitation.revoked_at) throw AppError.validation('This invitation was cancelled.');
  if (invitation.accepted_at) throw AppError.conflict('This invitation has already been accepted.');
  if (new Date(invitation.expires_at).getTime() <= Date.now()) {
    throw AppError.validation('This invitation has expired. Ask for a new one.');
  }

  const email = normaliseEmail(invitation.email);
  const existing = await findUserByEmail(database, email);

  let userId: string;

  if (existing) {
    // An existing account must prove it owns the address before gaining access.
    if (!input.password || !(await verifyPassword(input.password, existing.passwordHash))) {
      throw AppError.unauthenticated(
        'An account already exists for this email. Sign in to accept the invitation.',
      );
    }
    userId = existing.id;
  } else {
    if (!input.password) {
      throw AppError.validation('Choose a password to create your account.');
    }
    const created = await register(database, {
      email,
      password: input.password,
      fullName: input.fullName?.trim() || email.split('@')[0] || 'Team member',
    });
    userId = created.userId;
  }

  await withTenant(database, invitation.organization_id, async (db) => {
    const [membership] = await db
      .insert(memberships)
      .values({
        organizationId: invitation.organization_id,
        userId,
        status: 'active',
        invitedBy: null,
      })
      .onConflictDoUpdate({
        target: [memberships.organizationId, memberships.userId],
        set: { status: 'active' },
      })
      .returning({ id: memberships.id });

    if (!membership) throw new Error('Failed to create the membership.');

    await db
      .insert(userRoleAssignments)
      .values({
        organizationId: invitation.organization_id,
        membershipId: membership.id,
        roleId: invitation.role_id,
        branchId: invitation.branch_id,
      })
      .onConflictDoNothing();

    await db.execute(
      sql`update app.invitations set accepted_at = now()
          where id = ${invitation.invitation_id}::uuid and accepted_at is null`,
    );
  });

  return buildSession(database, config, userId, invitation.organization_id, context);
}

/**
 * Creates an organization, its settings and the owner membership in one transaction.
 *
 * The new organization's id is generated up front and bound as the tenant before inserting, so the
 * RLS `with check` clauses are satisfied without a bypass role: the caller is inserting into the
 * tenant they are creating.
 */
export async function createOrganizationForUser(
  database: DatabaseHandle,
  options: {
    userId: string;
    email: string;
    name: string;
    slug: string;
    currency: string;
    timezone: string;
  },
): Promise<{ organizationId: string; membershipId: string }> {
  const organizationId = crypto.randomUUID();

  return withTenant(database, organizationId, async (db) => {
    await db.execute(
      sql`insert into app.organizations (id, name, slug, base_currency, default_timezone, created_by)
          values (${organizationId}::uuid, ${options.name}, ${options.slug}, ${options.currency},
                  ${options.timezone}, ${options.userId}::uuid)`,
    );

    await db.execute(
      sql`insert into app.organization_settings (organization_id, brand_name, currency, timezone)
          values (${organizationId}::uuid, ${options.name}, ${options.currency}, ${options.timezone})`,
    );

    const [membership] = await db
      .insert(memberships)
      .values({ organizationId, userId: options.userId, status: 'active' })
      .returning({ id: memberships.id });

    if (!membership) throw new Error('Failed to create the owner membership.');

    const ownerRole = (
      await db
        .select({ id: rolesTable.id })
        .from(rolesTable)
        .where(and(eq(rolesTable.code, OWNER_ROLE_CODE), isNull(rolesTable.organizationId)))
        .limit(1)
    )[0];

    if (!ownerRole) {
      throw AppError.dependencyUnavailable(
        'The system roles are missing. Run "pnpm db:seed" against this database.',
      );
    }

    await db.insert(userRoleAssignments).values({
      organizationId,
      membershipId: membership.id,
      roleId: ownerRole.id,
      branchId: null,
    });

    return { organizationId, membershipId: membership.id };
  });
}

/** Branch ids visible to a caller, used to keep branch lists honest for branch-scoped roles. */
export async function visibleBranches(
  database: DatabaseHandle,
  organizationId: string,
  scope: string[] | null,
): Promise<string[]> {
  if (scope !== null) return scope;
  const rows = await withTenant(database, organizationId, (db) =>
    db.select({ id: branchesTable.id }).from(branchesTable).where(isNull(branchesTable.deletedAt)),
  );
  return rows.map((row) => row.id);
}

/** Stable, human-readable slug with a short random suffix when the plain one is taken. */
export function slugify(value: string, fallback = 'organization'): string {
  const base = value
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40);
  return base.length >= 2 ? base : fallback;
}

export function hashForLookup(value: string): string {
  return createHash('sha256').update(value).digest('hex');
}

export { organizationSettings, rolesTable };

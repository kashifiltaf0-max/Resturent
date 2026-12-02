import type { FastifyInstance } from 'fastify';

export const PASSWORD = 'correct-horse-battery-staple';

export interface Session {
  accessToken: string;
  refreshToken: string;
  userId: string;
  organizationId: string | null;
}

/** Session payload returned by register/login/switch/accept. */
interface AuthBody {
  accessToken: string;
  refreshToken: string;
  user: { id: string };
  activeOrganizationId: string | null;
}

interface OrganizationBody {
  id: string;
  slug: string;
}

interface IdBody {
  id: string;
}

interface RolesBody {
  data: Array<{ code: string; id: string }>;
}

interface InvitationBody {
  data: Array<{ acceptUrl: string }>;
}

/** Parses an injected response body into the shape the call site expects. */
function json<T>(response: { body: string }): T {
  return JSON.parse(response.body) as T;
}

/** Registers an account and returns its session (the API returns tokens for `x-client-type: api`). */
export async function registerUser(
  app: FastifyInstance,
  email: string,
  fullName = 'Test Person',
): Promise<Session> {
  const response = await app.inject({
    method: 'POST',
    url: '/api/v1/auth/register',
    headers: { 'x-client-type': 'api' },
    payload: { email, password: PASSWORD, fullName },
  });

  if (response.statusCode !== 201) {
    throw new Error(`register failed: ${response.statusCode} ${response.body}`);
  }
  const body = json<AuthBody>(response);
  return {
    accessToken: body.accessToken,
    refreshToken: body.refreshToken,
    userId: body.user.id,
    organizationId: null,
  };
}

export async function login(app: FastifyInstance, email: string): Promise<Session> {
  const response = await app.inject({
    method: 'POST',
    url: '/api/v1/auth/login',
    headers: { 'x-client-type': 'api' },
    payload: { email, password: PASSWORD },
  });
  if (response.statusCode !== 200) {
    throw new Error(`login failed: ${response.statusCode} ${response.body}`);
  }
  const body = json<AuthBody>(response);
  return {
    accessToken: body.accessToken,
    refreshToken: body.refreshToken,
    userId: body.user.id,
    organizationId: body.activeOrganizationId,
  };
}

export async function createOrganization(
  app: FastifyInstance,
  session: Session,
  name: string,
): Promise<{ organizationId: string; slug: string }> {
  const response = await app.inject({
    method: 'POST',
    url: '/api/v1/organizations',
    headers: { authorization: `Bearer ${session.accessToken}` },
    payload: { name },
  });
  if (response.statusCode !== 201) {
    throw new Error(`createOrganization failed: ${response.statusCode} ${response.body}`);
  }
  const body = json<OrganizationBody>(response);
  return { organizationId: body.id, slug: body.slug };
}

/** Re-issues the token with the (new) active organization bound. */
export async function switchTo(
  app: FastifyInstance,
  session: Session,
  organizationId: string,
): Promise<Session> {
  const response = await app.inject({
    method: 'POST',
    url: '/api/v1/auth/switch-organization',
    headers: { authorization: `Bearer ${session.accessToken}`, 'x-client-type': 'api' },
    payload: { organizationId },
  });
  if (response.statusCode !== 200) {
    throw new Error(`switch failed: ${response.statusCode} ${response.body}`);
  }
  const body = json<AuthBody>(response);
  return {
    accessToken: body.accessToken,
    refreshToken: body.refreshToken,
    userId: body.user.id,
    organizationId: body.activeOrganizationId,
  };
}

export async function createRestaurant(
  app: FastifyInstance,
  session: Session,
  organizationId: string,
  name = 'Ember Kitchen',
): Promise<{ restaurantId: string }> {
  const response = await app.inject({
    method: 'POST',
    url: `/api/v1/organizations/${organizationId}/restaurants`,
    headers: { authorization: `Bearer ${session.accessToken}` },
    payload: { name },
  });
  if (response.statusCode !== 201) {
    throw new Error(`createRestaurant failed: ${response.statusCode} ${response.body}`);
  }
  return { restaurantId: json<IdBody>(response).id };
}

export async function createBranch(
  app: FastifyInstance,
  session: Session,
  restaurantId: string,
  code: string,
  name = `Branch ${code}`,
): Promise<{ branchId: string }> {
  const response = await app.inject({
    method: 'POST',
    url: `/api/v1/restaurants/${restaurantId}/branches`,
    headers: { authorization: `Bearer ${session.accessToken}` },
    payload: { name, code },
  });
  if (response.statusCode !== 201) {
    throw new Error(`createBranch failed: ${response.statusCode} ${response.body}`);
  }
  return { branchId: json<IdBody>(response).id };
}

export async function rolesFor(
  app: FastifyInstance,
  session: Session,
  organizationId: string,
): Promise<Record<string, string>> {
  const response = await app.inject({
    method: 'GET',
    url: `/api/v1/organizations/${organizationId}/roles`,
    headers: { authorization: `Bearer ${session.accessToken}` },
  });
  const body = json<RolesBody>(response);
  return Object.fromEntries(body.data.map((role) => [role.code, role.id]));
}

/**
 * Invites a user by email and accepts the invitation as a brand-new account, returning its session.
 * This is the real flow — there is no shortcut that inserts a membership directly.
 */
export async function inviteMember(
  app: FastifyInstance,
  inviter: Session,
  organizationId: string,
  options: { email: string; roleCode: string; branchId?: string },
): Promise<Session> {
  const roles = await rolesFor(app, inviter, organizationId);
  const roleId = roles[options.roleCode];
  if (!roleId) throw new Error(`unknown role ${options.roleCode}`);

  const invite = await app.inject({
    method: 'POST',
    url: `/api/v1/organizations/${organizationId}/invitations`,
    headers: { authorization: `Bearer ${inviter.accessToken}` },
    payload: {
      email: options.email,
      roleId,
      ...(options.branchId ? { branchId: options.branchId } : {}),
    },
  });
  if (invite.statusCode !== 201) {
    throw new Error(`invite failed: ${invite.statusCode} ${invite.body}`);
  }

  const acceptUrl = json<InvitationBody>(invite).data[0]?.acceptUrl ?? '';
  const token = new URL(acceptUrl).searchParams.get('token');
  if (!token) throw new Error('invitation had no token');

  const accept = await app.inject({
    method: 'POST',
    url: '/api/v1/auth/accept-invitation',
    headers: { 'x-client-type': 'api' },
    payload: { token, password: PASSWORD, fullName: 'Invited Person' },
  });
  if (accept.statusCode !== 200) {
    throw new Error(`accept failed: ${accept.statusCode} ${accept.body}`);
  }

  const body = json<AuthBody>(accept);
  return {
    accessToken: body.accessToken,
    refreshToken: body.refreshToken,
    userId: body.user.id,
    organizationId: body.activeOrganizationId,
  };
}

/** Creates a tenant with one restaurant and two branches, owned by a fresh account. */
export async function seedTenant(app: FastifyInstance, name: string) {
  const email = `${name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}@example.test`;
  const owner = await registerUser(app, email, `${name} Owner`);
  const { organizationId } = await createOrganization(app, owner, name);
  const ownerSession = await switchTo(app, owner, organizationId);
  const { restaurantId } = await createRestaurant(app, ownerSession, organizationId);
  const { branchId: branchA } = await createBranch(app, ownerSession, restaurantId, 'MAIN');
  const { branchId: branchB } = await createBranch(app, ownerSession, restaurantId, 'SECOND');

  return { email, owner: ownerSession, organizationId, restaurantId, branchA, branchB };
}

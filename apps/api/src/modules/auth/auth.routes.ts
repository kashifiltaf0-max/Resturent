import {
  AcceptInvitationRequestSchema,
  AuthSessionSchema,
  ErrorEnvelope,
  ForgotPasswordRequestSchema,
  InvitationPreviewSchema,
  LoginRequestSchema,
  MeResponseSchema,
  MessageResponseSchema,
  RefreshRequestSchema,
  RegisterRequestSchema,
  ResetPasswordRequestSchema,
  SwitchOrganizationRequestSchema,
} from '@restaurant-os/contracts';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';

import { AppError } from '../../platform/errors/app-error';
import {
  acceptInvitation,
  buildSession,
  createPasswordReset,
  currentAccess,
  previewInvitation,
  refreshSession,
  register,
  resetPassword,
  revokeSession,
  revokeByRefreshToken,
  signIn,
  switchOrganization,
} from './auth.service';

const REFRESH_COOKIE = 'sm_refresh';

const errorResponses = {
  400: ErrorEnvelope,
  401: ErrorEnvelope,
  403: ErrorEnvelope,
  404: ErrorEnvelope,
  409: ErrorEnvelope,
  422: ErrorEnvelope,
  500: ErrorEnvelope,
} as const;

/**
 * Browsers keep the refresh token in an httpOnly cookie so page scripts (and therefore XSS) cannot
 * read it. Non-browser clients — the test suite, native apps — have no cookie jar, so they opt in to
 * receiving the token in the response body with `x-client-type: api`.
 */
function wantsTokenInBody(request: FastifyRequest): boolean {
  return request.headers['x-client-type'] === 'api';
}

function sessionContext(request: FastifyRequest) {
  return {
    userAgent: request.headers['user-agent'],
    ip: request.ip,
  };
}

export async function authRoutes(app: FastifyInstance): Promise<void> {
  const config = app.config;

  function setRefreshCookie(reply: FastifyReply, token: string): void {
    void reply.setCookie(REFRESH_COOKIE, token, {
      httpOnly: true,
      sameSite: 'lax',
      secure: config.isProduction,
      path: '/',
      maxAge: config.auth.refreshTokenTtlDays * 86_400,
    });
  }

  app.post(
    '/auth/register',
    {
      schema: {
        tags: ['Authentication'],
        summary: 'Create an account',
        description:
          'Creates a user and profile, and returns a session. The account has no organization yet: onboarding is the next step.',
        body: RegisterRequestSchema,
        response: { 201: AuthSessionSchema, ...errorResponses },
      },
    },
    async (request, reply) => {
      const body = request.body as { email: string; password: string; fullName: string };
      const { userId } = await register(app.database!, body);
      const session = await buildSession(
        app.database!,
        config,
        userId,
        null,
        sessionContext(request),
      );

      setRefreshCookie(reply, session.refreshToken);
      request.log.info({ userId }, 'account created');

      return reply
        .code(201)
        .send(wantsTokenInBody(request) ? session : { ...session, refreshToken: undefined });
    },
  );

  app.post(
    '/auth/login',
    {
      schema: {
        tags: ['Authentication'],
        summary: 'Sign in',
        body: LoginRequestSchema,
        response: { 200: AuthSessionSchema, ...errorResponses },
      },
    },
    async (request, reply) => {
      const body = request.body as { email: string; password: string };
      const session = await signIn(app.database!, config, body, sessionContext(request));

      setRefreshCookie(reply, session.refreshToken);
      return reply
        .code(200)
        .send(wantsTokenInBody(request) ? session : { ...session, refreshToken: undefined });
    },
  );

  app.post(
    '/auth/refresh',
    {
      schema: {
        tags: ['Authentication'],
        summary: 'Rotate the session',
        description:
          'Exchanges a refresh token (cookie or body) for a new access token. The presented token is invalidated.',
        body: RefreshRequestSchema,
        response: { 200: AuthSessionSchema, ...errorResponses },
      },
    },
    async (request, reply) => {
      const body = request.body as { refreshToken?: string };
      const token = body.refreshToken ?? request.cookies[REFRESH_COOKIE];
      if (!token) throw AppError.unauthenticated('No refresh token was presented.');

      const session = await refreshSession(app.database!, config, token, sessionContext(request));
      setRefreshCookie(reply, session.refreshToken);

      return reply
        .code(200)
        .send(wantsTokenInBody(request) ? session : { ...session, refreshToken: undefined });
    },
  );

  app.post(
    '/auth/logout',
    {
      preHandler: [app.authenticate],
      schema: {
        tags: ['Authentication'],
        summary: 'Sign out',
        description: 'Revokes the current session. Safe to call twice.',
        body: RefreshRequestSchema,
        response: { 200: MessageResponseSchema, ...errorResponses },
      },
    },
    async (request, reply) => {
      const body = request.body as { refreshToken?: string };
      if (request.auth) await revokeSession(app.database!, request.auth.sessionId);
      if (body.refreshToken) await revokeByRefreshToken(app.database!, body.refreshToken);

      void reply.clearCookie(REFRESH_COOKIE, { path: '/' });
      return reply.code(200).send({ message: 'Signed out.' });
    },
  );

  app.post(
    '/auth/forgot-password',
    {
      schema: {
        tags: ['Authentication'],
        summary: 'Request a password reset',
        description:
          'Always answers 202, whether or not the address is registered, so accounts cannot be enumerated.',
        body: ForgotPasswordRequestSchema,
        response: { 202: MessageResponseSchema, ...errorResponses },
      },
    },
    async (request, reply) => {
      const body = request.body as { email: string };
      await createPasswordReset(app.database!, config, body.email);

      return reply.code(202).send({
        message: 'If that address has an account, a reset link has been sent.',
      });
    },
  );

  app.post(
    '/auth/reset-password',
    {
      schema: {
        tags: ['Authentication'],
        summary: 'Complete a password reset',
        description: 'Sets a new password and revokes every existing session for the account.',
        body: ResetPasswordRequestSchema,
        response: { 200: MessageResponseSchema, ...errorResponses },
      },
    },
    async (request, reply) => {
      await resetPassword(app.database!, request.body as { token: string; password: string });
      return reply.code(200).send({ message: 'Password updated. Sign in with the new password.' });
    },
  );

  app.get(
    '/auth/me',
    {
      preHandler: [app.authenticate],
      schema: {
        tags: ['Authentication'],
        summary: 'Current account, memberships and permissions',
        response: { 200: MeResponseSchema, ...errorResponses },
      },
    },
    async (request) => {
      const auth = request.auth!;
      const access = await currentAccess(app.database!, auth.userId, auth.organizationId);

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
    '/auth/switch-organization',
    {
      preHandler: [app.authenticate],
      schema: {
        tags: ['Authentication'],
        summary: 'Switch the active organization',
        description:
          'Issues a new access token scoped to another organization the caller belongs to.',
        body: SwitchOrganizationRequestSchema,
        response: { 200: AuthSessionSchema, ...errorResponses },
      },
    },
    async (request, reply) => {
      const body = request.body as { organizationId: string };
      const session = await switchOrganization(
        app.database!,
        config,
        request.auth!.userId,
        body.organizationId,
        sessionContext(request),
      );

      setRefreshCookie(reply, session.refreshToken);
      return reply
        .code(200)
        .send(wantsTokenInBody(request) ? session : { ...session, refreshToken: undefined });
    },
  );

  app.get(
    '/invitations/:token',
    {
      schema: {
        tags: ['Invitations'],
        summary: 'Preview an invitation',
        description: 'Public: shows who invited whom, so the acceptance screen can be rendered.',
        params: { type: 'object', properties: { token: { type: 'string' } }, required: ['token'] },
        response: { 200: InvitationPreviewSchema, ...errorResponses },
      },
    },
    async (request) => {
      const { token } = request.params as { token: string };
      return previewInvitation(app.database!, token);
    },
  );

  app.post(
    '/auth/accept-invitation',
    {
      schema: {
        tags: ['Invitations'],
        summary: 'Accept an invitation',
        description:
          'Creates the account if needed, joins the organization with the invited role, and signs the user in.',
        body: AcceptInvitationRequestSchema,
        response: { 200: AuthSessionSchema, ...errorResponses },
      },
    },
    async (request, reply) => {
      const session = await acceptInvitation(
        app.database!,
        config,
        request.body as { token: string; fullName?: string; password?: string },
        sessionContext(request),
      );

      setRefreshCookie(reply, session.refreshToken);
      return reply
        .code(200)
        .send(wantsTokenInBody(request) ? session : { ...session, refreshToken: undefined });
    },
  );
}

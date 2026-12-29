import { jwtVerify, SignJWT } from 'jose';

import type { AppConfig } from '../config/env';
import { AppError } from '../errors/app-error';

/** Access-token claims. Deliberately small: permissions are resolved per request, never trusted
 * from the token, so revoking a role takes effect immediately. */
export interface AccessTokenClaims {
  /** User id. */
  sub: string;
  /** Active organization, or null before onboarding. */
  org: string | null;
  /** Session id, so a token can be tied to a revocable session. */
  sid: string;
}

const ISSUER = 'serve-mind-api';
const AUDIENCE = 'serve-mind-app';

export async function signAccessToken(
  config: AppConfig,
  claims: AccessTokenClaims,
): Promise<string> {
  const secret = new TextEncoder().encode(config.auth.jwtSecret);
  return new SignJWT({ org: claims.org, sid: claims.sid })
    .setProtectedHeader({ alg: 'HS256', typ: 'JWT' })
    .setSubject(claims.sub)
    .setIssuer(ISSUER)
    .setAudience(AUDIENCE)
    .setIssuedAt()
    .setExpirationTime(`${config.auth.accessTokenTtlSeconds}s`)
    .sign(secret);
}

export async function verifyAccessToken(
  config: AppConfig,
  token: string,
): Promise<AccessTokenClaims> {
  try {
    const secret = new TextEncoder().encode(config.auth.jwtSecret);
    // Pinning algorithms prevents the classic "alg: none" / algorithm-confusion attack.
    const { payload } = await jwtVerify(token, secret, {
      algorithms: ['HS256'],
      issuer: ISSUER,
      audience: AUDIENCE,
    });

    if (typeof payload.sub !== 'string' || typeof payload['sid'] !== 'string') {
      throw AppError.unauthenticated('The access token is malformed.');
    }
    const org = payload['org'];
    if (org !== null && typeof org !== 'string') {
      throw AppError.unauthenticated('The access token is malformed.');
    }

    return { sub: payload.sub, org: org ?? null, sid: payload['sid'] as string };
  } catch (error) {
    if (error instanceof AppError) throw error;
    throw AppError.unauthenticated('The access token is invalid or has expired.');
  }
}

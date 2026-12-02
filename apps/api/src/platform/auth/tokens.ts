import { createHash, randomBytes } from 'node:crypto';

/**
 * Opaque secrets (refresh tokens, invitations, password resets).
 *
 * The caller receives the raw token exactly once; only its SHA-256 digest is stored. A database leak
 * therefore does not hand out working credentials, and no token can be reconstructed from the row.
 */
export function createOpaqueToken(bytes = 32): { token: string; hash: string } {
  const token = randomBytes(bytes).toString('base64url');
  return { token, hash: hashToken(token) };
}

/** A table QR token: same shape, shorter, and safe to print on a card. */
export function createQrToken(): string {
  return randomBytes(18).toString('base64url');
}

export function hashToken(token: string): string {
  return createHash('sha256').update(token, 'utf8').digest('hex');
}

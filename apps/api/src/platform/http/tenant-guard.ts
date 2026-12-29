import { AppError } from '../errors/app-error';
import type { AuthContext } from './context';

/**
 * The organization id in the path must be the tenant bound to the caller's token.
 *
 * A mismatch is answered with 404 rather than 403: telling a caller "that organization exists but
 * is not yours" leaks the existence of other tenants' data.
 */
export function assertTenant(auth: AuthContext | null, organizationId: string): string {
  if (!auth) throw AppError.unauthenticated();
  if (!auth.organizationId || auth.organizationId !== organizationId) {
    throw AppError.notFound('The requested organization was not found.');
  }
  return organizationId;
}

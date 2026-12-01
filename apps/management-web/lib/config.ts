/**
 * Client-visible configuration.
 *
 * Only `NEXT_PUBLIC_*` variables may be read here: anything else would be inlinable into the
 * browser bundle. Server-only secrets stay in the API.
 */
export const clientConfig = {
  appName: 'ServeMind',
  surface: 'management',
  /** Empty means "same origin" — the app proxies `/api` to the API server. */
  apiBaseUrl: process.env.NEXT_PUBLIC_API_BASE_URL ?? '',
} as const;

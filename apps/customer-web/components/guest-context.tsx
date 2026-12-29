'use client';

import type { GuestTableContext } from '@restaurant-os/contracts';
import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react';

import { api } from '@/lib/api';
import { useResource } from '@/lib/use-resource';

interface GuestContextValue {
  token: string;
  /** Restaurant, branch, table and the dining session this phone belongs to. */
  table: GuestTableContext | null;
  loading: boolean;
  error: string | null;
  /** Re-reads the session (after an order, or when a guest taps "refresh"). */
  refresh: () => Promise<void>;
  currency: string;
}

const GuestContext = createContext<GuestContextValue | null>(null);

/**
 * Resolves the scanned table once per page load and shares it with every screen underneath.
 *
 * The API call is a POST because it may open a dining session; it is idempotent, so refreshing the
 * page or navigating between screens joins the same session rather than starting a new one.
 */
export function GuestProvider({ token, children }: { token: string; children: ReactNode }) {
  const resource = useResource<GuestTableContext>(
    () => api.post<GuestTableContext>(`/public/tables/${token}/session`),
    [token],
  );

  // A successful order changes `hasOrders`, so screens can refresh the context after checkout.
  const [version, setVersion] = useState(0);
  const refresh = useCallback(async () => {
    setVersion((value) => value + 1);
    await resource.reload();
  }, [resource]);

  const value = useMemo<GuestContextValue>(
    () => ({
      token,
      table: resource.data,
      loading: resource.loading,
      error: resource.error,
      refresh,
      currency: resource.data?.branch.currency ?? 'USD',
    }),
    // `version` participates so a refresh is observable to consumers that memoise on the context.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [token, resource.data, resource.loading, resource.error, refresh, version],
  );

  return <GuestContext.Provider value={value}>{children}</GuestContext.Provider>;
}

export function useGuest(): GuestContextValue {
  const context = useContext(GuestContext);
  if (!context) throw new Error('useGuest must be used inside <GuestProvider>.');
  return context;
}

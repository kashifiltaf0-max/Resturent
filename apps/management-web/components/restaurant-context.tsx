'use client';

import type { BranchListResponse, RestaurantListResponse } from '@restaurant-os/contracts';
import { SurfaceNotice } from '@restaurant-os/ui';
import { createContext, useContext, type ReactNode } from 'react';

import { useAuth } from '@/lib/auth-provider';
import { api } from '@/lib/api';
import { useResource } from '@/lib/use-resource';

type Restaurant = RestaurantListResponse['data'][number];
type Branch = BranchListResponse['data'][number];

interface RestaurantContextValue {
  restaurant: Restaurant | null;
  restaurantId: string | null;
  branches: Branch[];
  /** The branch the operator is working on: the selector's choice, else the first. */
  branchId: string | null;
  loading: boolean;
  error: string | null;
  reload: () => Promise<void>;
}

const RestaurantContext = createContext<RestaurantContextValue | null>(null);

const STORAGE_KEY = 'servemind.restaurant';
const BRANCH_KEY = 'servemind.branch';

/**
 * The restaurant every M2 screen works on.
 *
 * A tenant can own several brands; the catalogue, menus and floor all belong to one of them. This
 * provider picks the remembered restaurant (or the first one) and exposes it together with its
 * branches, so no screen has to re-derive "which restaurant am I editing?" from a query string.
 */
export function RestaurantProvider({ children }: { children: ReactNode }) {
  const { activeOrganizationId } = useAuth();

  const restaurants = useResource(
    () => api.get<RestaurantListResponse>(`/organizations/${activeOrganizationId}/restaurants`),
    [activeOrganizationId],
  );
  const branches = useResource(
    () => api.get<BranchListResponse>('/branches'),
    [activeOrganizationId],
  );

  const stored = typeof window === 'undefined' ? null : window.localStorage.getItem(STORAGE_KEY);
  const list = restaurants.data?.data ?? [];
  const restaurant = list.find((entry) => entry.id === stored) ?? list[0] ?? null;

  const storedBranch =
    typeof window === 'undefined' ? null : window.localStorage.getItem(BRANCH_KEY);
  const restaurantBranches = (branches.data?.data ?? []).filter(
    (branch) => !restaurant || branch.restaurantId === restaurant.id,
  );
  const branch =
    restaurantBranches.find((entry) => entry.id === storedBranch) ?? restaurantBranches[0] ?? null;

  const value: RestaurantContextValue = {
    restaurant,
    restaurantId: restaurant?.id ?? null,
    branches: restaurantBranches,
    branchId: branch?.id ?? null,
    loading: restaurants.loading || branches.loading,
    error: restaurants.error ?? branches.error,
    reload: async () => {
      await restaurants.reload();
      await branches.reload();
    },
  };

  return <RestaurantContext.Provider value={value}>{children}</RestaurantContext.Provider>;
}

export function useRestaurantContext(): RestaurantContextValue {
  const value = useContext(RestaurantContext);
  if (!value) throw new Error('useRestaurantContext must be used inside RestaurantProvider');
  return value;
}

/** Remembers the operator's choice so navigating between screens keeps the context. */
export function rememberRestaurant(restaurantId: string): void {
  window.localStorage.setItem(STORAGE_KEY, restaurantId);
}

export function rememberBranch(branchId: string): void {
  window.localStorage.setItem(BRANCH_KEY, branchId);
}

/** Standard "no restaurant yet" state: almost every M2 screen needs one before it can do anything. */
export function NoRestaurantNotice() {
  return (
    <SurfaceNotice tone="info" title="Create a restaurant first">
      Categories, products and menus belong to a restaurant. Add one from the overview, then come
      back.
    </SurfaceNotice>
  );
}

/** Standard loading/error block, so screens do not each invent their own wording. */
export function ResourceState({
  loading,
  error,
  children,
}: {
  loading: boolean;
  error: string | null;
  children?: ReactNode;
}) {
  if (error) {
    return (
      <SurfaceNotice tone="danger" title="Could not load">
        {error}
      </SurfaceNotice>
    );
  }
  if (loading) return <p className="text-body-sm text-content-muted">Loading…</p>;
  return <>{children}</>;
}

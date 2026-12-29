'use client';

import type { BranchListResponse, RestaurantListResponse } from '@restaurant-os/contracts';
import {
  buttonStyles,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  SurfaceNotice,
} from '@restaurant-os/ui';
import Link from 'next/link';

import { PageHeader } from '@/components/app-shell';
import { useAuth } from '@/lib/auth-provider';
import { api } from '@/lib/api';
import { useResource } from '@/lib/use-resource';

export default function OverviewPage() {
  const {
    activeOrganizationId,
    organizations,
    can,
    user,
    permissions,
    branches: branchScope,
  } = useAuth();
  const organization = organizations.find((o) => o.organizationId === activeOrganizationId);

  const restaurants = useResource(
    () => api.get<RestaurantListResponse>(`/organizations/${activeOrganizationId}/restaurants`),
    [activeOrganizationId],
  );
  const branches = useResource(
    () => api.get<BranchListResponse>('/branches'),
    [activeOrganizationId],
  );

  return (
    <div>
      <PageHeader
        title={`Good to see you, ${user?.fullName?.split(' ')[0] ?? 'there'}`}
        description={`${organization?.organizationName ?? 'Your organization'} · ${organization?.roles.join(', ') ?? ''}`}
        actions={
          can('restaurant.create') ? (
            <Link href="/app/restaurants/new" className={buttonStyles({ size: 'sm' })}>
              New restaurant
            </Link>
          ) : null
        }
      />

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        <Card>
          <CardHeader>
            <CardTitle>Restaurants</CardTitle>
            <CardDescription>Brands operated by this organization.</CardDescription>
          </CardHeader>
          <CardContent className="pt-4">
            {restaurants.loading ? (
              <p className="text-body-sm text-content-muted">Loading…</p>
            ) : restaurants.error ? (
              <SurfaceNotice tone="danger" title="Could not load restaurants">
                {restaurants.error}
              </SurfaceNotice>
            ) : restaurants.data && restaurants.data.data.length > 0 ? (
              <ul className="flex flex-col gap-2">
                {restaurants.data.data.map((restaurant) => (
                  <li
                    key={restaurant.id}
                    className="flex items-center justify-between rounded-md border border-border-subtle px-3 py-2"
                  >
                    <span className="text-body-sm font-medium">{restaurant.name}</span>
                    <span className="text-caption text-content-muted">
                      {restaurant.branchCount} branch{restaurant.branchCount === 1 ? '' : 'es'}
                    </span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-body-sm text-content-muted">
                No restaurants yet.{' '}
                {can('restaurant.create') ? (
                  <Link href="/app/restaurants/new" className="text-ember-700 hover:underline">
                    Create the first one
                  </Link>
                ) : null}
              </p>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Branches</CardTitle>
            <CardDescription>Locations you can see with your current role.</CardDescription>
          </CardHeader>
          <CardContent className="pt-4">
            {branches.loading ? (
              <p className="text-body-sm text-content-muted">Loading…</p>
            ) : branches.error ? (
              <SurfaceNotice tone="danger" title="Could not load branches">
                {branches.error}
              </SurfaceNotice>
            ) : branches.data && branches.data.data.length > 0 ? (
              <ul className="flex flex-col gap-2">
                {branches.data.data.map((branch) => (
                  <li
                    key={branch.id}
                    className="flex items-center justify-between rounded-md border border-border-subtle px-3 py-2"
                  >
                    <span className="text-body-sm font-medium">{branch.name}</span>
                    <span className="text-caption text-content-muted">
                      {branch.code} · {branch.city ?? branch.timezone}
                    </span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-body-sm text-content-muted">
                No branches yet.{' '}
                {can('branch.create') ? (
                  <Link href="/app/branches/new" className="text-ember-700 hover:underline">
                    Add a branch
                  </Link>
                ) : null}
              </p>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Your access</CardTitle>
            <CardDescription>Resolved on the server for every request.</CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-2 pt-4">
            <p className="text-body-sm">
              <span className="text-content-muted">Roles: </span>
              {organization?.roles.join(', ') || 'none'}
            </p>
            <p className="text-body-sm">
              <span className="text-content-muted">Permissions: </span>
              {permissions.length} granted
            </p>
            <p className="text-body-sm">
              <span className="text-content-muted">Branch scope: </span>
              {branchScope === null ? 'all branches' : `${branchScope.length} branch(es)`}
            </p>
            <Link
              href="/app/account"
              className={buttonStyles({ variant: 'secondary', size: 'sm' })}
            >
              Manage my account
            </Link>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

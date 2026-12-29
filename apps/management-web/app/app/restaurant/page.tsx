'use client';

import type { MenuListResponse, RestaurantProfile } from '@restaurant-os/contracts';
import {
  Badge,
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
import {
  NoRestaurantNotice,
  ResourceState,
  useRestaurantContext,
} from '@/components/restaurant-context';
import { StatTile } from '@/components/ui-bits';
import { useAuth } from '@/lib/auth-provider';
import { api } from '@/lib/api';
import { useResource } from '@/lib/use-resource';

/** Restaurant overview (screen 1): the home of everything M2 configures. */
export default function RestaurantOverviewPage() {
  const { restaurantId, branches, loading, error } = useRestaurantContext();
  const { can } = useAuth();

  const profile = useResource(
    () => api.get<RestaurantProfile>(`/restaurants/${restaurantId}/profile`),
    [restaurantId],
  );
  const menus = useResource(
    () => api.get<MenuListResponse>(`/restaurants/${restaurantId}/menus`),
    [restaurantId],
  );

  if (!restaurantId && !loading) return <NoRestaurantNotice />;

  const published = (menus.data?.data ?? []).filter((menu) => menu.status === 'published');

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title={profile.data?.name ?? 'Restaurant'}
        description={profile.data?.cuisine ?? 'Restaurant setup, menu and floor'}
        actions={
          can('restaurant.update') ? (
            <Link
              href="/app/restaurant/profile"
              className={buttonStyles({ variant: 'secondary', size: 'sm' })}
            >
              Edit profile
            </Link>
          ) : null
        }
      />

      <ResourceState loading={loading || profile.loading} error={error ?? profile.error}>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <StatTile label="Branches" value={branches.length} hint="Each with its own settings" />
          <StatTile
            label="Categories"
            value={
              <Link href="/app/restaurant/categories" className="underline underline-offset-2">
                Manage
              </Link>
            }
            hint="Group products for the menu"
          />
          <StatTile
            label="Menus"
            value={menus.data?.data.length ?? 0}
            hint={`${published.length} published`}
          />
          <StatTile
            label="Status"
            value={
              <Badge tone={profile.data?.status === 'active' ? 'success' : 'warning'}>
                {profile.data?.status ?? '—'}
              </Badge>
            }
            hint="Guests can scan and order when published"
          />
        </div>
      </ResourceState>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {[
          { href: '/app/restaurant/categories', title: 'Categories', hint: 'Sections of the menu' },
          { href: '/app/restaurant/products', title: 'Products', hint: 'Dishes, variants, prices' },
          { href: '/app/restaurant/modifiers', title: 'Modifiers', hint: 'Extras and choices' },
          { href: '/app/restaurant/pricing', title: 'Pricing & tax', hint: 'Rates and defaults' },
        ].map((entry) => (
          <Link
            key={entry.href}
            href={entry.href}
            className="rounded-lg border border-border-subtle bg-surface-raised p-4 transition-colors hover:border-border-strong"
          >
            <p className="text-body-sm font-medium">{entry.title}</p>
            <p className="mt-1 text-caption text-content-muted">{entry.hint}</p>
          </Link>
        ))}
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Guest-facing profile</CardTitle>
            <CardDescription>What the digital menu shows at the top of the page.</CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-2 text-body-sm">
            <p className="text-content-secondary">
              {profile.data?.description ?? 'No description yet.'}
            </p>
            <dl className="mt-2 grid grid-cols-[110px_1fr] gap-y-1 text-caption">
              <dt className="text-content-muted">Cuisine</dt>
              <dd>{profile.data?.cuisine ?? '—'}</dd>
              <dt className="text-content-muted">Phone</dt>
              <dd>{profile.data?.phone ?? '—'}</dd>
              <dt className="text-content-muted">Email</dt>
              <dd>{profile.data?.email ?? '—'}</dd>
              <dt className="text-content-muted">Website</dt>
              <dd className="truncate">{profile.data?.websiteUrl ?? '—'}</dd>
            </dl>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Branches</CardTitle>
            <CardDescription>Settings, hours, floor plan and QR codes per site.</CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-3">
            {branches.length === 0 ? (
              <SurfaceNotice tone="info" title="No branches yet">
                Add a branch to configure hours, tables and QR codes.
              </SurfaceNotice>
            ) : (
              branches.map((branch) => (
                <div
                  key={branch.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-border-subtle p-3"
                >
                  <div>
                    <p className="text-body-sm font-medium">{branch.name}</p>
                    <p className="text-caption text-content-muted">
                      {branch.code} · {branch.city ?? 'no city'}
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2 text-caption">
                    <Link
                      href={`/app/branches/${branch.id}/settings`}
                      className="underline underline-offset-2"
                    >
                      Settings
                    </Link>
                    <Link
                      href={`/app/branches/${branch.id}/hours`}
                      className="underline underline-offset-2"
                    >
                      Hours
                    </Link>
                    <Link
                      href={`/app/branches/${branch.id}/floor`}
                      className="underline underline-offset-2"
                    >
                      Floor
                    </Link>
                    <Link
                      href={`/app/branches/${branch.id}/qr-codes`}
                      className="underline underline-offset-2"
                    >
                      QR codes
                    </Link>
                  </div>
                </div>
              ))
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

'use client';

import type { MenuListResponse, MenuSummary } from '@restaurant-os/contracts';
import {
  Badge,
  buttonStyles,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Field,
  Input,
  SurfaceNotice,
} from '@restaurant-os/ui';
import Link from 'next/link';
import { useState } from 'react';

import { PageHeader } from '@/components/app-shell';
import {
  NoRestaurantNotice,
  ResourceState,
  useRestaurantContext,
} from '@/components/restaurant-context';
import { Result } from '@/components/ui-bits';
import { useAuth } from '@/lib/auth-provider';
import { api, ApiError } from '@/lib/api';
import { useResource } from '@/lib/use-resource';

/** Menu dashboard (screen 6). */
export default function MenusPage() {
  const { restaurantId, loading } = useRestaurantContext();
  const { can } = useAuth();
  const menus = useResource(
    () => api.get<MenuListResponse>(`/restaurants/${restaurantId}/menus`),
    [restaurantId],
  );

  const [name, setName] = useState('');
  const [state, setState] = useState<{ error?: string; notice?: string; busy: boolean }>({
    busy: false,
  });

  async function create(event: React.FormEvent) {
    event.preventDefault();
    setState({ busy: true });
    try {
      await api.post(`/restaurants/${restaurantId}/menus`, { name: name.trim() });
      setName('');
      await menus.reload();
      setState({ busy: false, notice: 'Draft menu created. Add sections and items next.' });
    } catch (caught) {
      setState({
        busy: false,
        error: caught instanceof ApiError ? caught.message : 'Could not create.',
      });
    }
  }

  async function publish(menu: MenuSummary) {
    setState({ busy: true });
    try {
      await api.post(`/menus/${menu.id}/publish`, {});
      await menus.reload();
      setState({ busy: false, notice: `${menu.name} published.` });
    } catch (caught) {
      // The API lists exactly what is missing, which is more useful than "publish failed".
      const message = caught instanceof ApiError ? caught.message : 'Could not publish.';
      setState({ busy: false, error: message });
    }
  }

  if (!restaurantId && !loading) return <NoRestaurantNotice />;

  return (
    <div>
      <PageHeader
        title="Menus"
        description="A menu is a draft until you publish it. Publishing freezes a version for guests."
      />

      <Result error={state.error} notice={state.notice} />

      {can('menu.create') ? (
        <Card className="mt-4">
          <CardHeader>
            <CardTitle>New menu</CardTitle>
            <CardDescription>Start with a draft, then add sections and products.</CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={create} className="flex flex-wrap items-end gap-3">
              <div className="min-w-56 flex-1">
                <Field label="Menu name" required>
                  {(props) => (
                    <Input
                      {...props}
                      value={name}
                      onChange={(event) => setName(event.target.value)}
                      placeholder="All day"
                      required
                    />
                  )}
                </Field>
              </div>
              <Button type="submit" loading={state.busy}>
                Create draft
              </Button>
            </form>
          </CardContent>
        </Card>
      ) : null}

      <div className="mt-4 flex flex-col gap-3">
        <ResourceState loading={menus.loading || loading} error={menus.error}>
          {(menus.data?.data ?? []).length === 0 ? (
            <SurfaceNotice tone="info" title="No menus yet">
              Create one above. Guests only see a menu after it is published.
            </SurfaceNotice>
          ) : (
            (menus.data?.data ?? []).map((menu) => (
              <div
                key={menu.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border-subtle bg-surface-raised p-4"
              >
                <div>
                  <div className="flex items-center gap-2">
                    <Link
                      href={`/app/restaurant/menus/${menu.id}`}
                      className="text-body font-medium underline-offset-2 hover:underline"
                    >
                      {menu.name}
                    </Link>
                    <Badge
                      tone={
                        menu.status === 'published'
                          ? 'success'
                          : menu.status === 'draft'
                            ? 'neutral'
                            : 'warning'
                      }
                    >
                      {menu.status}
                    </Badge>
                    {menu.publishedVersion ? (
                      <Badge tone="info">v{menu.publishedVersion}</Badge>
                    ) : null}
                  </div>
                  <p className="mt-1 text-caption text-content-muted">
                    {menu.itemCount} items
                    {menu.publishedAt
                      ? ` · published ${new Date(menu.publishedAt).toLocaleString()}`
                      : ' · never published'}
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <Link
                    href={`/app/restaurant/menus/${menu.id}`}
                    className={buttonStyles({ variant: 'secondary', size: 'sm' })}
                  >
                    Edit
                  </Link>
                  {menu.publishedVersion ? (
                    <Link
                      href={`/app/restaurant/menus/${menu.id}/preview`}
                      className={buttonStyles({ variant: 'secondary', size: 'sm' })}
                    >
                      Preview
                    </Link>
                  ) : null}
                  {can('menu.publish') && menu.status !== 'archived' ? (
                    <Button size="sm" onClick={() => void publish(menu)} loading={state.busy}>
                      Publish
                    </Button>
                  ) : null}
                </div>
              </div>
            ))
          )}
        </ResourceState>
      </div>
    </div>
  );
}

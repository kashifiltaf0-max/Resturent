'use client';

import type {
  MenuDetail,
  MenuVersionDetail,
  MenuVersionListResponse,
} from '@restaurant-os/contracts';
import {
  Badge,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  SurfaceNotice,
} from '@restaurant-os/ui';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useState } from 'react';

import { PageHeader } from '@/components/app-shell';
import { ResourceState } from '@/components/restaurant-context';
import { money } from '@/components/ui-bits';
import { api } from '@/lib/api';
import { useResource } from '@/lib/use-resource';

interface SnapshotItem {
  productId: string;
  name: string;
  description: string | null;
  price: string;
  variants: { id: string; name: string; price: string }[];
  modifierGroups: {
    id: string;
    name: string;
    modifiers: { id: string; name: string; priceDelta: string }[];
  }[];
}
interface Snapshot {
  categories: { id: string; name: string; description: string | null; items: SnapshotItem[] }[];
}

/**
 * Menu preview (screen 12).
 *
 * Previews the **frozen snapshot** of a published version, not the live draft: a preview that shows
 * unpublished edits is a preview that lies, and this is also the cheapest way to see exactly what a
 * guest was served on a past date.
 */
export default function MenuPreviewPage() {
  const params = useParams<{ menuId: string }>();
  const [versionId, setVersionId] = useState<string | null>(null);

  const menu = useResource(() => api.get<MenuDetail>(`/menus/${params.menuId}`), [params.menuId]);
  const versions = useResource(
    () => api.get<MenuVersionListResponse>(`/menus/${params.menuId}/versions`),
    [params.menuId],
  );

  const selected = versionId ?? versions.data?.data[0]?.id ?? null;
  const version = useResource(
    () => api.get<MenuVersionDetail>(`/menus/${params.menuId}/versions/${selected}`),
    [params.menuId, selected],
  );

  const snapshot = version.data?.snapshot as Snapshot | undefined;

  return (
    <div className="max-w-3xl">
      <PageHeader
        title={`${menu.data?.name ?? 'Menu'} preview`}
        description="Exactly what a guest sees, from the published snapshot."
        actions={
          <Link
            href={`/app/restaurant/menus/${params.menuId}`}
            className="text-body-sm underline underline-offset-2"
          >
            Back to builder
          </Link>
        }
      />

      <ResourceState loading={versions.loading} error={versions.error ?? version.error}>
        {(versions.data?.data ?? []).length === 0 ? (
          <SurfaceNotice tone="info" title="Nothing published yet">
            Publish the menu to create a version you can preview.
          </SurfaceNotice>
        ) : (
          <div className="flex flex-col gap-4">
            <div className="flex flex-wrap items-center gap-2">
              <label className="text-caption text-content-muted" htmlFor="version">
                Version
              </label>
              <select
                id="version"
                className="h-9 rounded-md border border-border-default bg-surface-raised px-2 text-body-sm"
                value={selected ?? ''}
                onChange={(event) => setVersionId(event.target.value)}
              >
                {(versions.data?.data ?? []).map((entry) => (
                  <option key={entry.id} value={entry.id}>
                    v{entry.version} · {new Date(entry.publishedAt).toLocaleString()} ·{' '}
                    {entry.itemCount} items
                  </option>
                ))}
              </select>
              {version.data?.note ? <Badge tone="neutral">{version.data.note}</Badge> : null}
            </div>

            <Card>
              <CardHeader>
                <CardTitle>{menu.data?.name}</CardTitle>
                <CardDescription>
                  {snapshot ? `${snapshot.categories.length} sections` : 'Loading snapshot…'}
                </CardDescription>
              </CardHeader>
              <CardContent className="flex flex-col gap-6">
                {(snapshot?.categories ?? []).map((category) => (
                  <section key={category.id}>
                    <h2 className="text-heading-sm font-semibold">{category.name}</h2>
                    {category.description ? (
                      <p className="text-body-sm text-content-muted">{category.description}</p>
                    ) : null}
                    <ul className="mt-2 flex flex-col gap-3">
                      {category.items.map((item) => (
                        <li
                          key={item.productId}
                          className="rounded-md border border-border-subtle p-3"
                        >
                          <div className="flex items-baseline justify-between gap-3">
                            <p className="text-body-sm font-medium">{item.name}</p>
                            <p className="tabular-nums text-body-sm">{money(item.price)}</p>
                          </div>
                          {item.description ? (
                            <p className="mt-1 text-caption text-content-secondary">
                              {item.description}
                            </p>
                          ) : null}
                          {item.variants.length > 0 ? (
                            <p className="mt-1 text-caption text-content-muted">
                              {item.variants
                                .map((variant) => `${variant.name} ${money(variant.price)}`)
                                .join(' · ')}
                            </p>
                          ) : null}
                          {item.modifierGroups.length > 0 ? (
                            <p className="mt-1 text-caption text-content-muted">
                              {item.modifierGroups
                                .map(
                                  (group) =>
                                    `${group.name}: ${group.modifiers.map((m) => m.name).join(', ')}`,
                                )
                                .join(' | ')}
                            </p>
                          ) : null}
                        </li>
                      ))}
                    </ul>
                  </section>
                ))}
              </CardContent>
            </Card>
          </div>
        )}
      </ResourceState>
    </div>
  );
}

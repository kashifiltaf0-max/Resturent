'use client';

import type {
  Category,
  CategoryListResponse,
  MenuDetail,
  ProductListResponse,
} from '@restaurant-os/contracts';
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Input,
  Select,
  SurfaceNotice,
} from '@restaurant-os/ui';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useState } from 'react';

import { PageHeader } from '@/components/app-shell';
import {
  NoRestaurantNotice,
  ResourceState,
  useRestaurantContext,
} from '@/components/restaurant-context';
import { money, Result } from '@/components/ui-bits';
import { useAuth } from '@/lib/auth-provider';
import { api, ApiError } from '@/lib/api';
import { useResource } from '@/lib/use-resource';

/**
 * Menu builder (part of screens 6 and 7).
 *
 * Sections come from the restaurant's categories; an item is a product placed in this menu, with its
 * own price and visibility. Publishing is a separate, explicit act.
 */
export default function MenuBuilderPage() {
  const params = useParams<{ menuId: string }>();
  const { restaurantId, loading } = useRestaurantContext();
  const { can } = useAuth();

  const menu = useResource(() => api.get<MenuDetail>(`/menus/${params.menuId}`), [params.menuId]);
  const categories = useResource(
    () => api.get<CategoryListResponse>(`/restaurants/${restaurantId}/categories`),
    [restaurantId],
  );
  const products = useResource(
    () => api.get<ProductListResponse>(`/restaurants/${restaurantId}/products`),
    [restaurantId],
  );

  const [state, setState] = useState<{ error?: string; notice?: string; busy: boolean }>({
    busy: false,
  });

  const editable = can('menu.update');

  async function run(action: () => Promise<unknown>, notice: string) {
    setState({ busy: true });
    try {
      await action();
      await menu.reload();
      setState({ busy: false, notice });
    } catch (caught) {
      setState({
        busy: false,
        error: caught instanceof ApiError ? caught.message : 'That did not work.',
      });
    }
  }

  if (!restaurantId && !loading) return <NoRestaurantNotice />;

  const detail = menu.data;
  const sections = detail?.categories ?? [];
  const sectionIds = new Set(sections.map((section) => section.categoryId));
  const unavailableCategories = (categories.data?.data ?? []).filter(
    (category: Category) => !sectionIds.has(category.id),
  );
  const itemsBySection = new Set(
    sections.flatMap((section) => section.items.map((item) => item.productId)),
  );
  const addableProducts = (products.data?.data ?? []).filter(
    (product) => !itemsBySection.has(product.id),
  );

  return (
    <div>
      <PageHeader
        title={detail?.name ?? 'Menu'}
        description={
          detail
            ? `${detail.restaurantName} · ${detail.publishedVersion ? `published v${detail.publishedVersion}` : 'draft, never published'}`
            : undefined
        }
        actions={
          <div className="flex gap-2">
            <Link
              href="/app/restaurant/menus"
              className="text-body-sm underline underline-offset-2"
            >
              All menus
            </Link>
            {detail?.publishedVersion ? (
              <Link
                href={`/app/restaurant/menus/${params.menuId}/preview`}
                className="text-body-sm underline underline-offset-2"
              >
                Preview
              </Link>
            ) : null}
          </div>
        }
      />

      <Result error={state.error} notice={state.notice} />

      <ResourceState loading={menu.loading} error={menu.error}>
        {detail ? (
          <div className="mt-4 flex flex-col gap-4">
            {can('menu.publish') ? (
              <Card>
                <CardHeader>
                  <CardTitle>Publish</CardTitle>
                  <CardDescription>
                    Guests see the last published version, not this draft. Publishing validates that
                    every visible item has a price.
                  </CardDescription>
                </CardHeader>
                <CardContent>
                  <Button
                    loading={state.busy}
                    onClick={() =>
                      void run(() => api.post(`/menus/${params.menuId}/publish`, {}), 'Published.')
                    }
                  >
                    Publish this menu
                  </Button>
                </CardContent>
              </Card>
            ) : null}

            <Card>
              <CardHeader>
                <CardTitle>Sections</CardTitle>
                <CardDescription>
                  Only categories added here appear on the menu, in this order.
                </CardDescription>
              </CardHeader>
              <CardContent className="flex flex-col gap-3">
                {sections.length === 0 ? (
                  <SurfaceNotice tone="info" title="No sections yet">
                    Add a category to start the menu.
                  </SurfaceNotice>
                ) : (
                  sections.map((section) => (
                    <div
                      key={section.categoryId}
                      className="rounded-md border border-border-subtle p-3"
                    >
                      <div className="flex items-center justify-between">
                        <p className="text-body-sm font-semibold">{section.name}</p>
                        {editable ? (
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() =>
                              void run(
                                () =>
                                  api.put(`/menus/${params.menuId}/categories`, {
                                    categoryIds: sections
                                      .filter((entry) => entry.categoryId !== section.categoryId)
                                      .map((entry) => entry.categoryId),
                                  }),
                                'Section removed.',
                              )
                            }
                          >
                            Remove section
                          </Button>
                        ) : null}
                      </div>

                      {section.items.length === 0 ? (
                        <p className="mt-1 text-caption text-content-muted">
                          No items in this section.
                        </p>
                      ) : (
                        <ul className="mt-2 flex flex-col divide-y divide-border-subtle">
                          {section.items.map((item) => (
                            <li key={item.id} className="flex flex-wrap items-center gap-2 py-2">
                              <span className="min-w-40 flex-1 text-body-sm">{item.name}</span>
                              <Input
                                aria-label={`Price for ${item.name}`}
                                inputMode="decimal"
                                defaultValue={item.priceOverride ?? ''}
                                placeholder={money(item.basePrice)}
                                disabled={!editable}
                                className="h-8 w-24"
                                onBlur={(event) => {
                                  const value = event.target.value.trim();
                                  const next = value === '' ? null : value;
                                  if (next === item.priceOverride) return;
                                  void run(
                                    () =>
                                      api.patch(`/menus/${params.menuId}/items/${item.id}`, {
                                        priceOverride: next,
                                      }),
                                    'Item price updated.',
                                  );
                                }}
                              />
                              <label className="flex items-center gap-1 text-caption">
                                <input
                                  type="checkbox"
                                  checked={item.isVisible}
                                  disabled={!editable}
                                  onChange={(event) =>
                                    void run(
                                      () =>
                                        api.patch(`/menus/${params.menuId}/items/${item.id}`, {
                                          isVisible: event.target.checked,
                                        }),
                                      'Visibility updated.',
                                    )
                                  }
                                />
                                visible
                              </label>
                              {item.isVisible ? null : <Badge tone="warning">hidden</Badge>}
                              {editable ? (
                                <Button
                                  size="sm"
                                  variant="ghost"
                                  onClick={() =>
                                    void run(
                                      () => api.delete(`/menus/${params.menuId}/items/${item.id}`),
                                      'Item removed from this menu.',
                                    )
                                  }
                                >
                                  Remove
                                </Button>
                              ) : null}
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                  ))
                )}

                {editable && unavailableCategories.length > 0 ? (
                  <div className="flex flex-wrap items-end gap-2">
                    <Select
                      aria-label="Add a section"
                      className="h-9 w-56"
                      defaultValue=""
                      onChange={(event) => {
                        const value = event.target.value;
                        if (!value) return;
                        void run(
                          () =>
                            api.put(`/menus/${params.menuId}/categories`, {
                              categoryIds: [...sections.map((entry) => entry.categoryId), value],
                            }),
                          'Section added.',
                        );
                      }}
                    >
                      <option value="">Add a section…</option>
                      {unavailableCategories.map((category) => (
                        <option key={category.id} value={category.id}>
                          {category.name}
                        </option>
                      ))}
                    </Select>
                  </div>
                ) : null}
              </CardContent>
            </Card>

            {editable ? (
              <Card>
                <CardHeader>
                  <CardTitle>Add products</CardTitle>
                  <CardDescription>
                    Placing a product here puts it on this menu; the price comes from the catalogue
                    unless you override it above.
                  </CardDescription>
                </CardHeader>
                <CardContent className="flex flex-col gap-2">
                  {addableProducts.length === 0 ? (
                    <p className="text-body-sm text-content-muted">
                      Every product is already on this menu.
                    </p>
                  ) : (
                    addableProducts.map((product) => (
                      <div
                        key={product.id}
                        className="flex items-center justify-between rounded-md border border-border-subtle px-3 py-2 text-body-sm"
                      >
                        <span>
                          {product.name}
                          <span className="ml-2 text-caption text-content-muted">
                            {money(product.basePrice)} · {product.categoryName}
                          </span>
                        </span>
                        <Button
                          size="sm"
                          variant="secondary"
                          loading={state.busy}
                          onClick={() =>
                            void run(
                              () =>
                                api.post(`/menus/${params.menuId}/items`, {
                                  productIds: [product.id],
                                }),
                              `${product.name} added.`,
                            )
                          }
                        >
                          Add
                        </Button>
                      </div>
                    ))
                  )}
                </CardContent>
              </Card>
            ) : null}
          </div>
        ) : null}
      </ResourceState>
    </div>
  );
}

'use client';

import type {
  CategoryListResponse,
  ProductListResponse,
  ProductSummary,
} from '@restaurant-os/contracts';
import {
  Badge,
  buttonStyles,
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

/** Product listing (screen 8). */
export default function ProductsPage() {
  const { restaurantId, loading } = useRestaurantContext();
  const { can } = useAuth();
  const [query, setQuery] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [state, setState] = useState<{ error?: string; notice?: string; busy: boolean }>({
    busy: false,
  });

  const products = useResource(
    () => api.get<ProductListResponse>(`/restaurants/${restaurantId}/products`),
    [restaurantId],
  );
  const categories = useResource(
    () => api.get<CategoryListResponse>(`/restaurants/${restaurantId}/categories`),
    [restaurantId],
  );

  const visible = (products.data?.data ?? []).filter((product: ProductSummary) => {
    const matchesQuery =
      query.trim().length === 0 ||
      product.name.toLowerCase().includes(query.trim().toLowerCase()) ||
      (product.sku ?? '').toLowerCase().includes(query.trim().toLowerCase());
    const matchesCategory = !categoryId || product.categoryId === categoryId;
    return matchesQuery && matchesCategory;
  });

  async function archive(product: ProductSummary) {
    setState({ busy: true });
    try {
      await api.delete(`/products/${product.id}`);
      await products.reload();
      setState({ busy: false, notice: `${product.name} archived.` });
    } catch (caught) {
      setState({
        busy: false,
        error: caught instanceof ApiError ? caught.message : 'Could not archive.',
      });
    }
  }

  if (!restaurantId && !loading) return <NoRestaurantNotice />;

  return (
    <div>
      <PageHeader
        title="Products"
        description="Dishes and drinks. Archiving hides a product but keeps its history."
        actions={
          can('product.create') ? (
            <Link href="/app/restaurant/products/new" className={buttonStyles({ size: 'sm' })}>
              New product
            </Link>
          ) : null
        }
      />

      <Result error={state.error} notice={state.notice} />

      <Card className="mt-4">
        <CardHeader>
          <CardTitle>{visible.length} products</CardTitle>
          <CardDescription>
            Prices are the restaurant default; a menu can override them.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          <div className="flex flex-wrap gap-3">
            <Input
              aria-label="Search products"
              placeholder="Search by name or SKU"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              className="h-9 w-64"
            />
            <Select
              aria-label="Filter by category"
              value={categoryId}
              onChange={(event) => setCategoryId(event.target.value)}
              className="h-9 w-52"
            >
              <option value="">All categories</option>
              {(categories.data?.data ?? []).map((category) => (
                <option key={category.id} value={category.id}>
                  {category.name}
                </option>
              ))}
            </Select>
          </div>

          <ResourceState loading={products.loading} error={products.error}>
            {visible.length === 0 ? (
              <SurfaceNotice tone="info" title="Nothing here yet">
                Add a category, then create your first product.
              </SurfaceNotice>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-body-sm">
                  <thead className="text-caption uppercase tracking-wide text-content-muted">
                    <tr>
                      <th className="py-2 pr-4 font-medium">Product</th>
                      <th className="py-2 pr-4 font-medium">Category</th>
                      <th className="py-2 pr-4 font-medium">Price</th>
                      <th className="py-2 pr-4 font-medium">Variants</th>
                      <th className="py-2 pr-4 font-medium">State</th>
                      <th className="py-2" />
                    </tr>
                  </thead>
                  <tbody>
                    {visible.map((product) => (
                      <tr key={product.id} className="border-t border-border-subtle">
                        <td className="py-2 pr-4">
                          <Link
                            href={`/app/restaurant/products/${product.id}`}
                            className="font-medium underline-offset-2 hover:underline"
                          >
                            {product.name}
                          </Link>
                          {product.sku ? (
                            <span className="ml-2 text-caption text-content-muted">
                              {product.sku}
                            </span>
                          ) : null}
                        </td>
                        <td className="py-2 pr-4 text-content-secondary">{product.categoryName}</td>
                        <td className="py-2 pr-4 tabular-nums">{money(product.basePrice)}</td>
                        <td className="py-2 pr-4 text-content-secondary">{product.variantCount}</td>
                        <td className="py-2 pr-4">
                          {product.isActive ? (
                            <Badge tone="success">active</Badge>
                          ) : (
                            <Badge tone="warning">hidden</Badge>
                          )}
                        </td>
                        <td className="py-2 text-right">
                          {can('product.delete') ? (
                            <Button size="sm" variant="ghost" onClick={() => void archive(product)}>
                              Archive
                            </Button>
                          ) : null}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </ResourceState>
        </CardContent>
      </Card>
    </div>
  );
}

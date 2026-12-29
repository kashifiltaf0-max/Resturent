'use client';

import type { Product, ProductPriceHistoryResponse } from '@restaurant-os/contracts';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  SurfaceNotice,
} from '@restaurant-os/ui';
import Link from 'next/link';
import { useParams } from 'next/navigation';

import { PageHeader } from '@/components/app-shell';
import { ProductEditor } from '@/components/product-editor';
import {
  NoRestaurantNotice,
  ResourceState,
  useRestaurantContext,
} from '@/components/restaurant-context';
import { money } from '@/components/ui-bits';
import { useAuth } from '@/lib/auth-provider';
import { api } from '@/lib/api';
import { useResource } from '@/lib/use-resource';

/** Edit product (screen 9). */
export default function EditProductPage() {
  const params = useParams<{ productId: string }>();
  const { restaurantId, loading } = useRestaurantContext();
  const { can } = useAuth();
  const product = useResource(
    () => api.get<Product>(`/products/${params.productId}`),
    [params.productId],
  );
  // Reloads with the product, so a save shows the row it just created.
  const history = useResource(
    () => api.get<ProductPriceHistoryResponse>(`/products/${params.productId}/price-history`),
    [params.productId, product.data?.updatedAt],
  );

  if (!restaurantId && !loading) return <NoRestaurantNotice />;

  return (
    <div className="max-w-3xl">
      <PageHeader
        title={product.data?.name ?? 'Product'}
        description={
          product.data ? `${product.data.categoryName} · base ${product.data.basePrice}` : undefined
        }
        actions={
          <Link
            href="/app/restaurant/products"
            className="text-body-sm underline underline-offset-2"
          >
            Back to products
          </Link>
        }
      />

      <ResourceState loading={product.loading} error={product.error}>
        {product.data ? (
          can('product.update') ? (
            <ProductEditor
              key={product.data.updatedAt}
              restaurantId={restaurantId!}
              product={product.data}
              onSaved={async () => {
                await product.reload();
                await history.reload();
              }}
            />
          ) : (
            <SurfaceNotice tone="info" title="Read only">
              Your role can view this product but not change it.
            </SurfaceNotice>
          )
        ) : null}
      </ResourceState>

      {/* Prices are history: the table is append-only, so this list cannot be edited away. */}
      {(history.data?.data ?? []).length > 0 ? (
        <Card className="mt-6">
          <CardHeader>
            <CardTitle>Price history</CardTitle>
            <CardDescription>
              Every recorded price change, newest first. Published menus keep the price they were
              published with.
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col divide-y divide-border-subtle">
            {(history.data?.data ?? []).map((entry) => (
              <div key={entry.id} className="flex flex-wrap items-baseline gap-2 py-2 text-body-sm">
                <span className="tabular-nums">
                  {entry.oldPrice ? `${money(entry.oldPrice)} → ` : 'set to '}
                  <strong>{money(entry.newPrice)}</strong>
                </span>
                <span className="text-caption text-content-muted">
                  {new Date(entry.changedAt).toLocaleString()}
                  {entry.reason ? ` · ${entry.reason}` : ''}
                </span>
              </div>
            ))}
          </CardContent>
        </Card>
      ) : null}
    </div>
  );
}

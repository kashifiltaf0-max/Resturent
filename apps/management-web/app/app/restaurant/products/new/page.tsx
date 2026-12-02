'use client';

import { useRouter } from 'next/navigation';

import { PageHeader } from '@/components/app-shell';
import { ProductEditor } from '@/components/product-editor';
import { NoRestaurantNotice, useRestaurantContext } from '@/components/restaurant-context';

/** Create product (screen 9). */
export default function NewProductPage() {
  const { restaurantId, loading } = useRestaurantContext();
  const router = useRouter();

  if (!restaurantId && !loading) return <NoRestaurantNotice />;

  return (
    <div className="max-w-3xl">
      <PageHeader
        title="New product"
        description="Dish or drink, its price, variants and extras."
      />
      {restaurantId ? (
        <ProductEditor
          restaurantId={restaurantId}
          onSaved={(product) => {
            router.push(`/app/restaurant/products/${product.id}`);
          }}
        />
      ) : (
        <p className="text-body-sm text-content-muted">Loading…</p>
      )}
    </div>
  );
}

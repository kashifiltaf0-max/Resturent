'use client';

import type {
  Asset,
  CategoryListResponse,
  ModifierGroupListResponse,
  Product,
  TaxRateListResponse,
} from '@restaurant-os/contracts';
import {
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Field,
  Input,
  Select,
} from '@restaurant-os/ui';
import { useRef, useState } from 'react';

import { Result } from '@/components/ui-bits';
import { api, ApiError } from '@/lib/api';
import { useResource } from '@/lib/use-resource';

interface VariantDraft {
  name: string;
  price: string;
  isDefault: boolean;
}

/**
 * Create/edit product (screen 9).
 *
 * Known constraint: prices are decimal strings all the way through. The form never converts them to
 * numbers, so what the operator types is exactly what the API stores.
 */
export function ProductEditor({
  restaurantId,
  product,
  onSaved,
}: {
  restaurantId: string;
  product?: Product;
  onSaved?: (product: Product) => Promise<void> | void;
}) {
  const categories = useResource(
    () => api.get<CategoryListResponse>(`/restaurants/${restaurantId}/categories`),
    [restaurantId],
  );
  const groups = useResource(
    () => api.get<ModifierGroupListResponse>(`/restaurants/${restaurantId}/modifier-groups`),
    [restaurantId],
  );
  const taxRates = useResource(
    () => api.get<TaxRateListResponse>(`/restaurants/${restaurantId}/tax-rates`),
    [restaurantId],
  );

  const [form, setForm] = useState({
    name: product?.name ?? '',
    categoryId: product?.categoryId ?? '',
    description: product?.description ?? '',
    sku: product?.sku ?? '',
    basePrice: product?.basePrice ?? '',
    taxRateId: product?.taxRateId ?? '',
    isActive: product?.isActive ?? true,
    isFeatured: product?.isFeatured ?? false,
  });
  const [variants, setVariants] = useState<VariantDraft[]>(
    product?.variants.map((variant) => ({
      name: variant.name,
      price: variant.price,
      isDefault: variant.isDefault,
    })) ?? [],
  );
  const [groupIds, setGroupIds] = useState<string[]>(
    product?.modifierGroups.map((group) => group.id) ?? [],
  );
  const [state, setState] = useState<{ error?: string; notice?: string; busy: boolean }>({
    busy: false,
  });
  const fileInput = useRef<HTMLInputElement>(null);

  const categoryOptions = categories.data?.data ?? [];
  const effectiveCategory = form.categoryId || categoryOptions[0]?.id || '';

  async function uploadImage(file: File) {
    if (!product) {
      setState({ busy: false, error: 'Save the product first, then add its photo.' });
      return;
    }
    setState({ busy: true });
    try {
      const asset = await api.upload<Asset>(file, 'product_image');
      // Attached through the normal product update, so one audit entry describes the change.
      await api.patch<Product>(`/products/${product.id}`, { imageAssetId: asset.id });
      await onSaved?.(await api.get<Product>(`/products/${product.id}`));
      setState({ busy: false, notice: 'Image uploaded.' });
    } catch (caught) {
      setState({
        busy: false,
        error: caught instanceof ApiError ? caught.message : 'Upload failed.',
      });
    }
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setState({ busy: true });
    try {
      const payload = {
        categoryId: effectiveCategory,
        name: form.name.trim(),
        description: form.description || null,
        sku: form.sku || null,
        basePrice: form.basePrice,
        taxRateId: form.taxRateId || null,
        isActive: form.isActive,
        isFeatured: form.isFeatured,
        variants: variants
          .filter((variant) => variant.name.trim().length > 0)
          .map((variant) => ({
            name: variant.name.trim(),
            price: variant.price,
            isDefault: variant.isDefault,
          })),
        modifierGroupIds: groupIds,
      };

      const saved = product
        ? await api.patch<Product>(`/products/${product.id}`, payload)
        : await api.post<Product>(`/restaurants/${restaurantId}/products`, payload);

      setState({ busy: false, notice: product ? 'Product saved.' : 'Product created.' });
      await onSaved?.(saved);
    } catch (caught) {
      setState({
        busy: false,
        error: caught instanceof ApiError ? caught.message : 'Could not save the product.',
      });
    }
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-4">
      <Result error={state.error} notice={state.notice} />

      <Card>
        <CardHeader>
          <CardTitle>Basics</CardTitle>
          <CardDescription>
            Name, section and price. Price changes are recorded in history.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Name" required>
              {(props) => (
                <Input
                  {...props}
                  value={form.name}
                  onChange={(event) => setForm({ ...form, name: event.target.value })}
                  required
                />
              )}
            </Field>
            <Field label="Category" required>
              {(props) => (
                <Select
                  {...props}
                  value={effectiveCategory}
                  onChange={(event) => setForm({ ...form, categoryId: event.target.value })}
                  required
                >
                  {categoryOptions.length === 0 ? (
                    <option value="">Create a category first</option>
                  ) : null}
                  {categoryOptions.map((category) => (
                    <option key={category.id} value={category.id}>
                      {category.name}
                    </option>
                  ))}
                </Select>
              )}
            </Field>
            <Field
              label="Base price"
              hint="Decimal, up to four places. Shown as the menu default."
              required
            >
              {(props) => (
                <Input
                  {...props}
                  inputMode="decimal"
                  placeholder="8.50"
                  value={form.basePrice}
                  onChange={(event) => setForm({ ...form, basePrice: event.target.value })}
                  required
                />
              )}
            </Field>
            <Field label="SKU" hint="Optional; unique per restaurant.">
              {(props) => (
                <Input
                  {...props}
                  value={form.sku}
                  onChange={(event) => setForm({ ...form, sku: event.target.value })}
                />
              )}
            </Field>
            <Field label="Tax rate" hint="Defaults to the restaurant's rate when left empty.">
              {(props) => (
                <Select
                  {...props}
                  value={form.taxRateId}
                  onChange={(event) => setForm({ ...form, taxRateId: event.target.value })}
                >
                  <option value="">Use default</option>
                  {(taxRates.data?.data ?? []).map((rate) => (
                    <option key={rate.id} value={rate.id}>
                      {rate.name} ({(Number(rate.rate) * 100).toFixed(1)}%)
                    </option>
                  ))}
                </Select>
              )}
            </Field>
          </div>

          <Field label="Description">
            {(props) => (
              <textarea
                {...props}
                rows={3}
                value={form.description}
                onChange={(event) => setForm({ ...form, description: event.target.value })}
                className="w-full rounded-md border border-border-default bg-surface-raised px-3 py-2 text-body-sm"
              />
            )}
          </Field>

          <div className="flex flex-wrap gap-4 text-body-sm">
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={form.isActive}
                onChange={(event) => setForm({ ...form, isActive: event.target.checked })}
              />
              Visible to guests
            </label>
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={form.isFeatured}
                onChange={(event) => setForm({ ...form, isFeatured: event.target.checked })}
              />
              Featured
            </label>
          </div>

          {product ? (
            <>
              <input
                ref={fileInput}
                type="file"
                accept="image/png,image/jpeg,image/webp"
                className="hidden"
                onChange={(event) => {
                  const file = event.target.files?.[0];
                  if (file) void uploadImage(file);
                }}
              />
              <Button
                type="button"
                variant="secondary"
                size="sm"
                className="self-start"
                onClick={() => fileInput.current?.click()}
              >
                Upload photo
              </Button>
            </>
          ) : null}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Variants</CardTitle>
          <CardDescription>Sizes or portions. Each has its own absolute price.</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-3">
          {variants.map((variant, index) => (
            <div key={index} className="flex flex-wrap items-end gap-2">
              <Input
                aria-label={`Variant ${index + 1} name`}
                placeholder="Large"
                value={variant.name}
                onChange={(event) => {
                  const next = [...variants];
                  next[index] = { ...variant, name: event.target.value };
                  setVariants(next);
                }}
                className="h-9 w-40"
              />
              <Input
                aria-label={`Variant ${index + 1} price`}
                inputMode="decimal"
                placeholder="10.50"
                value={variant.price}
                onChange={(event) => {
                  const next = [...variants];
                  next[index] = { ...variant, price: event.target.value };
                  setVariants(next);
                }}
                className="h-9 w-28"
              />
              <label className="flex items-center gap-2 text-caption">
                <input
                  type="radio"
                  name="default-variant"
                  checked={variant.isDefault}
                  onChange={() =>
                    setVariants(variants.map((entry, i) => ({ ...entry, isDefault: i === index })))
                  }
                />
                default
              </label>
              <Button
                type="button"
                size="sm"
                variant="ghost"
                onClick={() => setVariants(variants.filter((_, i) => i !== index))}
              >
                Remove
              </Button>
            </div>
          ))}
          <Button
            type="button"
            size="sm"
            variant="secondary"
            className="self-start"
            onClick={() =>
              setVariants([...variants, { name: '', price: '', isDefault: variants.length === 0 }])
            }
          >
            Add variant
          </Button>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Modifier groups</CardTitle>
          <CardDescription>
            Extra choices offered with this product, such as size or add-ons.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-2">
          {(groups.data?.data ?? []).length === 0 ? (
            <p className="text-body-sm text-content-muted">
              No modifier groups yet — create one on the Modifiers screen.
            </p>
          ) : (
            (groups.data?.data ?? []).map((group) => (
              <label key={group.id} className="flex items-center gap-2 text-body-sm">
                <input
                  type="checkbox"
                  checked={groupIds.includes(group.id)}
                  onChange={(event) =>
                    setGroupIds(
                      event.target.checked
                        ? [...groupIds, group.id]
                        : groupIds.filter((id) => id !== group.id),
                    )
                  }
                />
                {group.name}
                <span className="text-caption text-content-muted">
                  {group.isRequired ? 'required' : 'optional'} · up to {group.maxSelect}
                </span>
              </label>
            ))
          )}
        </CardContent>
      </Card>

      <Button type="submit" loading={state.busy} className="self-start">
        {product ? 'Save product' : 'Create product'}
      </Button>
    </form>
  );
}

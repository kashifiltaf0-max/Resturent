'use client';

import type {
  BranchSettings,
  ProductListResponse,
  TaxRate,
  TaxRateListResponse,
} from '@restaurant-os/contracts';
import {
  Badge,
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
import { useState } from 'react';

import { PageHeader } from '@/components/app-shell';
import {
  NoRestaurantNotice,
  ResourceState,
  useRestaurantContext,
} from '@/components/restaurant-context';
import { money, percent, Result } from '@/components/ui-bits';
import { useAuth } from '@/lib/auth-provider';
import { api, ApiError } from '@/lib/api';
import { useResource } from '@/lib/use-resource';

interface OverrideRow {
  productId: string;
  productName: string;
  price: string | null;
  basePrice: string;
  isAvailable: boolean;
  isVisible: boolean;
}

/** Pricing and tax configuration (screen 11). */
export default function PricingPage() {
  const { restaurantId, branchId, branches, loading } = useRestaurantContext();
  const { can } = useAuth();

  const taxRates = useResource(
    () => api.get<TaxRateListResponse>(`/restaurants/${restaurantId}/tax-rates`),
    [restaurantId],
  );
  const settings = useResource(
    () => api.get<BranchSettings>(`/branches/${branchId}/settings`),
    [branchId],
  );
  const overrides = useResource(
    () => api.get<{ data: OverrideRow[] }>(`/branches/${branchId}/product-overrides`),
    [branchId],
  );
  const products = useResource(
    () => api.get<ProductListResponse>(`/restaurants/${restaurantId}/products`),
    [restaurantId],
  );

  const [state, setState] = useState<{ error?: string; notice?: string; busy: boolean }>({
    busy: false,
  });
  const [rate, setRate] = useState({ name: '', percentage: '16' });
  const [service, setService] = useState<string | null>(null);

  const editable = can('product.update');
  const branch = branches.find((entry) => entry.id === branchId);

  async function addTaxRate(event: React.FormEvent) {
    event.preventDefault();
    setState({ busy: true });
    try {
      // The API stores rates as fractions; the form asks in percent because that is what a menu
      // designer knows. 16 -> 0.160000, exactly, with no floating point in between.
      const fraction = (Number(rate.percentage) / 100).toFixed(6);
      await api.post(`/restaurants/${restaurantId}/tax-rates`, {
        name: rate.name.trim(),
        rate: fraction,
        isDefault: (taxRates.data?.data ?? []).length === 0,
      });
      setRate({ name: '', percentage: '16' });
      await taxRates.reload();
      setState({ busy: false, notice: 'Tax rate added.' });
    } catch (caught) {
      setState({
        busy: false,
        error: caught instanceof ApiError ? caught.message : 'Could not add.',
      });
    }
  }

  async function saveServiceCharge(event: React.FormEvent) {
    event.preventDefault();
    if (service === null || !branchId) return;
    setState({ busy: true });
    try {
      await api.patch(`/branches/${branchId}/settings`, {
        serviceChargeRate: (Number(service) / 100).toFixed(6),
      });
      await settings.reload();
      setState({ busy: false, notice: 'Service charge saved.' });
    } catch (caught) {
      setState({
        busy: false,
        error: caught instanceof ApiError ? caught.message : 'Could not save.',
      });
    }
  }

  async function setOverride(product: OverrideRow, price: string | null, isAvailable: boolean) {
    setState({ busy: true });
    try {
      await api.put(`/branches/${branchId}/product-overrides/${product.productId}`, {
        price,
        isAvailable,
      });
      await overrides.reload();
      setState({
        busy: false,
        notice: `Updated ${product.productName} for ${branch?.name ?? 'this branch'}.`,
      });
    } catch (caught) {
      setState({
        busy: false,
        error: caught instanceof ApiError ? caught.message : 'Could not update.',
      });
    }
  }

  if (!restaurantId && !loading) return <NoRestaurantNotice />;

  const serviceValue =
    service ?? (Number(settings.data?.serviceChargeRate ?? '0') * 100).toFixed(2);

  return (
    <div className="max-w-4xl">
      <PageHeader
        title="Pricing & tax"
        description="Tax rates for the restaurant, service charge and per-branch price overrides."
      />

      <Result error={state.error} notice={state.notice} />

      <div className="mt-4 flex flex-col gap-4">
        <Card>
          <CardHeader>
            <CardTitle>Tax rates</CardTitle>
            <CardDescription>
              The default rate applies unless a product names its own. Inclusive rates are already
              in the price.
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-3">
            <ResourceState loading={taxRates.loading} error={taxRates.error}>
              {(taxRates.data?.data ?? []).length === 0 ? (
                <SurfaceNotice tone="warning" title="No tax rate yet">
                  Guest prices will show without tax until you add one.
                </SurfaceNotice>
              ) : (
                <ul className="flex flex-col gap-1">
                  {(taxRates.data?.data ?? []).map((taxRate: TaxRate) => (
                    <li
                      key={taxRate.id}
                      className="flex items-center justify-between rounded-md border border-border-subtle px-3 py-2 text-body-sm"
                    >
                      <span className="flex items-center gap-2">
                        {taxRate.name}
                        {taxRate.isDefault ? <Badge tone="info">default</Badge> : null}
                        {taxRate.isInclusive ? <Badge tone="neutral">inclusive</Badge> : null}
                      </span>
                      <span className="tabular-nums">{percent(taxRate.rate)}</span>
                    </li>
                  ))}
                </ul>
              )}
            </ResourceState>

            {editable ? (
              <form onSubmit={addTaxRate} className="flex flex-wrap items-end gap-2">
                <div className="w-48">
                  <Field label="Name">
                    {(props) => (
                      <Input
                        {...props}
                        value={rate.name}
                        onChange={(event) => setRate({ ...rate, name: event.target.value })}
                        placeholder="VAT"
                        required
                      />
                    )}
                  </Field>
                </div>
                <div className="w-32">
                  <Field label="Rate %">
                    {(props) => (
                      <Input
                        {...props}
                        inputMode="decimal"
                        value={rate.percentage}
                        onChange={(event) => setRate({ ...rate, percentage: event.target.value })}
                        required
                      />
                    )}
                  </Field>
                </div>
                <Button type="submit" size="sm" loading={state.busy}>
                  Add rate
                </Button>
              </form>
            ) : null}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Service charge</CardTitle>
            <CardDescription>
              Applied to {branch?.name ?? 'the selected branch'} at checkout, server-side.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={saveServiceCharge} className="flex flex-wrap items-end gap-2">
              <div className="w-32">
                <Field label="Rate %">
                  {(props) => (
                    <Input
                      {...props}
                      inputMode="decimal"
                      value={serviceValue}
                      onChange={(event) => setService(event.target.value)}
                      disabled={!editable}
                    />
                  )}
                </Field>
              </div>
              <Button type="submit" size="sm" loading={state.busy} disabled={!editable}>
                Save
              </Button>
            </form>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Branch overrides</CardTitle>
            <CardDescription>
              A price or availability that differs at {branch?.name ?? 'this branch'}. Leave the
              price empty to inherit the menu.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {branches.length === 0 ? (
              <SurfaceNotice tone="info" title="No branch yet">
                Overrides apply to a branch, not to the restaurant.
              </SurfaceNotice>
            ) : (
              <ResourceState loading={overrides.loading} error={overrides.error}>
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-body-sm">
                    <thead className="text-caption uppercase tracking-wide text-content-muted">
                      <tr>
                        <th className="py-2 pr-4 font-medium">Product</th>
                        <th className="py-2 pr-4 font-medium">Base</th>
                        <th className="py-2 pr-4 font-medium">Branch price</th>
                        <th className="py-2 pr-4 font-medium">Available</th>
                      </tr>
                    </thead>
                    <tbody>
                      {(overrides.data?.data ?? []).map((row) => (
                        <OverrideRowView
                          key={row.productId}
                          row={row}
                          editable={can('menu.publish')}
                          busy={state.busy}
                          onSave={setOverride}
                        />
                      ))}
                    </tbody>
                  </table>
                </div>
                {(overrides.data?.data ?? []).length === 0 ? (
                  <p className="mt-3 text-body-sm text-content-muted">
                    No products yet — {(products.data?.data ?? []).length} in the catalogue.
                  </p>
                ) : null}
              </ResourceState>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Menu price overrides</CardTitle>
            <CardDescription>
              Per-menu prices are set inside the menu builder, which keeps the two levels distinct:
              menu-level price, then branch-level price.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <p className="text-body-sm text-content-muted">
              Open a menu and edit an item&apos;s price to override the product default for that
              menu only.
            </p>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

function OverrideRowView({
  row,
  editable,
  busy,
  onSave,
}: {
  row: OverrideRow;
  editable: boolean;
  busy: boolean;
  onSave: (row: OverrideRow, price: string | null, isAvailable: boolean) => Promise<void>;
}) {
  const [price, setPrice] = useState(row.price ?? '');
  const [available, setAvailable] = useState(row.isAvailable);

  return (
    <tr className="border-t border-border-subtle">
      <td className="py-2 pr-4">{row.productName}</td>
      <td className="py-2 pr-4 tabular-nums text-content-secondary">{money(row.basePrice)}</td>
      <td className="py-2 pr-4">
        <Input
          aria-label={`Branch price for ${row.productName}`}
          inputMode="decimal"
          placeholder={row.basePrice}
          value={price}
          onChange={(event) => setPrice(event.target.value)}
          disabled={!editable}
          className="h-8 w-28"
        />
      </td>
      <td className="py-2 pr-4">
        <div className="flex items-center gap-2">
          <input
            type="checkbox"
            aria-label={`Available at this branch: ${row.productName}`}
            checked={available}
            onChange={(event) => setAvailable(event.target.checked)}
            disabled={!editable}
          />
          {editable ? (
            <Button
              size="sm"
              variant="secondary"
              loading={busy}
              onClick={() => void onSave(row, price.trim() === '' ? null : price.trim(), available)}
            >
              Save
            </Button>
          ) : null}
        </div>
      </td>
    </tr>
  );
}

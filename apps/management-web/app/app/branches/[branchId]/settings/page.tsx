'use client';

import type { BranchSettings, MenuListResponse } from '@restaurant-os/contracts';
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
  SurfaceNotice,
} from '@restaurant-os/ui';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useState } from 'react';

import { PageHeader } from '@/components/app-shell';
import { useRestaurantContext } from '@/components/restaurant-context';
import { Result } from '@/components/ui-bits';
import { useAuth } from '@/lib/auth-provider';
import { api, ApiError } from '@/lib/api';
import { useResource } from '@/lib/use-resource';

/** Branch settings (screen 3). */
export default function BranchSettingsPage() {
  const params = useParams<{ branchId: string }>();
  const { can } = useAuth();
  const { restaurantId } = useRestaurantContext();
  const settings = useResource(
    () => api.get<BranchSettings>(`/branches/${params.branchId}/settings`),
    [params.branchId],
  );
  // Only menus published by this branch's restaurant can be attached to it.
  const menus = useResource(
    () =>
      restaurantId
        ? api.get<MenuListResponse>(`/restaurants/${restaurantId}/menus`)
        : Promise.resolve({ data: [] } as MenuListResponse),
    [restaurantId],
  );

  if (settings.loading) return <p className="text-body-sm text-content-muted">Loading…</p>;
  if (settings.error || !settings.data) {
    return (
      <SurfaceNotice tone="danger" title="Could not load settings">
        {settings.error}
      </SurfaceNotice>
    );
  }

  return (
    <div className="max-w-2xl">
      <PageHeader
        title="Branch settings"
        description="How this site sells: service charge, ordering channels and the menu it serves."
        actions={
          <Link
            href={`/app/branches/${params.branchId}/hours`}
            className="text-body-sm underline underline-offset-2"
          >
            Opening hours
          </Link>
        }
      />
      <SettingsForm
        key={settings.data.updatedAt}
        branchId={params.branchId}
        settings={settings.data}
        menus={menus.data?.data ?? []}
        editable={can('branch.update')}
        onSaved={settings.reload}
      />
    </div>
  );
}

function SettingsForm({
  branchId,
  settings,
  menus,
  editable,
  onSaved,
}: {
  branchId: string;
  settings: BranchSettings;
  menus: MenuListResponse['data'];
  editable: boolean;
  onSaved: () => Promise<void>;
}) {
  const [form, setForm] = useState({
    timezone: settings.timezone,
    acceptsDineIn: settings.acceptsDineIn,
    acceptsTakeaway: settings.acceptsTakeaway,
    acceptsDelivery: settings.acceptsDelivery,
    qrOrderingEnabled: settings.qrOrderingEnabled,
    requireTableSession: settings.requireTableSession,
    autoAcceptOrders: settings.autoAcceptOrders,
    serviceChargeRate: (Number(settings.serviceChargeRate) * 100).toFixed(2),
    serviceChargeTaxable: settings.serviceChargeTaxable,
    menuId: settings.menuId ?? '',
    receiptFooter: settings.receiptFooter ?? '',
  });
  const [state, setState] = useState<{ error?: string; notice?: string; busy: boolean }>({
    busy: false,
  });

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setState({ busy: true });
    try {
      await api.patch(`/branches/${branchId}/settings`, {
        timezone: form.timezone,
        acceptsDineIn: form.acceptsDineIn,
        acceptsTakeaway: form.acceptsTakeaway,
        acceptsDelivery: form.acceptsDelivery,
        qrOrderingEnabled: form.qrOrderingEnabled,
        requireTableSession: form.requireTableSession,
        autoAcceptOrders: form.autoAcceptOrders,
        serviceChargeRate: (Number(form.serviceChargeRate) / 100).toFixed(6),
        serviceChargeTaxable: form.serviceChargeTaxable,
        menuId: form.menuId || null,
        receiptFooter: form.receiptFooter || null,
      });
      await onSaved();
      setState({ busy: false, notice: 'Branch settings saved.' });
    } catch (caught) {
      setState({
        busy: false,
        error: caught instanceof ApiError ? caught.message : 'Could not save.',
      });
    }
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-4">
      <Result error={state.error} notice={state.notice} />

      <Card>
        <CardHeader>
          <CardTitle>Channels</CardTitle>
          <CardDescription>Which ways guests can order at this branch.</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-2 text-body-sm">
          {(
            [
              ['acceptsDineIn', 'Dine in'],
              ['acceptsTakeaway', 'Takeaway'],
              ['acceptsDelivery', 'Delivery'],
              ['qrOrderingEnabled', 'QR ordering at the table'],
              ['requireTableSession', 'Require an open table session'],
              ['autoAcceptOrders', 'Accept orders automatically'],
            ] as const
          ).map(([key, label]) => (
            <label key={key} className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={form[key]}
                disabled={!editable}
                onChange={(event) => setForm({ ...form, [key]: event.target.checked })}
              />
              {label}
            </label>
          ))}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Charges and menu</CardTitle>
          <CardDescription>Applied server-side whenever a basket is priced.</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          <Field
            label="Timezone"
            hint="IANA zone, e.g. Asia/Karachi. Opening hours and “open now” are evaluated here."
          >
            {(props) => (
              <Input
                {...props}
                value={form.timezone}
                disabled={!editable}
                onChange={(event) => setForm({ ...form, timezone: event.target.value })}
              />
            )}
          </Field>

          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Service charge %" hint="0 disables it.">
              {(props) => (
                <Input
                  {...props}
                  inputMode="decimal"
                  value={form.serviceChargeRate}
                  disabled={!editable}
                  onChange={(event) => setForm({ ...form, serviceChargeRate: event.target.value })}
                />
              )}
            </Field>
            <Field
              label="Menu this branch serves"
              hint="Empty uses the restaurant's published menu."
            >
              {(props) => (
                <Select
                  {...props}
                  value={form.menuId}
                  disabled={!editable}
                  onChange={(event) => setForm({ ...form, menuId: event.target.value })}
                >
                  <option value="">Restaurant default</option>
                  {menus.map((menu) => (
                    <option key={menu.id} value={menu.id}>
                      {menu.name} ({menu.status})
                    </option>
                  ))}
                </Select>
              )}
            </Field>
          </div>

          <label className="flex items-center gap-2 text-body-sm">
            <input
              type="checkbox"
              checked={form.serviceChargeTaxable}
              disabled={!editable}
              onChange={(event) => setForm({ ...form, serviceChargeTaxable: event.target.checked })}
            />
            Service charge is taxable
          </label>

          <Field label="Receipt footer">
            {(props) => (
              <textarea
                {...props}
                rows={2}
                value={form.receiptFooter}
                disabled={!editable}
                onChange={(event) => setForm({ ...form, receiptFooter: event.target.value })}
                className="w-full rounded-md border border-border-default bg-surface-raised px-3 py-2 text-body-sm"
              />
            )}
          </Field>
        </CardContent>
      </Card>

      <Button type="submit" loading={state.busy} disabled={!editable} className="self-start">
        Save settings
      </Button>
    </form>
  );
}

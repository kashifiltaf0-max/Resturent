'use client';

import type { Branch, RestaurantListResponse } from '@restaurant-os/contracts';
import { Button, Card, CardContent, Field, Input, Select, SurfaceNotice } from '@restaurant-os/ui';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';

import { PageHeader } from '@/components/app-shell';
import { api, ApiError } from '@/lib/api';
import { useAuth } from '@/lib/auth-provider';
import { useResource } from '@/lib/use-resource';

const TIMEZONES = [
  'UTC',
  'Europe/London',
  'Europe/Berlin',
  'Asia/Karachi',
  'Asia/Dubai',
  'America/New_York',
];

/** Create branch (screen 6). */
export default function NewBranchPage() {
  const { activeOrganizationId, can } = useAuth();
  const router = useRouter();
  const restaurants = useResource(
    () => api.get<RestaurantListResponse>(`/organizations/${activeOrganizationId}/restaurants`),
    [activeOrganizationId],
  );

  const [restaurantId, setRestaurantId] = useState('');
  const [form, setForm] = useState({
    name: '',
    code: '',
    city: '',
    countryCode: '',
    timezone: 'UTC',
    phone: '',
  });
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // Derived, not stored: the first restaurant is the default until the user picks another.
  const effectiveRestaurantId = restaurantId || restaurants.data?.data[0]?.id || '';

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    setBusy(true);
    try {
      await api.post<Branch>(`/restaurants/${effectiveRestaurantId}/branches`, {
        name: form.name.trim(),
        code: form.code.toUpperCase().trim(),
        ...(form.city ? { city: form.city.trim() } : {}),
        ...(form.countryCode ? { countryCode: form.countryCode.toUpperCase().trim() } : {}),
        timezone: form.timezone,
        ...(form.phone ? { phone: form.phone.trim() } : {}),
      });
      router.push('/app');
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : 'Unable to create the branch.');
      setBusy(false);
    }
  }

  if (!can('branch.create')) {
    return (
      <SurfaceNotice tone="warning" title="You cannot create branches">
        Your role does not include the branch.create permission.
      </SurfaceNotice>
    );
  }

  if (restaurants.loading) {
    return <p className="text-body-sm text-content-muted">Loading restaurants…</p>;
  }

  if (restaurants.data && restaurants.data.data.length === 0) {
    return (
      <div className="max-w-2xl">
        <PageHeader title="Add a branch" />
        <SurfaceNotice tone="info" title="Create a restaurant first">
          Every branch belongs to a restaurant brand.{' '}
          <Link href="/app/restaurants/new" className="font-medium underline">
            Create a restaurant
          </Link>
          .
        </SurfaceNotice>
      </div>
    );
  }

  return (
    <div className="max-w-2xl">
      <PageHeader
        title="Add a branch"
        description="A branch is a physical location with its own address, timezone and short code."
        actions={
          <Link href="/app" className="text-body-sm text-content-muted hover:underline">
            Cancel
          </Link>
        }
      />

      <Card>
        <CardContent>
          <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
            {error ? (
              <SurfaceNotice tone="danger" title="Could not save">
                {error}
              </SurfaceNotice>
            ) : null}

            <Field label="Restaurant" required>
              {(props) => (
                <Select
                  {...props}
                  value={effectiveRestaurantId}
                  onChange={(event) => setRestaurantId(event.target.value)}
                >
                  {restaurants.data?.data.map((restaurant) => (
                    <option key={restaurant.id} value={restaurant.id}>
                      {restaurant.name}
                    </option>
                  ))}
                </Select>
              )}
            </Field>

            <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_140px]">
              <Field label="Branch name" required>
                {(props) => (
                  <Input
                    {...props}
                    value={form.name}
                    onChange={(event) => setForm({ ...form, name: event.target.value })}
                    minLength={2}
                    required
                  />
                )}
              </Field>
              <Field label="Code" hint="e.g. MAIN" required>
                {(props) => (
                  <Input
                    {...props}
                    className="uppercase"
                    value={form.code}
                    onChange={(event) => setForm({ ...form, code: event.target.value })}
                    pattern="[A-Za-z0-9-]{2,12}"
                    maxLength={12}
                    required
                  />
                )}
              </Field>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="City">
                {(props) => (
                  <Input
                    {...props}
                    value={form.city}
                    onChange={(event) => setForm({ ...form, city: event.target.value })}
                  />
                )}
              </Field>
              <Field label="Country code" hint="ISO 3166-1 alpha-2, e.g. PK.">
                {(props) => (
                  <Input
                    {...props}
                    className="uppercase"
                    maxLength={2}
                    value={form.countryCode}
                    onChange={(event) => setForm({ ...form, countryCode: event.target.value })}
                  />
                )}
              </Field>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Timezone" required>
                {(props) => (
                  <Select
                    {...props}
                    value={form.timezone}
                    onChange={(event) => setForm({ ...form, timezone: event.target.value })}
                  >
                    {TIMEZONES.map((zone) => (
                      <option key={zone} value={zone}>
                        {zone}
                      </option>
                    ))}
                  </Select>
                )}
              </Field>
              <Field label="Phone">
                {(props) => (
                  <Input
                    {...props}
                    value={form.phone}
                    onChange={(event) => setForm({ ...form, phone: event.target.value })}
                  />
                )}
              </Field>
            </div>

            <Button type="submit" loading={busy}>
              Create branch
            </Button>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}

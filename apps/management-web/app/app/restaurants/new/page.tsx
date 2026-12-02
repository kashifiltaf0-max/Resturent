'use client';

import type { Restaurant } from '@restaurant-os/contracts';
import { Button, Card, CardContent, Field, Input, SurfaceNotice } from '@restaurant-os/ui';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';

import { PageHeader } from '@/components/app-shell';
import { api, ApiError } from '@/lib/api';
import { useAuth } from '@/lib/auth-provider';

/** Create restaurant (screen 5). A restaurant is a brand; branches are added under it. */
export default function NewRestaurantPage() {
  const { activeOrganizationId, can } = useAuth();
  const router = useRouter();
  const [form, setForm] = useState({ name: '', cuisine: '', description: '' });
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    setBusy(true);
    try {
      await api.post<Restaurant>(`/organizations/${activeOrganizationId}/restaurants`, {
        name: form.name.trim(),
        ...(form.cuisine ? { cuisine: form.cuisine.trim() } : {}),
        ...(form.description ? { description: form.description.trim() } : {}),
      });
      router.push('/app');
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : 'Unable to create the restaurant.');
      setBusy(false);
    }
  }

  if (!can('restaurant.create')) {
    return (
      <SurfaceNotice tone="warning" title="You cannot create restaurants">
        Your role does not include the restaurant.create permission. Ask an owner or administrator.
      </SurfaceNotice>
    );
  }

  return (
    <div className="max-w-2xl">
      <PageHeader
        title="New restaurant"
        description="A restaurant is the brand your customers know. Each location you open under it is a branch."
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

            <Field label="Restaurant name" required>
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

            <Field label="Cuisine" hint="Optional, for internal grouping and reporting.">
              {(props) => (
                <Input
                  {...props}
                  value={form.cuisine}
                  onChange={(event) => setForm({ ...form, cuisine: event.target.value })}
                />
              )}
            </Field>

            <Field label="Description" hint="Optional, shown on the guest surface later.">
              {(props) => (
                <textarea
                  {...props}
                  rows={3}
                  className="w-full rounded-md border border-border-default bg-surface-raised px-3 py-2 text-body-sm"
                  value={form.description}
                  onChange={(event) => setForm({ ...form, description: event.target.value })}
                />
              )}
            </Field>

            <div className="flex items-center gap-3">
              <Button type="submit" loading={busy}>
                Create restaurant
              </Button>
              <span className="text-caption text-content-muted">
                You can add branches immediately after.
              </span>
            </div>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}

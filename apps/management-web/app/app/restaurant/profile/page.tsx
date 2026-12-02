'use client';

import type { Asset, RestaurantProfile } from '@restaurant-os/contracts';
import {
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Field,
  Input,
} from '@restaurant-os/ui';
import { useRef, useState } from 'react';

import { PageHeader } from '@/components/app-shell';
import {
  NoRestaurantNotice,
  ResourceState,
  useRestaurantContext,
} from '@/components/restaurant-context';
import { Result } from '@/components/ui-bits';
import { useAuth } from '@/lib/auth-provider';
import { api, ApiError } from '@/lib/api';
import { useResource } from '@/lib/use-resource';

/** Restaurant profile editor (screen 2). */
function ProfileForm({
  profile,
  onSaved,
}: {
  profile: RestaurantProfile;
  onSaved: () => Promise<void>;
}) {
  const [form, setForm] = useState({
    name: profile.name,
    cuisine: profile.cuisine ?? '',
    description: profile.description ?? '',
    phone: profile.phone ?? '',
    email: profile.email ?? '',
    websiteUrl: profile.websiteUrl ?? '',
  });
  const [state, setState] = useState<{ error?: string; notice?: string; busy: boolean }>({
    busy: false,
  });
  const logoInput = useRef<HTMLInputElement>(null);
  const coverInput = useRef<HTMLInputElement>(null);

  async function upload(file: File, kind: 'logo' | 'cover') {
    setState({ busy: true });
    try {
      const asset = await api.upload<Asset>(file, kind);
      await api.patch(`/restaurants/${profile.id}/profile`, {
        [kind === 'logo' ? 'logoAssetId' : 'coverAssetId']: asset.id,
      });
      await onSaved();
      setState({ busy: false, notice: `${kind === 'logo' ? 'Logo' : 'Cover'} updated.` });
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
      await api.patch(`/restaurants/${profile.id}/profile`, {
        name: form.name.trim(),
        cuisine: form.cuisine || null,
        description: form.description || null,
        phone: form.phone || null,
        email: form.email || null,
        websiteUrl: form.websiteUrl || null,
      });
      await onSaved();
      setState({ busy: false, notice: 'Profile saved.' });
    } catch (caught) {
      setState({
        busy: false,
        error: caught instanceof ApiError ? caught.message : 'Could not save.',
      });
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <Result error={state.error} notice={state.notice} />

      <Card>
        <CardHeader>
          <CardTitle>Images</CardTitle>
          <CardDescription>PNG, JPEG or WebP up to 5 MB. Stored content-addressed.</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-wrap items-center gap-4">
          {profile.logoUrl ? (
            <img
              src={profile.logoUrl}
              alt="Restaurant logo"
              className="size-16 rounded-md object-cover"
            />
          ) : (
            <span className="grid size-16 place-items-center rounded-md border border-dashed border-border-subtle text-caption text-content-muted">
              Logo
            </span>
          )}
          <input
            ref={logoInput}
            type="file"
            accept="image/png,image/jpeg,image/webp"
            className="hidden"
            onChange={(event) => {
              const file = event.target.files?.[0];
              if (file) void upload(file, 'logo');
            }}
          />
          <input
            ref={coverInput}
            type="file"
            accept="image/png,image/jpeg,image/webp"
            className="hidden"
            onChange={(event) => {
              const file = event.target.files?.[0];
              if (file) void upload(file, 'cover');
            }}
          />
          <Button
            type="button"
            variant="secondary"
            size="sm"
            onClick={() => logoInput.current?.click()}
          >
            Upload logo
          </Button>
          <Button
            type="button"
            variant="secondary"
            size="sm"
            onClick={() => coverInput.current?.click()}
          >
            Upload cover
          </Button>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Profile</CardTitle>
          <CardDescription>
            The slug ({profile.slug}) is fixed; everything else is editable.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={submit} className="flex flex-col gap-4">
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
              <Field label="Cuisine" hint="E.g. Levantine, Italian, Cafe.">
                {(props) => (
                  <Input
                    {...props}
                    value={form.cuisine}
                    onChange={(event) => setForm({ ...form, cuisine: event.target.value })}
                  />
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
              <Field label="Email">
                {(props) => (
                  <Input
                    {...props}
                    type="email"
                    value={form.email}
                    onChange={(event) => setForm({ ...form, email: event.target.value })}
                  />
                )}
              </Field>
              <Field label="Website">
                {(props) => (
                  <Input
                    {...props}
                    value={form.websiteUrl}
                    onChange={(event) => setForm({ ...form, websiteUrl: event.target.value })}
                  />
                )}
              </Field>
            </div>
            <Field label="Description" hint="Shown under the restaurant name on the guest menu.">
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
            <Button type="submit" loading={state.busy} className="self-start">
              Save profile
            </Button>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}

export default function RestaurantProfilePage() {
  const { restaurantId, loading } = useRestaurantContext();
  const { can } = useAuth();
  const profile = useResource(
    () => api.get<RestaurantProfile>(`/restaurants/${restaurantId}/profile`),
    [restaurantId],
  );

  if (!restaurantId && !loading) return <NoRestaurantNotice />;

  return (
    <div className="max-w-3xl">
      <PageHeader
        title="Restaurant profile"
        description="The identity guests see on the digital menu."
      />
      <ResourceState loading={profile.loading} error={profile.error}>
        {profile.data ? (
          can('restaurant.update') ? (
            <ProfileForm
              key={profile.data.updatedAt}
              profile={profile.data}
              onSaved={profile.reload}
            />
          ) : (
            <p className="text-body-sm text-content-muted">
              Your role can view this profile but not edit it.
            </p>
          )
        ) : null}
      </ResourceState>
    </div>
  );
}

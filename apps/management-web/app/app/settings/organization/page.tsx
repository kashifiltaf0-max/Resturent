'use client';

import type { Organization, OrganizationSettings } from '@restaurant-os/contracts';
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
const CURRENCIES = ['USD', 'EUR', 'GBP', 'PKR', 'AED'];

function ProfileForm({
  organization,
  editable,
  onSaved,
}: {
  organization: Organization;
  editable: boolean;
  onSaved: () => Promise<void>;
}) {
  const [form, setForm] = useState({
    name: organization.name,
    baseCurrency: organization.baseCurrency,
    defaultTimezone: organization.defaultTimezone,
  });
  const [state, setState] = useState<{ error?: string; notice?: string; busy: boolean }>({
    busy: false,
  });

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setState({ busy: true });
    try {
      await api.patch<Organization>(`/organizations/${organization.id}`, form);
      await onSaved();
      setState({ busy: false, notice: 'Organization profile saved.' });
    } catch (caught) {
      setState({
        busy: false,
        error: caught instanceof ApiError ? caught.message : 'Unable to save.',
      });
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Profile</CardTitle>
        <CardDescription>
          The name your team sees. The slug ({organization.slug}) is fixed at creation.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <form onSubmit={submit} className="flex flex-col gap-4">
          {state.notice ? <SurfaceNotice tone="success" title={state.notice} /> : null}
          {state.error ? (
            <SurfaceNotice tone="danger" title="Could not save">
              {state.error}
            </SurfaceNotice>
          ) : null}

          <Field label="Organization name" required>
            {(props) => (
              <Input
                {...props}
                value={form.name}
                onChange={(event) => setForm({ ...form, name: event.target.value })}
                disabled={!editable}
                required
              />
            )}
          </Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Base currency">
              {(props) => (
                <Select
                  {...props}
                  value={form.baseCurrency}
                  onChange={(event) => setForm({ ...form, baseCurrency: event.target.value })}
                  disabled={!editable}
                >
                  {CURRENCIES.map((code) => (
                    <option key={code} value={code}>
                      {code}
                    </option>
                  ))}
                </Select>
              )}
            </Field>
            <Field label="Default timezone">
              {(props) => (
                <Select
                  {...props}
                  value={form.defaultTimezone}
                  onChange={(event) => setForm({ ...form, defaultTimezone: event.target.value })}
                  disabled={!editable}
                >
                  {TIMEZONES.map((zone) => (
                    <option key={zone} value={zone}>
                      {zone}
                    </option>
                  ))}
                </Select>
              )}
            </Field>
          </div>
          <Button type="submit" loading={state.busy} disabled={!editable} className="self-start">
            Save profile
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}

function ContactForm({
  settings,
  editable,
  onSaved,
}: {
  settings: OrganizationSettings;
  editable: boolean;
  onSaved: () => Promise<void>;
}) {
  const [form, setForm] = useState({
    brandName: settings.brandName ?? '',
    supportEmail: settings.supportEmail ?? '',
    supportPhone: settings.supportPhone ?? '',
    websiteUrl: settings.websiteUrl ?? '',
    timezone: settings.timezone,
    currency: settings.currency,
    weekStartsOn: settings.weekStartsOn,
  });
  const [state, setState] = useState<{ error?: string; notice?: string; busy: boolean }>({
    busy: false,
  });

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setState({ busy: true });
    try {
      await api.patch<OrganizationSettings>(`/organizations/${settings.organizationId}/settings`, {
        brandName: form.brandName || null,
        supportEmail: form.supportEmail || null,
        supportPhone: form.supportPhone || null,
        websiteUrl: form.websiteUrl || null,
        timezone: form.timezone,
        currency: form.currency,
        weekStartsOn: Number(form.weekStartsOn),
      });
      await onSaved();
      setState({ busy: false, notice: 'Settings saved.' });
    } catch (caught) {
      setState({
        busy: false,
        error: caught instanceof ApiError ? caught.message : 'Unable to save.',
      });
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Contact and regional details</CardTitle>
        <CardDescription>Used on receipts, exports and guest-facing pages later.</CardDescription>
      </CardHeader>
      <CardContent>
        <form onSubmit={submit} className="flex flex-col gap-4">
          {state.notice ? <SurfaceNotice tone="success" title={state.notice} /> : null}
          {state.error ? (
            <SurfaceNotice tone="danger" title="Could not save">
              {state.error}
            </SurfaceNotice>
          ) : null}

          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Brand name" hint="Shown to guests when it differs from the legal name.">
              {(props) => (
                <Input
                  {...props}
                  value={form.brandName}
                  onChange={(event) => setForm({ ...form, brandName: event.target.value })}
                  disabled={!editable}
                />
              )}
            </Field>
            <Field label="Support email">
              {(props) => (
                <Input
                  {...props}
                  type="email"
                  value={form.supportEmail}
                  onChange={(event) => setForm({ ...form, supportEmail: event.target.value })}
                  disabled={!editable}
                />
              )}
            </Field>
            <Field label="Support phone">
              {(props) => (
                <Input
                  {...props}
                  value={form.supportPhone}
                  onChange={(event) => setForm({ ...form, supportPhone: event.target.value })}
                  disabled={!editable}
                />
              )}
            </Field>
            <Field label="Website">
              {(props) => (
                <Input
                  {...props}
                  value={form.websiteUrl}
                  onChange={(event) => setForm({ ...form, websiteUrl: event.target.value })}
                  disabled={!editable}
                />
              )}
            </Field>
            <Field label="Week starts on">
              {(props) => (
                <Select
                  {...props}
                  value={String(form.weekStartsOn)}
                  onChange={(event) =>
                    setForm({ ...form, weekStartsOn: Number(event.target.value) })
                  }
                  disabled={!editable}
                >
                  <option value="0">Sunday</option>
                  <option value="1">Monday</option>
                  <option value="6">Saturday</option>
                </Select>
              )}
            </Field>
          </div>
          <Button type="submit" loading={state.busy} disabled={!editable} className="self-start">
            Save settings
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}

/** Organization settings (screen 7). */
export default function OrganizationSettingsPage() {
  const { activeOrganizationId, can, reload } = useAuth();

  const organization = useResource(
    () => api.get<Organization>(`/organizations/${activeOrganizationId}`),
    [activeOrganizationId],
  );
  const settings = useResource(
    () => api.get<OrganizationSettings>(`/organizations/${activeOrganizationId}/settings`),
    [activeOrganizationId],
  );

  const editable = can('organization.update');

  async function refreshBoth() {
    await organization.reload();
    await settings.reload();
    await reload();
  }

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Organization settings"
        description="Profile, contact details and regional defaults for this tenant."
      />

      {!editable ? (
        <SurfaceNotice tone="info" title="Read-only view">
          Your role can view these settings but not change them.
        </SurfaceNotice>
      ) : null}

      {organization.data ? (
        <ProfileForm
          key={`profile-${organization.data.updatedAt}`}
          organization={organization.data}
          editable={editable}
          onSaved={refreshBoth}
        />
      ) : organization.loading ? (
        <p className="text-body-sm text-content-muted">Loading settings…</p>
      ) : (
        <SurfaceNotice tone="danger" title="Could not load settings">
          {organization.error}
        </SurfaceNotice>
      )}

      {settings.data ? (
        <ContactForm
          key={`settings-${settings.data.organizationId}`}
          settings={settings.data}
          editable={editable}
          onSaved={refreshBoth}
        />
      ) : null}
    </div>
  );
}

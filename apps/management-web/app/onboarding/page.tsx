'use client';

import { Button, Field, Input, Select } from '@restaurant-os/ui';
import { useRouter } from 'next/navigation';
import { useState } from 'react';

import { AuthLayout, FormError } from '@/components/auth-layout';
import { api, ApiError } from '@/lib/api';
import { useAuth } from '@/lib/auth-provider';

const TIMEZONES = [
  'UTC',
  'Europe/London',
  'Europe/Berlin',
  'Asia/Karachi',
  'Asia/Dubai',
  'America/New_York',
];
const CURRENCIES = ['USD', 'EUR', 'GBP', 'PKR', 'AED'];

/** Organization onboarding: the first tenant a new account creates. */
export default function OnboardingPage() {
  const { switchOrganization, organizations } = useAuth();
  const router = useRouter();
  const [name, setName] = useState('');
  const [currency, setCurrency] = useState('USD');
  const [timezone, setTimezone] = useState('UTC');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const organization = await api.post<{ id: string }>('/organizations', {
        name: name.trim(),
        currency,
        timezone,
      });
      await switchOrganization(organization.id);
      router.replace('/app');
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : 'Unable to create the organization.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <AuthLayout
      title="Create your organization"
      description="The organization is the billing and isolation boundary. You become its owner and can add restaurants and branches next."
      footer={
        organizations.length > 0 ? (
          <button
            type="button"
            className="text-ember-700 hover:underline"
            onClick={() => router.replace('/app')}
          >
            I already manage an organization — take me there
          </button>
        ) : null
      }
    >
      <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
        <FormError message={error} />
        <Field label="Organization name" hint="Usually your company or restaurant group." required>
          {(props) => (
            <Input
              {...props}
              value={name}
              onChange={(event) => setName(event.target.value)}
              minLength={2}
              required
            />
          )}
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Currency">
            {(props) => (
              <Select
                {...props}
                value={currency}
                onChange={(event) => setCurrency(event.target.value)}
              >
                {CURRENCIES.map((code) => (
                  <option key={code} value={code}>
                    {code}
                  </option>
                ))}
              </Select>
            )}
          </Field>
          <Field label="Timezone">
            {(props) => (
              <Select
                {...props}
                value={timezone}
                onChange={(event) => setTimezone(event.target.value)}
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
        <Button type="submit" loading={busy} size="lg" className="mt-2 w-full">
          Create organization
        </Button>
      </form>
    </AuthLayout>
  );
}

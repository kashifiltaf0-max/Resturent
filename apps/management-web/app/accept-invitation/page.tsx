'use client';

import type { InvitationPreview } from '@restaurant-os/contracts';
import { Button, Field, Input, SurfaceNotice } from '@restaurant-os/ui';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { Suspense, useState } from 'react';

import { AuthLayout, FormError } from '@/components/auth-layout';
import { api, ApiError } from '@/lib/api';
import { useResource } from '@/lib/use-resource';

function AcceptForm() {
  const params = useSearchParams();
  const token = params.get('token') ?? '';

  const invitation = useResource(
    () => api.get<InvitationPreview>(`/invitations/${encodeURIComponent(token)}`),
    [token],
  );
  const preview = invitation.data;
  const loadError = token ? invitation.error : 'This invitation link is incomplete.';

  const [fullName, setFullName] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    setBusy(true);
    try {
      await api.post('/auth/accept-invitation', {
        token,
        password,
        ...(preview?.requiresAccount ? { fullName: fullName.trim() } : {}),
      });
      // Full navigation: the session cookie is set by the API, and a fresh load restores it.
      window.location.href = '/app';
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : 'Unable to accept the invitation.');
      setBusy(false);
    }
  }

  if (loadError) {
    return (
      <SurfaceNotice tone="danger" title="Invitation unavailable">
        {loadError}
      </SurfaceNotice>
    );
  }

  if (!preview) {
    return <p className="text-body-sm text-content-muted">Checking your invitation…</p>;
  }

  if (preview.status !== 'pending') {
    return (
      <div className="flex flex-col gap-4">
        <SurfaceNotice tone="warning" title={`This invitation is ${preview.status}`}>
          Ask an administrator at {preview.organizationName} for a new invitation.
        </SurfaceNotice>
        <Link href="/sign-in" className="text-body-sm font-medium text-ember-700 hover:underline">
          Go to sign in
        </Link>
      </div>
    );
  }

  return (
    <AuthLayout title="Join your team" description="Confirm your details to accept the invitation.">
      <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
        <div className="rounded-md border border-border-subtle bg-surface-raised px-4 py-3">
          <p className="text-body-sm">
            <span className="font-medium">{preview.organizationName}</span> invited{' '}
            <span className="font-medium">{preview.email}</span> as{' '}
            <span className="font-medium">{preview.roleName}</span>.
          </p>
        </div>

        <FormError message={error} />

        {preview.requiresAccount ? (
          <Field label="Your name" required>
            {(props) => (
              <Input
                {...props}
                autoComplete="name"
                value={fullName}
                onChange={(event) => setFullName(event.target.value)}
                required
              />
            )}
          </Field>
        ) : null}

        <Field
          label={preview.requiresAccount ? 'Choose a password' : 'Your password'}
          hint={preview.requiresAccount ? 'At least 12 characters.' : undefined}
          required
        >
          {(props) => (
            <Input
              {...props}
              type="password"
              autoComplete={preview.requiresAccount ? 'new-password' : 'current-password'}
              minLength={preview.requiresAccount ? 12 : undefined}
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              required
            />
          )}
        </Field>

        <Button type="submit" loading={busy} size="lg" className="mt-2 w-full">
          {preview.requiresAccount ? 'Create account and join' : 'Join organization'}
        </Button>
      </form>
    </AuthLayout>
  );
}

export default function AcceptInvitationPage() {
  return (
    <AuthLayout
      title="Join your team"
      description="Confirm your details to accept the invitation."
      footer={
        <Link href="/sign-in" className="hover:underline">
          Already a member? Sign in
        </Link>
      }
    >
      <Suspense fallback={<p className="text-body-sm text-content-muted">Loading…</p>}>
        <AcceptForm />
      </Suspense>
    </AuthLayout>
  );
}

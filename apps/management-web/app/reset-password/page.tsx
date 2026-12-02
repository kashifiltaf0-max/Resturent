'use client';

import { Button, Field, Input, SurfaceNotice } from '@restaurant-os/ui';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { Suspense, useState } from 'react';

import { AuthLayout, FormError } from '@/components/auth-layout';
import { api, ApiError } from '@/lib/api';

function ResetForm() {
  const params = useSearchParams();
  const token = params.get('token') ?? '';
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    if (password !== confirm) {
      setError('The two passwords do not match.');
      return;
    }
    setBusy(true);
    try {
      await api.post('/auth/reset-password', { token, password });
      setDone(true);
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : 'Unable to reset the password.');
    } finally {
      setBusy(false);
    }
  }

  if (!token) {
    return (
      <SurfaceNotice tone="danger" title="This link is incomplete">
        Open the reset link from your email again, or request a new one.
      </SurfaceNotice>
    );
  }

  if (done) {
    return (
      <div className="flex flex-col gap-4">
        <SurfaceNotice tone="success" title="Password updated">
          Every existing session was signed out. Sign in with your new password.
        </SurfaceNotice>
        <Link href="/sign-in" className="text-body-sm font-medium text-ember-700 hover:underline">
          Go to sign in
        </Link>
      </div>
    );
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
      <FormError message={error} />
      <Field label="New password" hint="At least 12 characters." required>
        {(props) => (
          <Input
            {...props}
            type="password"
            autoComplete="new-password"
            minLength={12}
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            required
          />
        )}
      </Field>
      <Field label="Confirm new password" required>
        {(props) => (
          <Input
            {...props}
            type="password"
            autoComplete="new-password"
            value={confirm}
            onChange={(event) => setConfirm(event.target.value)}
            required
          />
        )}
      </Field>
      <Button type="submit" loading={busy} size="lg" className="mt-2 w-full">
        Set new password
      </Button>
    </form>
  );
}

export default function ResetPasswordPage() {
  return (
    <AuthLayout title="Choose a new password" description="This link can be used once.">
      <Suspense fallback={<p className="text-body-sm text-content-muted">Loading…</p>}>
        <ResetForm />
      </Suspense>
    </AuthLayout>
  );
}

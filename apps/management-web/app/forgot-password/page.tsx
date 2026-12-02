'use client';

import { Button, Field, Input, SurfaceNotice } from '@restaurant-os/ui';
import Link from 'next/link';
import { useState } from 'react';

import { AuthLayout, FormError } from '@/components/auth-layout';
import { api, ApiError } from '@/lib/api';

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState('');
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    setBusy(true);
    try {
      await api.post('/auth/forgot-password', { email: email.trim() });
      // The API answers the same way for unknown addresses; so does this screen.
      setSent(true);
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : 'Unable to send the request.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <AuthLayout
      title="Reset your password"
      description="We will email a single-use link that expires in one hour."
      footer={
        <Link href="/sign-in" className="font-medium text-ember-700 hover:underline">
          Back to sign in
        </Link>
      }
    >
      {sent ? (
        <SurfaceNotice tone="success" title="Check your inbox">
          If that address has an account, a reset link is on its way. The link expires in one hour.
        </SurfaceNotice>
      ) : (
        <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
          <FormError message={error} />
          <Field label="Email" required>
            {(props) => (
              <Input
                {...props}
                type="email"
                autoComplete="email"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                required
              />
            )}
          </Field>
          <Button type="submit" loading={busy} size="lg" className="mt-2 w-full">
            Send reset link
          </Button>
        </form>
      )}
    </AuthLayout>
  );
}

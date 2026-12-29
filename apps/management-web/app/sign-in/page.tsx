'use client';

import { Button, Field, Input } from '@restaurant-os/ui';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';

import { AuthLayout, FormError } from '@/components/auth-layout';
import { ApiError } from '@/lib/api';
import { useAuth } from '@/lib/auth-provider';

export default function SignInPage() {
  const { status, signIn } = useAuth();
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // Already signed in (e.g. back button): go straight to the app rather than re-posting credentials.
  useEffect(() => {
    if (status === 'authenticated') router.replace('/app');
  }, [status, router]);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const session = await signIn(email.trim(), password);
      router.replace(session.activeOrganizationId ? '/app' : '/onboarding');
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : 'Unable to sign in right now.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <AuthLayout
      title="Sign in"
      description="Use the email address your organization invited."
      footer={
        <div className="flex flex-col gap-2">
          <span>
            New to ServeMind?{' '}
            <Link href="/register" className="font-medium text-ember-700 hover:underline">
              Create an account
            </Link>
          </span>
          <Link href="/forgot-password" className="text-content-muted hover:underline">
            Forgot your password?
          </Link>
        </div>
      }
    >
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
        <Field label="Password" required>
          {(props) => (
            <Input
              {...props}
              type="password"
              autoComplete="current-password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              required
            />
          )}
        </Field>
        <Button type="submit" loading={busy} size="lg" className="mt-2 w-full">
          Sign in
        </Button>
      </form>
    </AuthLayout>
  );
}

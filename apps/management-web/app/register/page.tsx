'use client';

import { Button, Field, Input } from '@restaurant-os/ui';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';

import { AuthLayout, FormError } from '@/components/auth-layout';
import { ApiError } from '@/lib/api';
import { useAuth } from '@/lib/auth-provider';

export default function RegisterPage() {
  const { register } = useAuth();
  const router = useRouter();
  const [form, setForm] = useState({ fullName: '', email: '', password: '' });
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    setBusy(true);
    try {
      await register({
        fullName: form.fullName.trim(),
        email: form.email.trim(),
        password: form.password,
      });
      // A new account has no tenant yet: onboarding creates the first organization.
      router.replace('/onboarding');
    } catch (caught) {
      setError(
        caught instanceof ApiError
          ? caught.message
          : 'Unable to create the account. Please try again.',
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <AuthLayout
      title="Create your account"
      description="You will create your organization in the next step. Team members usually join through an invitation instead."
      footer={
        <span>
          Already have an account?{' '}
          <Link href="/sign-in" className="font-medium text-ember-700 hover:underline">
            Sign in
          </Link>
        </span>
      }
    >
      <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
        <FormError message={error} />
        <Field label="Full name" required>
          {(props) => (
            <Input
              {...props}
              autoComplete="name"
              value={form.fullName}
              onChange={(event) => setForm({ ...form, fullName: event.target.value })}
              required
            />
          )}
        </Field>
        <Field label="Work email" required>
          {(props) => (
            <Input
              {...props}
              type="email"
              autoComplete="email"
              value={form.email}
              onChange={(event) => setForm({ ...form, email: event.target.value })}
              required
            />
          )}
        </Field>
        <Field label="Password" hint="At least 12 characters." required>
          {(props) => (
            <Input
              {...props}
              type="password"
              autoComplete="new-password"
              minLength={12}
              value={form.password}
              onChange={(event) => setForm({ ...form, password: event.target.value })}
              required
            />
          )}
        </Field>
        <Button type="submit" loading={busy} size="lg" className="mt-2 w-full">
          Create account
        </Button>
      </form>
    </AuthLayout>
  );
}

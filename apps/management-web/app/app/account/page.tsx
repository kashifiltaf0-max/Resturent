'use client';

import type { AuthenticatedUser } from '@restaurant-os/contracts';
import {
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Field,
  Input,
  SurfaceNotice,
} from '@restaurant-os/ui';
import { useState } from 'react';

import { PageHeader } from '@/components/app-shell';
import { api, ApiError } from '@/lib/api';
import { useAuth } from '@/lib/auth-provider';

/**
 * Profile form.
 *
 * Rendered with `key={user.id}` so its local state is initialised from props exactly once per
 * account — no effect copying server data into form state.
 */
function ProfileForm({ user, onSaved }: { user: AuthenticatedUser; onSaved: () => Promise<void> }) {
  const [form, setForm] = useState({
    fullName: user.fullName ?? '',
    phone: user.phone ?? '',
    jobTitle: user.jobTitle ?? '',
    timezone: user.timezone ?? '',
  });
  const [state, setState] = useState<{ error?: string; notice?: string; busy: boolean }>({
    busy: false,
  });

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setState({ busy: true });
    try {
      await api.patch('/users/me', {
        fullName: form.fullName.trim(),
        phone: form.phone || null,
        jobTitle: form.jobTitle || null,
        timezone: form.timezone || null,
      });
      await onSaved();
      setState({ busy: false, notice: 'Profile updated.' });
    } catch (caught) {
      setState({
        busy: false,
        error: caught instanceof ApiError ? caught.message : 'Unable to save the profile.',
      });
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Profile</CardTitle>
        <CardDescription>
          Signed in as {user.email}. This profile follows you across organizations.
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

          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Full name" required>
              {(props) => (
                <Input
                  {...props}
                  value={form.fullName}
                  onChange={(event) => setForm({ ...form, fullName: event.target.value })}
                  required
                />
              )}
            </Field>
            <Field label="Job title">
              {(props) => (
                <Input
                  {...props}
                  value={form.jobTitle}
                  onChange={(event) => setForm({ ...form, jobTitle: event.target.value })}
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
            <Field label="Timezone" hint="Used for dates shown to you.">
              {(props) => (
                <Input
                  {...props}
                  value={form.timezone}
                  onChange={(event) => setForm({ ...form, timezone: event.target.value })}
                  placeholder="UTC"
                />
              )}
            </Field>
          </div>

          <Button type="submit" loading={state.busy} className="self-start">
            Save profile
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}

function PasswordForm() {
  const [form, setForm] = useState({ currentPassword: '', newPassword: '', confirm: '' });
  const [state, setState] = useState<{ error?: string; notice?: string; busy: boolean }>({
    busy: false,
  });

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (form.newPassword !== form.confirm) {
      setState({ busy: false, error: 'The two passwords do not match.' });
      return;
    }
    setState({ busy: true });
    try {
      await api.post('/users/me/password', {
        currentPassword: form.currentPassword,
        newPassword: form.newPassword,
      });
      setForm({ currentPassword: '', newPassword: '', confirm: '' });
      setState({ busy: false, notice: 'Password changed. Other sessions were signed out.' });
    } catch (caught) {
      setState({
        busy: false,
        error: caught instanceof ApiError ? caught.message : 'Unable to change the password.',
      });
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Password</CardTitle>
        <CardDescription>Changing it signs out every other session.</CardDescription>
      </CardHeader>
      <CardContent>
        <form onSubmit={submit} className="flex flex-col gap-4">
          {state.notice ? <SurfaceNotice tone="success" title={state.notice} /> : null}
          {state.error ? (
            <SurfaceNotice tone="danger" title="Could not change">
              {state.error}
            </SurfaceNotice>
          ) : null}

          <Field label="Current password" required>
            {(props) => (
              <Input
                {...props}
                type="password"
                autoComplete="current-password"
                value={form.currentPassword}
                onChange={(event) => setForm({ ...form, currentPassword: event.target.value })}
                required
              />
            )}
          </Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="New password" hint="At least 12 characters." required>
              {(props) => (
                <Input
                  {...props}
                  type="password"
                  autoComplete="new-password"
                  minLength={12}
                  value={form.newPassword}
                  onChange={(event) => setForm({ ...form, newPassword: event.target.value })}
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
                  value={form.confirm}
                  onChange={(event) => setForm({ ...form, confirm: event.target.value })}
                  required
                />
              )}
            </Field>
          </div>

          <Button type="submit" loading={state.busy} className="self-start">
            Change password
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}

/** User profile and account settings (screen 11). */
export default function AccountPage() {
  const { user, reload } = useAuth();

  if (!user) return null;

  return (
    <div className="flex max-w-3xl flex-col gap-6">
      <PageHeader
        title="My account"
        description="Your profile follows you across every organization."
      />
      <ProfileForm key={user.id} user={user} onSaved={reload} />
      <PasswordForm />
    </div>
  );
}

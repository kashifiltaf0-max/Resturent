'use client';

import type {
  Permission,
  PermissionListResponse,
  Role,
  RoleListResponse,
} from '@restaurant-os/contracts';
import { Badge, Button, Card, CardContent, Field, Input, SurfaceNotice } from '@restaurant-os/ui';
import { useState } from 'react';

import { PageHeader } from '@/components/app-shell';
import { api, ApiError } from '@/lib/api';
import { useAuth } from '@/lib/auth-provider';
import { useResource } from '@/lib/use-resource';

/** Role and permission management (screen 9). */
export default function RolesPage() {
  const { activeOrganizationId, can } = useAuth();
  const roles = useResource(
    () => api.get<RoleListResponse>(`/organizations/${activeOrganizationId}/roles`),
    [activeOrganizationId],
  );
  const permissions = useResource(() => api.get<PermissionListResponse>('/permissions'), []);

  const [selected, setSelected] = useState<Role | null>(null);
  const [draft, setDraft] = useState<{ name: string; description: string; permissions: string[] }>({
    name: '',
    description: '',
    permissions: [],
  });
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const canManage = can('role.manage');

  function startCreate() {
    setSelected(null);
    setDraft({ name: '', description: '', permissions: [] });
    setError(null);
    setNotice(null);
  }

  function startEdit(role: Role) {
    setSelected(role);
    setDraft({
      name: role.name,
      description: role.description ?? '',
      permissions: [...role.permissions],
    });
    setError(null);
    setNotice(null);
  }

  function togglePermission(code: string) {
    setDraft((current) => ({
      ...current,
      permissions: current.permissions.includes(code)
        ? current.permissions.filter((entry) => entry !== code)
        : [...current.permissions, code],
    }));
  }

  async function save(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    setBusy(true);
    try {
      if (selected) {
        await api.patch<Role>(`/roles/${selected.id}`, {
          name: draft.name.trim(),
          description: draft.description || null,
          permissions: draft.permissions,
        });
        setNotice('Role updated.');
      } else {
        await api.post<Role>(`/organizations/${activeOrganizationId}/roles`, {
          name: draft.name.trim(),
          description: draft.description || undefined,
          permissions: draft.permissions,
        });
        setNotice('Role created.');
        setDraft({ name: '', description: '', permissions: [] });
      }
      await roles.reload();
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : 'Unable to save the role.');
    } finally {
      setBusy(false);
    }
  }

  const grouped = (permissions.data?.data ?? []).reduce<Record<string, Permission[]>>(
    (accumulator, permission) => {
      (accumulator[permission.resource] ??= []).push(permission);
      return accumulator;
    },
    {},
  );

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Roles & permissions"
        description="System roles are fixed. Custom roles are yours to define."
        actions={
          canManage ? (
            <Button variant="secondary" size="sm" onClick={startCreate}>
              New role
            </Button>
          ) : null
        }
      />

      {notice ? <SurfaceNotice tone="success" title={notice} /> : null}
      {error ? (
        <SurfaceNotice tone="danger" title="Could not save">
          {error}
        </SurfaceNotice>
      ) : null}

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,420px)]">
        <Card>
          <CardContent className="flex flex-col gap-3">
            {roles.loading ? (
              <p className="text-body-sm text-content-muted">Loading roles…</p>
            ) : roles.error ? (
              <SurfaceNotice tone="danger" title="Could not load roles">
                {roles.error}
              </SurfaceNotice>
            ) : (
              roles.data?.data.map((role) => (
                <div
                  key={role.id}
                  className="flex items-start justify-between gap-3 rounded-md border border-border-subtle px-3 py-3"
                >
                  <div className="flex flex-col gap-1">
                    <div className="flex items-center gap-2">
                      <span className="text-body-sm font-medium">{role.name}</span>
                      {role.isSystem ? (
                        <Badge tone="neutral">system</Badge>
                      ) : (
                        <Badge tone="brand">custom</Badge>
                      )}
                    </div>
                    <span className="text-caption text-content-muted">
                      {role.description ?? `${role.permissions.length} permissions`} ·{' '}
                      {role.memberCount} member{role.memberCount === 1 ? '' : 's'}
                    </span>
                  </div>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => startEdit(role)}
                    disabled={role.isSystem && !can('role.read')}
                  >
                    {role.isSystem ? 'View' : 'Edit'}
                  </Button>
                </div>
              ))
            )}
          </CardContent>
        </Card>

        <Card>
          <CardContent>
            <h2 className="mb-3 text-heading-sm font-semibold">
              {selected
                ? selected.isSystem
                  ? `${selected.name} (read-only)`
                  : `Edit ${selected.name}`
                : 'Create a role'}
            </h2>
            <form onSubmit={save} className="flex flex-col gap-4">
              <Field label="Role name" required>
                {(props) => (
                  <Input
                    {...props}
                    value={draft.name}
                    onChange={(event) => setDraft({ ...draft, name: event.target.value })}
                    disabled={Boolean(selected?.isSystem) || !canManage}
                    required
                  />
                )}
              </Field>
              <Field label="Description">
                {(props) => (
                  <Input
                    {...props}
                    value={draft.description}
                    onChange={(event) => setDraft({ ...draft, description: event.target.value })}
                    disabled={Boolean(selected?.isSystem) || !canManage}
                  />
                )}
              </Field>

              <fieldset className="flex flex-col gap-3">
                <legend className="text-body-sm font-medium">Permissions</legend>
                {Object.entries(grouped).map(([resource, entries]) => (
                  <div key={resource} className="rounded-md border border-border-subtle p-3">
                    <p className="mb-2 text-caption font-medium uppercase tracking-wide text-content-muted">
                      {resource}
                    </p>
                    <div className="flex flex-col gap-1.5">
                      {entries.map((permission) => (
                        <label
                          key={permission.code}
                          className="flex items-start gap-2 text-body-sm"
                          title={permission.description ?? permission.code}
                        >
                          <input
                            type="checkbox"
                            className="mt-0.5"
                            checked={draft.permissions.includes(permission.code)}
                            onChange={() => togglePermission(permission.code)}
                            disabled={Boolean(selected?.isSystem) || !canManage}
                          />
                          <span className="font-mono text-caption">{permission.code}</span>
                        </label>
                      ))}
                    </div>
                  </div>
                ))}
              </fieldset>

              {canManage && !selected?.isSystem ? (
                <Button type="submit" loading={busy}>
                  {selected ? 'Save role' : 'Create role'}
                </Button>
              ) : null}
            </form>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

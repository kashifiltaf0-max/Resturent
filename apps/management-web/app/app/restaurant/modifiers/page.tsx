'use client';

import type { ModifierGroup, ModifierGroupListResponse } from '@restaurant-os/contracts';
import {
  Badge,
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
import {
  NoRestaurantNotice,
  ResourceState,
  useRestaurantContext,
} from '@/components/restaurant-context';
import { money, Result } from '@/components/ui-bits';
import { useAuth } from '@/lib/auth-provider';
import { api, ApiError } from '@/lib/api';
import { useResource } from '@/lib/use-resource';

/** Product modifier management (screen 10). */
export default function ModifiersPage() {
  const { restaurantId, loading } = useRestaurantContext();
  const { can } = useAuth();
  const groups = useResource(
    () => api.get<ModifierGroupListResponse>(`/restaurants/${restaurantId}/modifier-groups`),
    [restaurantId],
  );

  const [groupName, setGroupName] = useState('');
  const [state, setState] = useState<{ error?: string; notice?: string; busy: boolean }>({
    busy: false,
  });

  const editable = can('product.create');
  const list = groups.data?.data ?? [];

  async function createGroup(event: React.FormEvent) {
    event.preventDefault();
    setState({ busy: true });
    try {
      await api.post(`/restaurants/${restaurantId}/modifier-groups`, { name: groupName.trim() });
      setGroupName('');
      await groups.reload();
      setState({ busy: false, notice: 'Group created.' });
    } catch (caught) {
      setState({
        busy: false,
        error: caught instanceof ApiError ? caught.message : 'Could not create.',
      });
    }
  }

  async function addOption(group: ModifierGroup, name: string, priceDelta: string) {
    setState({ busy: true });
    try {
      await api.post(`/modifier-groups/${group.id}/modifiers`, { name, priceDelta });
      await groups.reload();
      setState({ busy: false, notice: `Added to ${group.name}.` });
    } catch (caught) {
      setState({
        busy: false,
        error: caught instanceof ApiError ? caught.message : 'Could not add.',
      });
    }
  }

  async function removeOption(modifierId: string) {
    setState({ busy: true });
    try {
      await api.delete(`/modifiers/${modifierId}`);
      await groups.reload();
      setState({ busy: false, notice: 'Option removed.' });
    } catch (caught) {
      setState({
        busy: false,
        error: caught instanceof ApiError ? caught.message : 'Could not remove.',
      });
    }
  }

  if (!restaurantId && !loading) return <NoRestaurantNotice />;

  return (
    <div className="max-w-4xl">
      <PageHeader
        title="Modifier groups"
        description="Reusable sets of choices: sizes, extras, cooking preferences."
      />

      <Result error={state.error} notice={state.notice} />

      {editable ? (
        <Card className="mt-4">
          <CardHeader>
            <CardTitle>New group</CardTitle>
            <CardDescription>
              Limits are enforced by the server when a basket is priced.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={createGroup} className="flex flex-wrap items-end gap-3">
              <div className="min-w-56 flex-1">
                <Field label="Group name" required>
                  {(props) => (
                    <Input
                      {...props}
                      value={groupName}
                      onChange={(event) => setGroupName(event.target.value)}
                      placeholder="Extras"
                      required
                    />
                  )}
                </Field>
              </div>
              <Button type="submit" loading={state.busy}>
                Create
              </Button>
            </form>
          </CardContent>
        </Card>
      ) : null}

      <div className="mt-4 flex flex-col gap-4">
        <ResourceState loading={groups.loading} error={groups.error}>
          {list.length === 0 ? (
            <SurfaceNotice tone="info" title="No modifier groups">
              Create one above, then attach it to products in the product editor.
            </SurfaceNotice>
          ) : (
            list.map((group) => (
              <GroupCard
                key={group.id}
                group={group}
                editable={editable}
                onAdd={addOption}
                onRemove={removeOption}
                busy={state.busy}
              />
            ))
          )}
        </ResourceState>
      </div>
    </div>
  );
}

function GroupCard({
  group,
  editable,
  onAdd,
  onRemove,
  busy,
}: {
  group: ModifierGroup;
  editable: boolean;
  onAdd: (group: ModifierGroup, name: string, priceDelta: string) => Promise<void>;
  onRemove: (modifierId: string) => Promise<void>;
  busy: boolean;
}) {
  const [name, setName] = useState('');
  const [price, setPrice] = useState('0.0000');

  return (
    <Card>
      <CardHeader>
        <div className="flex flex-wrap items-center gap-2">
          <CardTitle>{group.name}</CardTitle>
          <Badge tone={group.isRequired ? 'info' : 'neutral'}>
            {group.isRequired ? 'required' : 'optional'}
          </Badge>
          <Badge tone="neutral">
            choose {group.minSelect}–{group.maxSelect}
          </Badge>
        </div>
        <CardDescription>{group.description ?? 'No description.'}</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        {group.modifiers.length === 0 ? (
          <p className="text-body-sm text-content-muted">No options yet.</p>
        ) : (
          <ul className="flex flex-col gap-1">
            {group.modifiers.map((modifier) => (
              <li
                key={modifier.id}
                className="flex items-center justify-between rounded-md border border-border-subtle px-3 py-2 text-body-sm"
              >
                <span>{modifier.name}</span>
                <span className="flex items-center gap-3 tabular-nums text-content-secondary">
                  {modifier.priceDelta === '0.0000' ? 'free' : `+${money(modifier.priceDelta)}`}
                  {editable ? (
                    <Button size="sm" variant="ghost" onClick={() => void onRemove(modifier.id)}>
                      Remove
                    </Button>
                  ) : null}
                </span>
              </li>
            ))}
          </ul>
        )}

        {editable ? (
          <form
            className="flex flex-wrap items-end gap-2"
            onSubmit={(event) => {
              event.preventDefault();
              if (!name.trim()) return;
              void onAdd(group, name.trim(), price).then(() => {
                setName('');
                setPrice('0.0000');
              });
            }}
          >
            <Input
              aria-label={`New option name for ${group.name}`}
              placeholder="Extra cheese"
              value={name}
              onChange={(event) => setName(event.target.value)}
              className="h-9 w-48"
            />
            <Input
              aria-label={`New option price for ${group.name}`}
              inputMode="decimal"
              value={price}
              onChange={(event) => setPrice(event.target.value)}
              className="h-9 w-28"
            />
            <Button type="submit" size="sm" loading={busy} disabled={!name.trim()}>
              Add option
            </Button>
          </form>
        ) : null}
      </CardContent>
    </Card>
  );
}

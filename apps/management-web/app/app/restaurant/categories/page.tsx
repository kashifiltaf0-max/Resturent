'use client';

import type { CategoryListResponse, Category } from '@restaurant-os/contracts';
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
import { Result } from '@/components/ui-bits';
import { useAuth } from '@/lib/auth-provider';
import { api, ApiError } from '@/lib/api';
import { useResource } from '@/lib/use-resource';

/** Category management (screen 7). */
export default function CategoriesPage() {
  const { restaurantId, loading } = useRestaurantContext();
  const { can } = useAuth();
  const categories = useResource(
    () => api.get<CategoryListResponse>(`/restaurants/${restaurantId}/categories`),
    [restaurantId],
  );

  const [name, setName] = useState('');
  const [state, setState] = useState<{ error?: string; notice?: string; busy: boolean }>({
    busy: false,
  });
  const [editing, setEditing] = useState<{ id: string; name: string } | null>(null);

  const editable = can('product.create');

  async function create(event: React.FormEvent) {
    event.preventDefault();
    setState({ busy: true });
    try {
      await api.post(`/restaurants/${restaurantId}/categories`, { name: name.trim() });
      setName('');
      await categories.reload();
      setState({ busy: false, notice: 'Category added.' });
    } catch (caught) {
      setState({
        busy: false,
        error: caught instanceof ApiError ? caught.message : 'Could not add.',
      });
    }
  }

  async function rename() {
    if (!editing) return;
    setState({ busy: true });
    try {
      await api.patch(`/categories/${editing.id}`, { name: editing.name.trim() });
      setEditing(null);
      await categories.reload();
      setState({ busy: false, notice: 'Category renamed.' });
    } catch (caught) {
      setState({
        busy: false,
        error: caught instanceof ApiError ? caught.message : 'Could not rename.',
      });
    }
  }

  async function archive(id: string) {
    setState({ busy: true });
    try {
      await api.delete(`/categories/${id}`);
      await categories.reload();
      setState({ busy: false, notice: 'Category archived.' });
    } catch (caught) {
      setState({
        busy: false,
        error: caught instanceof ApiError ? caught.message : 'Could not archive.',
      });
    }
  }

  if (!restaurantId && !loading) return <NoRestaurantNotice />;

  return (
    <div className="max-w-3xl">
      <PageHeader
        title="Categories"
        description="Sections of the menu. Every product is filed under exactly one."
      />

      <Result error={state.error} notice={state.notice} />

      {editable ? (
        <Card className="mt-4">
          <CardHeader>
            <CardTitle>Add a category</CardTitle>
            <CardDescription>Names must be unique on this restaurant.</CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={create} className="flex flex-wrap items-end gap-3">
              <div className="min-w-56 flex-1">
                <Field label="Name" required>
                  {(props) => (
                    <Input
                      {...props}
                      value={name}
                      onChange={(event) => setName(event.target.value)}
                      placeholder="Starters"
                      required
                    />
                  )}
                </Field>
              </div>
              <Button type="submit" loading={state.busy}>
                Add
              </Button>
            </form>
          </CardContent>
        </Card>
      ) : null}

      <div className="mt-4 flex flex-col gap-2">
        <ResourceState loading={categories.loading} error={categories.error}>
          {(categories.data?.data ?? []).length === 0 ? (
            <SurfaceNotice tone="info" title="No categories yet">
              Add one above, then create products inside it.
            </SurfaceNotice>
          ) : (
            (categories.data?.data ?? []).map((category: Category) => (
              <div
                key={category.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-border-subtle bg-surface-raised p-3"
              >
                {editing?.id === category.id ? (
                  <div className="flex flex-wrap items-center gap-2">
                    <Input
                      aria-label="Item name"
                      value={editing.name}
                      onChange={(event) => setEditing({ ...editing, name: event.target.value })}
                      className="h-9 w-56"
                    />
                    <Button size="sm" onClick={() => void rename()} loading={state.busy}>
                      Save
                    </Button>
                    <Button size="sm" variant="ghost" onClick={() => setEditing(null)}>
                      Cancel
                    </Button>
                  </div>
                ) : (
                  <div className="flex items-center gap-3">
                    <span className="text-body-sm font-medium">{category.name}</span>
                    <Badge tone="neutral">{category.productCount} products</Badge>
                    {category.isActive ? null : <Badge tone="warning">inactive</Badge>}
                  </div>
                )}

                {editable ? (
                  <div className="flex gap-2">
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() => setEditing({ id: category.id, name: category.name })}
                    >
                      Rename
                    </Button>
                    <Button size="sm" variant="ghost" onClick={() => void archive(category.id)}>
                      Archive
                    </Button>
                  </div>
                ) : null}
              </div>
            ))
          )}
        </ResourceState>
      </div>
    </div>
  );
}

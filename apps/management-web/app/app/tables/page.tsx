'use client';

import type { TableServiceResponse } from '@restaurant-os/contracts';
import { Badge, Button, buttonStyles, cn } from '@restaurant-os/ui';
import Link from 'next/link';
import { useState } from 'react';

import { PageHeader } from '@/components/app-shell';
import {
  NoRestaurantNotice,
  ResourceState,
  useRestaurantContext,
} from '@/components/restaurant-context';
import { EmptyState, Result, money } from '@/components/ui-bits';
import { useAuth } from '@/lib/auth-provider';
import { ApiError, api } from '@/lib/api';
import { useResource } from '@/lib/use-resource';

/**
 * Table service: who is sitting where, for how long, and what the table owes so far.
 *
 * Closing a session is the end of a visit: served orders become completed and the table frees up. It
 * is deliberately refused while anything is still with the kitchen — releasing a table whose food is
 * in the pan loses the order, and the guest is still sitting there.
 */
export default function TablesPage() {
  const { branchId, loading: contextLoading, error: contextError } = useRestaurantContext();
  const { can } = useAuth();
  const [state, setState] = useState<{ error?: string; notice?: string; busy?: string }>({});

  const tables = useResource<TableServiceResponse>(
    () => api.get<TableServiceResponse>(`/operations/branch/${branchId}/tables`),
    [branchId],
  );

  const canClose = can('session.close');

  async function close(sessionId: string, name: string) {
    setState({ busy: sessionId });
    try {
      await api.post(`/operations/sessions/${sessionId}/close`, {
        reason: 'Closed from table service',
      });
      await tables.reload();
      setState({ notice: `${name} closed and released.` });
    } catch (caught) {
      setState({
        error: caught instanceof ApiError ? caught.message : 'The table could not be closed.',
      });
    }
  }

  if (!can('order.read')) {
    return (
      <p className="text-body-sm text-content-muted">
        Your role cannot see the floor. Ask an administrator for the order.read permission.
      </p>
    );
  }
  if (!contextLoading && !branchId) return <NoRestaurantNotice />;

  const rows = tables.data?.data ?? [];

  return (
    <div>
      <PageHeader
        title="Tables"
        description="Seated time, running total and whether anything is ready to run."
        actions={
          <Link href="/app/operations" className={buttonStyles({ variant: 'ghost', size: 'sm' })}>
            Operations
          </Link>
        }
      />

      <Result error={state.error} notice={state.notice} />

      <div className="mt-6">
        <ResourceState
          loading={tables.loading || contextLoading}
          error={tables.error ?? contextError}
        >
          {rows.length === 0 ? (
            <EmptyState title="No tables yet">
              Add tables to this branch’s floor plan first.
            </EmptyState>
          ) : (
            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
              {rows.map((table) => {
                const occupied = table.status === 'occupied';
                return (
                  <article
                    key={table.tableId}
                    className={cn(
                      'rounded-lg border p-4',
                      table.hasReadyOrder
                        ? 'border-intent-success-border bg-intent-success-bg'
                        : occupied
                          ? 'border-border-default bg-surface-raised'
                          : 'border-dashed border-border-subtle',
                    )}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-body font-semibold">{table.name}</p>
                      <Badge tone={occupied ? 'brand' : 'neutral'}>{table.status}</Badge>
                    </div>
                    <p className="text-caption text-content-muted">
                      {table.area ? `${table.area} · ` : ''}
                      {table.seats} seats · {table.code}
                    </p>

                    {occupied ? (
                      <dl className="mt-3 flex flex-col gap-1 text-body-sm">
                        <div className="flex justify-between">
                          <dt className="text-content-muted">Seated</dt>
                          <dd className="tabular-nums">
                            {table.seatedMinutes === null ? '—' : `${table.seatedMinutes} min`}
                          </dd>
                        </div>
                        <div className="flex justify-between">
                          <dt className="text-content-muted">Orders</dt>
                          <dd className="tabular-nums">
                            {table.orders} ({table.activeOrders} open)
                          </dd>
                        </div>
                        <div className="flex justify-between">
                          <dt className="text-content-muted">Running total</dt>
                          <dd className="tabular-nums">
                            {money(table.runningTotal, tables.data?.currency ?? 'USD')}
                          </dd>
                        </div>
                      </dl>
                    ) : (
                      <p className="mt-3 text-body-sm text-content-muted">Available.</p>
                    )}

                    <div className="mt-3 flex items-center justify-between gap-2">
                      {table.hasReadyOrder ? <Badge tone="success">food ready</Badge> : <span />}
                      {occupied && canClose && table.sessionId ? (
                        <Button
                          size="sm"
                          variant="secondary"
                          loading={state.busy === table.sessionId}
                          onClick={() => void close(table.sessionId!, table.name)}
                        >
                          Close & release
                        </Button>
                      ) : null}
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </ResourceState>
      </div>
    </div>
  );
}

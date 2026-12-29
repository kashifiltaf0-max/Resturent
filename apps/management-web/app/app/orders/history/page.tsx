'use client';

import type { OrderHistoryResponse } from '@restaurant-os/contracts';
import { Badge, Button, buttonStyles } from '@restaurant-os/ui';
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
import { api } from '@/lib/api';
import { useResource } from '@/lib/use-resource';

const STATUSES = [
  { value: '', label: 'Any status' },
  { value: 'completed', label: 'Completed' },
  { value: 'served', label: 'Served' },
  { value: 'cancelled', label: 'Cancelled' },
  { value: 'ready', label: 'Ready' },
] as const;

/** Today, in the operator's timezone — `toISOString` would shift the range by the UTC offset. */
function today(offsetDays = 0): string {
  const date = new Date();
  date.setDate(date.getDate() + offsetDays);
  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60_000);
  return local.toISOString().slice(0, 10);
}

/**
 * Order history: what was sold, what it came to, what was cancelled.
 *
 * The range is inclusive of the whole `to` day, so an operator who asks for "today" gets the order
 * placed at 23:50 rather than an empty table that looks like a quiet night.
 */
export default function OrderHistoryPage() {
  const { branchId, loading: contextLoading, error: contextError } = useRestaurantContext();
  const { can } = useAuth();
  const [from, setFrom] = useState(today(-6));
  const [to, setTo] = useState(today());
  const [status, setStatus] = useState('');

  const history = useResource<OrderHistoryResponse>(() => {
    const params = new URLSearchParams({ limit: '200' });
    if (from) params.set('from', new Date(`${from}T00:00:00`).toISOString());
    if (to) params.set('to', new Date(`${to}T23:59:59.999`).toISOString());
    if (status) params.set('status', status);
    return api.get<OrderHistoryResponse>(`/operations/branch/${branchId}/history?${params}`);
  }, [branchId, from, to, status]);

  if (!can('order.read')) {
    return (
      <p className="text-body-sm text-content-muted">
        Your role cannot see order history. Ask an administrator for the order.read permission.
      </p>
    );
  }
  if (!contextLoading && !branchId) return <NoRestaurantNotice />;

  const rows = history.data?.data ?? [];
  const summary = history.data?.summary;

  return (
    <div>
      <PageHeader
        title="Order history"
        description="Everything placed in the range, with what it came to."
        actions={
          <Link href="/app/orders" className={buttonStyles({ variant: 'ghost', size: 'sm' })}>
            Live board
          </Link>
        }
      />

      <Result error={history.error ?? contextError ?? undefined} />

      <div className="mt-4 flex flex-wrap items-end gap-3">
        <label className="flex flex-col gap-1 text-caption text-content-muted">
          From
          <input
            type="date"
            value={from}
            onChange={(event) => setFrom(event.target.value)}
            className="h-9 rounded-md border border-border-default bg-surface-raised px-2 text-body-sm"
          />
        </label>
        <label className="flex flex-col gap-1 text-caption text-content-muted">
          To
          <input
            type="date"
            value={to}
            onChange={(event) => setTo(event.target.value)}
            className="h-9 rounded-md border border-border-default bg-surface-raised px-2 text-body-sm"
          />
        </label>
        <label className="flex flex-col gap-1 text-caption text-content-muted">
          Status
          <select
            value={status}
            onChange={(event) => setStatus(event.target.value)}
            className="h-9 rounded-md border border-border-default bg-surface-raised px-2 text-body-sm"
          >
            {STATUSES.map((entry) => (
              <option key={entry.value} value={entry.value}>
                {entry.label}
              </option>
            ))}
          </select>
        </label>
        <Button variant="secondary" size="sm" onClick={() => void history.reload()}>
          Apply
        </Button>
      </div>

      <div className="mt-3 flex flex-wrap gap-2">
        <Badge tone="neutral">{summary?.count ?? 0} orders</Badge>
        <Badge tone="success">{money(summary?.total ?? '0', rows[0]?.currency ?? 'USD')}</Badge>
        {(summary?.cancelled ?? 0) > 0 ? (
          <Badge tone="danger">{summary?.cancelled} cancelled</Badge>
        ) : null}
      </div>

      <div className="mt-6">
        <ResourceState
          loading={history.loading || contextLoading}
          error={history.error ?? contextError}
        >
          {rows.length === 0 ? (
            <EmptyState title="Nothing in this range">
              Widen the dates, or clear the status filter.
            </EmptyState>
          ) : (
            <div className="overflow-x-auto rounded-lg border border-border-subtle">
              <table className="w-full min-w-[720px] border-collapse text-body-sm">
                <thead className="bg-surface-sunken text-left text-caption text-content-muted">
                  <tr>
                    <th className="px-3 py-2 font-medium">Order</th>
                    <th className="px-3 py-2 font-medium">Placed</th>
                    <th className="px-3 py-2 font-medium">Table</th>
                    <th className="px-3 py-2 font-medium">Status</th>
                    <th className="px-3 py-2 text-right font-medium">Items</th>
                    <th className="px-3 py-2 text-right font-medium">Total</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((order) => (
                    <tr key={order.id} className="border-t border-border-subtle">
                      <td className="px-3 py-2">
                        <Link href={`/app/orders/${order.id}`} className="text-ember-600 underline">
                          #{order.orderNumber}
                        </Link>
                      </td>
                      <td className="px-3 py-2">
                        {new Date(order.placedAt).toLocaleString([], {
                          month: 'short',
                          day: 'numeric',
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </td>
                      <td className="px-3 py-2">{order.table.name}</td>
                      <td className="px-3 py-2">
                        <Badge tone={order.status === 'cancelled' ? 'danger' : 'neutral'}>
                          {order.status.replace('_', ' ')}
                        </Badge>
                      </td>
                      <td className="px-3 py-2 text-right tabular-nums">{order.items.length}</td>
                      <td className="px-3 py-2 text-right tabular-nums">
                        {money(order.total, order.currency)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </ResourceState>
      </div>
    </div>
  );
}

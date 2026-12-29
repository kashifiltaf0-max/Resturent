'use client';

import type { OrderStatus, StaffOrder, StaffOrderListResponse } from '@restaurant-os/contracts';
import { Badge, Button, buttonStyles, cn } from '@restaurant-os/ui';
import Link from 'next/link';
import { useEffect, useState } from 'react';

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

const ACTIVE: OrderStatus[] = ['placed', 'confirmed', 'preparing', 'ready'];
const FILTERS = [
  { value: 'active', label: 'Live' },
  { value: 'placed', label: 'New' },
  { value: 'preparing', label: 'In the kitchen' },
  { value: 'ready', label: 'Ready' },
  { value: 'served', label: 'Served' },
  { value: 'cancelled', label: 'Cancelled' },
] as const;

const NEXT: Partial<Record<OrderStatus, { to: OrderStatus; label: string }>> = {
  placed: { to: 'confirmed', label: 'Accept' },
  confirmed: { to: 'preparing', label: 'Start preparing' },
  preparing: { to: 'ready', label: 'Mark ready' },
  ready: { to: 'served', label: 'Mark served' },
  served: { to: 'completed', label: 'Complete' },
};

/**
 * The live order board.
 *
 * One branch, newest first, with the single next action on each ticket — a kitchen should never have
 * to choose from a dropdown of seven statuses to do the obvious thing. It refreshes itself every
 * 15 seconds so a screen left on the pass stays true without anyone touching it.
 */
export default function OrdersPage() {
  const { branchId, loading: contextLoading, error: contextError } = useRestaurantContext();
  const { can } = useAuth();

  const [filter, setFilter] = useState<(typeof FILTERS)[number]['value']>('active');
  const [state, setState] = useState<{ error?: string; notice?: string; busyId?: string }>({});
  /**
   * A clock that only advances when the board refreshes. Reading `Date.now()` while rendering would
   * make the render impure and change the output between two identical renders.
   */
  const [now, setNow] = useState<number | null>(null);

  const canRead = can('order.read');
  const canMove = can('order.update_status');
  const canCancel = can('order.cancel');

  const orders = useResource<StaffOrderListResponse>(
    () =>
      api.get<StaffOrderListResponse>(
        `/orders?branchId=${branchId}&limit=50${filter === 'active' || filter === 'served' ? '' : `&status=${filter}`}`,
      ),
    [branchId, filter],
  );

  useEffect(() => {
    if (!branchId) return;
    const tick = () => {
      setNow(Date.now());
      void orders.reload();
    };
    tick();
    const timer = window.setInterval(tick, 15_000);
    return () => window.clearInterval(timer);
  }, [branchId, orders]);

  if (!canRead) {
    return (
      <p className="text-body-sm text-content-muted">
        Your role cannot see orders. Ask an administrator for the order.read permission.
      </p>
    );
  }
  if (!contextLoading && !branchId) return <NoRestaurantNotice />;

  const rows = (orders.data?.data ?? []).filter((order) =>
    filter === 'active'
      ? ACTIVE.includes(order.status)
      : filter === 'served'
        ? order.status === 'served' || order.status === 'completed'
        : order.status === filter,
  );

  async function move(order: StaffOrder, to: OrderStatus, reason?: string) {
    setState({ busyId: order.id });
    try {
      await api.post(`/orders/${order.id}/status`, { status: to, reason: reason ?? null });
      await orders.reload();
      setState({ notice: `Order #${order.orderNumber} → ${to.replace('_', ' ')}` });
    } catch (caught) {
      setState({
        error: caught instanceof ApiError ? caught.message : 'The order could not be updated.',
      });
    }
  }

  return (
    <div>
      <PageHeader
        title="Orders"
        description="Live tickets from QR ordering. Changes reach the guest’s phone immediately."
        actions={
          <Button variant="secondary" size="sm" onClick={() => void orders.reload()}>
            Refresh
          </Button>
        }
      />

      <Result error={state.error ?? undefined} notice={state.notice} />

      <div className="mt-4 flex flex-wrap gap-2">
        {FILTERS.map((entry) => (
          <button
            key={entry.value}
            type="button"
            aria-pressed={filter === entry.value}
            onClick={() => setFilter(entry.value)}
            className={cn(
              'h-9 rounded-full border px-3 text-body-sm',
              filter === entry.value
                ? 'border-ember-600 bg-ember-600 text-content-on-brand'
                : 'border-border-default text-content-secondary',
            )}
          >
            {entry.label}
          </button>
        ))}
      </div>

      <div className="mt-6">
        <ResourceState
          loading={orders.loading || contextLoading}
          error={orders.error ?? contextError}
        >
          {rows.length === 0 ? (
            <EmptyState title="No orders here">
              New QR orders appear on this board automatically.
            </EmptyState>
          ) : (
            <ul className="flex flex-col gap-3">
              {rows.map((order) => {
                const next = NEXT[order.status];
                const placed = new Date(order.placedAt);
                const age =
                  now === null ? null : Math.max(0, Math.round((now - placed.getTime()) / 60_000));
                const clock = placed.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
                return (
                  <li
                    key={order.id}
                    className="flex flex-col gap-3 rounded-lg border border-border-subtle bg-surface-raised p-4 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-body font-semibold">#{order.orderNumber}</span>
                        <Badge tone={order.status === 'placed' ? 'info' : 'neutral'}>
                          {order.status.replace('_', ' ')}
                        </Badge>
                        <span className="text-caption text-content-muted">
                          {order.table.name}
                          {order.orderType === 'takeaway' ? ' · takeaway' : ''} ·{' '}
                          {age === null ? clock : `${age} min · ${clock}`}
                        </span>
                      </div>
                      <p className="mt-1 text-body-sm text-content-secondary">
                        {order.items.map((item) => `${item.quantity}× ${item.name}`).join(', ')}
                      </p>
                      {order.guestNotes ? (
                        <p className="mt-1 text-caption text-intent-warning-fg">
                          “{order.guestNotes}”
                        </p>
                      ) : null}
                    </div>

                    <div className="flex items-center gap-2 sm:shrink-0">
                      <span className="text-body-sm tabular-nums">
                        {money(order.total, order.currency)}
                      </span>
                      <Link
                        href={`/app/orders/${order.id}`}
                        className={buttonStyles({ variant: 'ghost', size: 'sm' })}
                      >
                        Open
                      </Link>
                      {next && canMove ? (
                        <Button
                          size="sm"
                          loading={state.busyId === order.id}
                          onClick={() => void move(order, next.to)}
                        >
                          {next.label}
                        </Button>
                      ) : null}
                      {canCancel && ACTIVE.includes(order.status) ? (
                        <CancelAction
                          disabled={state.busyId === order.id}
                          onCancel={(reason) => void move(order, 'cancelled', reason)}
                        />
                      ) : null}
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </ResourceState>
      </div>
    </div>
  );
}

/** Cancelling needs a written reason, so it is a two-step control rather than a button. */
function CancelAction({
  disabled,
  onCancel,
}: {
  disabled: boolean;
  onCancel: (reason: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState('');

  if (!open) {
    return (
      <Button variant="ghost" size="sm" disabled={disabled} onClick={() => setOpen(true)}>
        Cancel
      </Button>
    );
  }

  return (
    <span className="flex items-center gap-1">
      <input
        aria-label="Reason for cancelling"
        value={reason}
        onChange={(event) => setReason(event.target.value)}
        placeholder="Reason"
        className="h-8 w-32 rounded-sm border border-border-default bg-surface-raised px-2 text-body-sm"
      />
      <Button
        variant="danger"
        size="sm"
        disabled={disabled || reason.trim().length === 0}
        onClick={() => onCancel(reason.trim())}
      >
        Confirm
      </Button>
    </span>
  );
}

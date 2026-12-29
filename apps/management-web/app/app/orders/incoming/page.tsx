'use client';

import type { StaffOrder, StaffOrderListResponse } from '@restaurant-os/contracts';
import { Button, buttonStyles } from '@restaurant-os/ui';
import Link from 'next/link';
import { useState } from 'react';

import { PageHeader } from '@/components/app-shell';
import { AgeChip, ageMinutes, useOpsClock } from '@/components/ops-bits';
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
 * Incoming orders: the ones a guest has sent that nobody has accepted yet.
 *
 * Accepting is a promise, so the screen asks what the kitchen is promising before it says yes — and
 * it sends the version it saw as `If-Match`, which turns "two hosts accepted the same order" into one
 * acceptance and one clear conflict message instead of duplicate tickets.
 */
export default function IncomingOrdersPage() {
  const { branchId, loading: contextLoading, error: contextError } = useRestaurantContext();
  const { can } = useAuth();
  const [estimate, setEstimate] = useState<Record<string, string>>({});
  const [rejection, setRejection] = useState<Record<string, string>>({});
  const [state, setState] = useState<{ error?: string; notice?: string; busy?: string }>({});

  const canAccept = can('order.update_status');
  const canReject = can('order.cancel');

  const orders = useResource<StaffOrderListResponse>(
    () => api.get<StaffOrderListResponse>(`/orders?branchId=${branchId}&status=placed&limit=50`),
    [branchId],
  );
  const reload = orders.reload;
  const now = useOpsClock(reload, 15_000);

  async function accept(order: StaffOrder) {
    setState({ busy: order.id });
    try {
      const minutes = Number(estimate[order.id] ?? '');
      // The version the screen was rendered from travels as `version`, so a stale tap is a 409.
      await api.post(
        `/orders/${order.id}/accept?version=${order.version}`,
        Number.isFinite(minutes) && minutes > 0 ? { estimateMinutes: minutes } : {},
      );
      await reload();
      setState({ notice: `Order #${order.orderNumber} accepted and sent to the kitchen.` });
    } catch (caught) {
      setState({
        error: caught instanceof ApiError ? caught.message : 'The order could not be accepted.',
      });
    }
  }

  async function reject(order: StaffOrder) {
    setState({ busy: order.id });
    try {
      await api.post(`/orders/${order.id}/reject`, {
        reason: (rejection[order.id] ?? '').trim(),
        requestRefund: true,
      });
      await reload();
      setState({
        notice: `Order #${order.orderNumber} refused. The guest sees the reason and a refund is pending.`,
      });
    } catch (caught) {
      setState({
        error: caught instanceof ApiError ? caught.message : 'The order could not be refused.',
      });
    }
  }

  if (!can('order.read')) {
    return (
      <p className="text-body-sm text-content-muted">
        Your role cannot see orders. Ask an administrator for the order.read permission.
      </p>
    );
  }
  if (!contextLoading && !branchId) return <NoRestaurantNotice />;

  const rows = orders.data?.data ?? [];

  return (
    <div>
      <PageHeader
        title="Incoming orders"
        description="Placed by a guest, not yet accepted. Accept with a time you can keep, or refuse with a reason."
        actions={
          <Link href="/app/operations" className={buttonStyles({ variant: 'ghost', size: 'sm' })}>
            Operations
          </Link>
        }
      />

      <Result error={state.error} notice={state.notice} />

      <div className="mt-6">
        <ResourceState
          loading={orders.loading || contextLoading}
          error={orders.error ?? contextError}
        >
          {rows.length === 0 ? (
            <EmptyState title="Nothing waiting">
              Every order has been accepted or refused. New ones arrive here automatically.
            </EmptyState>
          ) : (
            <ul className="flex flex-col gap-3">
              {rows.map((order) => (
                <li
                  key={order.id}
                  className="rounded-lg border border-border-subtle bg-surface-raised p-4"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <p className="text-body font-semibold">
                        #{order.orderNumber} · {order.table.name}
                        {order.orderType === 'takeaway' ? ' · takeaway' : ''}
                      </p>
                      <p className="text-caption text-content-muted">
                        {new Date(order.placedAt).toLocaleTimeString([], {
                          hour: '2-digit',
                          minute: '2-digit',
                        })}{' '}
                        · {order.items.reduce((count, item) => count + item.quantity, 0)} items
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <AgeChip minutes={ageMinutes(order.placedAt, now)} />
                      <span className="text-body-sm tabular-nums">
                        {money(order.total, order.currency)}
                      </span>
                      <Link
                        href={`/app/orders/${order.id}`}
                        className={buttonStyles({ variant: 'ghost', size: 'sm' })}
                      >
                        Open
                      </Link>
                    </div>
                  </div>

                  <p className="mt-2 text-body-sm text-content-secondary">
                    {order.items.map((item) => `${item.quantity}× ${item.name}`).join(', ')}
                  </p>
                  {order.guestNotes ? (
                    <p className="mt-1 text-caption text-intent-warning-fg">
                      Guest note: “{order.guestNotes}”
                    </p>
                  ) : null}

                  <div className="mt-3 flex flex-col gap-2 border-t border-border-subtle pt-3 sm:flex-row sm:items-end">
                    {canAccept ? (
                      <div className="flex items-end gap-2">
                        <label className="flex flex-col gap-1 text-caption text-content-muted">
                          Promise (minutes)
                          <input
                            inputMode="numeric"
                            value={estimate[order.id] ?? ''}
                            onChange={(event) =>
                              setEstimate((current) => ({
                                ...current,
                                [order.id]: event.target.value,
                              }))
                            }
                            placeholder="station default"
                            className="h-9 w-36 rounded-md border border-border-default bg-surface-raised px-2 text-body-sm"
                          />
                        </label>
                        <Button
                          size="sm"
                          loading={state.busy === order.id}
                          onClick={() => void accept(order)}
                        >
                          Accept & send to kitchen
                        </Button>
                      </div>
                    ) : null}

                    {canReject ? (
                      <div className="flex items-end gap-2 sm:ml-auto">
                        <label className="flex flex-col gap-1 text-caption text-content-muted">
                          Refusal reason
                          <input
                            value={rejection[order.id] ?? ''}
                            onChange={(event) =>
                              setRejection((current) => ({
                                ...current,
                                [order.id]: event.target.value,
                              }))
                            }
                            placeholder="e.g. the grill is out of gas"
                            className="h-9 w-64 rounded-md border border-border-default bg-surface-raised px-2 text-body-sm"
                          />
                        </label>
                        <Button
                          size="sm"
                          variant="danger"
                          disabled={(rejection[order.id] ?? '').trim().length < 3}
                          loading={state.busy === order.id}
                          onClick={() => void reject(order)}
                        >
                          Refuse & refund
                        </Button>
                      </div>
                    ) : null}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </ResourceState>
      </div>
    </div>
  );
}

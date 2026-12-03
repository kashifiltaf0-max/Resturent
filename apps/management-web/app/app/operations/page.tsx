'use client';

import type { OperationsBoard, OperationsEvent } from '@restaurant-os/contracts';
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  buttonStyles,
} from '@restaurant-os/ui';
import Link from 'next/link';
import { useEffect, useState } from 'react';

import { PageHeader } from '@/components/app-shell';
import { AgeChip, SeverityBadge, StatTile, ageMinutes, useOpsClock } from '@/components/ops-bits';
import {
  NoRestaurantNotice,
  ResourceState,
  useRestaurantContext,
} from '@/components/restaurant-context';
import { EmptyState, Result, money } from '@/components/ui-bits';
import { useAuth } from '@/lib/auth-provider';
import { api } from '@/lib/api';
import { useResource } from '@/lib/use-resource';

/**
 * The operations dashboard: what is happening in this branch, right now.
 *
 * The page answers three questions in the order a manager asks them: how busy are we (tiles), what
 * needs me (the attention queue, worst first), and what is on the pass (the live orders). It also
 * listens to the branch stream, so a new order lands without anyone pressing Refresh — and falls
 * back to a slow poll if the stream drops, because a silent dashboard is worse than a lagging one.
 */
export default function OperationsPage() {
  const { branchId, loading: contextLoading, error: contextError } = useRestaurantContext();
  const { can } = useAuth();
  const [live, setLive] = useState<'connecting' | 'live' | 'offline'>('connecting');

  const board = useResource<OperationsBoard>(
    () => api.get<OperationsBoard>(`/operations/branch/${branchId}/board`),
    [branchId],
  );
  const reload = board.reload;
  const now = useOpsClock(reload, 20_000);

  useEffect(() => {
    if (!branchId) return;
    const reloadBoard = () => void reload();
    const source = new EventSource(`/api/v1/operations/branch/${branchId}/stream`);
    source.onopen = () => setLive('live');
    const handler = (event: MessageEvent<string>) => {
      const frame = JSON.parse(event.data) as OperationsEvent;
      if (frame.type !== 'snapshot') reloadBoard();
    };
    for (const name of [
      'snapshot',
      'order.placed',
      'order.updated',
      'ticket.updated',
      'refund.updated',
    ]) {
      source.addEventListener(name, handler as EventListener);
    }
    source.onerror = () => setLive('offline');
    return () => source.close();
  }, [branchId, reload]);

  if (!can('order.read')) {
    return (
      <p className="text-body-sm text-content-muted">
        Your role cannot see operations. Ask an administrator for the order.read permission.
      </p>
    );
  }
  if (!contextLoading && !branchId) return <NoRestaurantNotice />;

  const data = board.data;

  return (
    <div>
      <PageHeader
        title="Operations"
        description="Live service at a glance: what is waiting, what is late, and what needs a decision."
        actions={
          <div className="flex items-center gap-2">
            <Badge tone={live === 'live' ? 'success' : live === 'offline' ? 'danger' : 'neutral'}>
              {live === 'live' ? 'Live' : live === 'offline' ? 'Polling' : 'Connecting'}
            </Badge>
            <Button variant="secondary" size="sm" onClick={() => void board.reload()}>
              Refresh
            </Button>
          </div>
        }
      />

      <ResourceState loading={board.loading || contextLoading} error={board.error ?? contextError}>
        {data ? (
          <>
            <div className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
              <StatTile
                label="Awaiting acceptance"
                value={data.summary.awaitingAcceptance}
                tone={data.summary.awaitingAcceptance > 0 ? 'warning' : 'neutral'}
                hint="Placed by a guest, not yet accepted"
              />
              <StatTile
                label="In the kitchen"
                value={data.summary.inProgress}
                hint="Confirmed or cooking"
              />
              <StatTile
                label="Ready to serve"
                value={data.summary.readyToServe}
                tone={data.summary.readyToServe > 0 ? 'success' : 'neutral'}
              />
              <StatTile
                label="Late tickets"
                value={data.summary.lateTickets}
                tone={data.summary.lateTickets > 0 ? 'danger' : 'neutral'}
                hint="Past the estimate the guest was given"
              />
              <StatTile label="Served today" value={data.summary.servedToday} />
              <StatTile
                label="Cancelled today"
                value={data.summary.cancelledToday}
                tone={data.summary.cancelledToday > 0 ? 'warning' : 'neutral'}
              />
              <StatTile
                label="Average prep"
                value={
                  data.summary.averagePrepMinutes ? `${data.summary.averagePrepMinutes} min` : '—'
                }
                hint="Placed to ready, today"
              />
              <StatTile
                label="Sales today"
                value={money(data.summary.salesToday, data.summary.currency)}
                hint="Excludes cancelled orders"
              />
            </div>

            <div className="mt-6 grid gap-4 lg:grid-cols-3">
              <Card className="lg:col-span-1">
                <CardHeader>
                  <CardTitle>Needs you</CardTitle>
                </CardHeader>
                <CardContent>
                  {data.attention.length === 0 ? (
                    <p className="text-body-sm text-content-muted">
                      Nothing is waiting on a human. Enjoy it.
                    </p>
                  ) : (
                    <ul className="flex flex-col gap-2">
                      {data.attention.slice(0, 12).map((item) => (
                        <li
                          key={`${item.kind}-${item.orderId ?? item.refundId ?? item.message}`}
                          className="rounded-md border border-border-subtle p-3"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <SeverityBadge severity={item.severity} />
                            <span className="text-caption tabular-nums text-content-muted">
                              {item.ageMinutes} min
                            </span>
                          </div>
                          <p className="mt-1 text-body-sm">{item.message}</p>
                          {item.orderId ? (
                            <Link
                              href={`/app/orders/${item.orderId}`}
                              className="mt-1 inline-block text-caption text-ember-600 underline"
                            >
                              Open order
                            </Link>
                          ) : null}
                        </li>
                      ))}
                    </ul>
                  )}
                </CardContent>
              </Card>

              <Card className="lg:col-span-2">
                <CardHeader>
                  <CardTitle>On the pass</CardTitle>
                </CardHeader>
                <CardContent>
                  {data.orders.length === 0 ? (
                    <EmptyState title="No live orders">
                      Orders appear here the moment a guest submits them.
                    </EmptyState>
                  ) : (
                    <ul className="flex flex-col gap-2">
                      {data.orders.map((order) => (
                        <li
                          key={order.id}
                          className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-border-subtle px-3 py-2"
                        >
                          <div className="min-w-0">
                            <p className="text-body-sm font-medium">
                              #{order.orderNumber} · {order.table.name}
                              {order.priority > 0 ? (
                                <Badge tone="warning" className="ml-2">
                                  {order.priority === 2 ? 'VIP' : 'Rush'}
                                </Badge>
                              ) : null}
                            </p>
                            <p className="text-caption text-content-muted">
                              {order.items
                                .map((item) => `${item.quantity}× ${item.name}`)
                                .join(', ')}
                            </p>
                          </div>
                          <div className="flex items-center gap-2">
                            <AgeChip
                              minutes={ageMinutes(order.placedAt, now)}
                              estimate={order.estimatedPrepMinutes ?? undefined}
                            />
                            <Badge tone={order.status === 'ready' ? 'success' : 'info'}>
                              {order.status.replace('_', ' ')}
                            </Badge>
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
                        </li>
                      ))}
                    </ul>
                  )}
                  <div className="mt-4 flex flex-wrap gap-2">
                    <Link
                      href="/app/orders/incoming"
                      className={buttonStyles({ variant: 'secondary', size: 'sm' })}
                    >
                      Incoming orders
                    </Link>
                    <Link
                      href="/app/kitchen"
                      className={buttonStyles({ variant: 'secondary', size: 'sm' })}
                    >
                      Kitchen board
                    </Link>
                    <Link
                      href="/app/preparation"
                      className={buttonStyles({ variant: 'secondary', size: 'sm' })}
                    >
                      Prep times
                    </Link>
                    <Link
                      href="/app/tables"
                      className={buttonStyles({ variant: 'secondary', size: 'sm' })}
                    >
                      Tables
                    </Link>
                    <Link
                      href="/app/exceptions"
                      className={buttonStyles({ variant: 'secondary', size: 'sm' })}
                    >
                      Refunds & cancellations
                    </Link>
                  </div>
                </CardContent>
              </Card>
            </div>
          </>
        ) : null}
      </ResourceState>
      <Result />
    </div>
  );
}

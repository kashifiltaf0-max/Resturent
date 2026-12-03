'use client';

import type {
  KitchenBoardResponse,
  KitchenTicket,
  OperationsEvent,
} from '@restaurant-os/contracts';
import { Badge, Button, buttonStyles, cn } from '@restaurant-os/ui';
import Link from 'next/link';
import { useEffect, useState } from 'react';

import { PageHeader } from '@/components/app-shell';
import { AgeChip, ageMinutes, latenessTone, useOpsClock } from '@/components/ops-bits';
import {
  NoRestaurantNotice,
  ResourceState,
  useRestaurantContext,
} from '@/components/restaurant-context';
import { EmptyState, Result } from '@/components/ui-bits';
import { useAuth } from '@/lib/auth-provider';
import { ApiError, api } from '@/lib/api';
import { useResource } from '@/lib/use-resource';

/**
 * The kitchen board.
 *
 * One column per station, oldest first except that rush and VIP jump the queue — the order a ticket
 * appears in is the order to cook it in. Each card carries exactly one obvious action, because a cook
 * wearing gloves is not going to pick from a menu. Lateness is colour, and the number is how long it
 * has actually been, not how long is left.
 *
 * The board never edits an order status. It bumps tickets; the server derives the order from them.
 */
export default function KitchenPage() {
  const { branchId, loading: contextLoading, error: contextError } = useRestaurantContext();
  const { can } = useAuth();
  const [stationId, setStationId] = useState<string>('');
  const [state, setState] = useState<{ error?: string; notice?: string; busy?: string }>({});

  const canRead = can('kitchen.read');
  const canBump = can('kitchen.manage');

  const board = useResource<KitchenBoardResponse>(
    () =>
      api.get<KitchenBoardResponse>(
        `/operations/kitchen/board?branchId=${branchId}&includeReady=true${stationId ? `&stationId=${stationId}` : ''}`,
      ),
    [branchId, stationId],
  );
  const reload = board.reload;
  const now = useOpsClock(reload, 10_000);

  useEffect(() => {
    if (!branchId) return;
    const source = new EventSource(`/api/v1/operations/branch/${branchId}/stream`);
    const handler = (event: MessageEvent<string>) => {
      const frame = JSON.parse(event.data) as OperationsEvent;
      if (frame.type !== 'snapshot' && frame.type !== 'refund.updated') void reload();
    };
    for (const name of ['snapshot', 'order.placed', 'order.updated', 'ticket.updated']) {
      source.addEventListener(name, handler as EventListener);
    }
    return () => source.close();
  }, [branchId, reload]);

  async function bump(ticket: KitchenTicket, action: 'start' | 'ready' | 'recall') {
    setState({ busy: `${ticket.id}:${action}` });
    try {
      await api.post(`/operations/tickets/${ticket.id}/${action}`, {});
      await reload();
      setState({
        notice: `#${ticket.orderNumber} at ${ticket.stationName} → ${
          action === 'start' ? 'started' : action === 'ready' ? 'ready' : 'recalled'
        }`,
      });
    } catch (caught) {
      setState({
        error: caught instanceof ApiError ? caught.message : 'The ticket could not be updated.',
      });
    }
  }

  if (!canRead) {
    return (
      <p className="text-body-sm text-content-muted">
        Your role cannot see the kitchen board. Ask for the kitchen.read permission.
      </p>
    );
  }
  if (!contextLoading && !branchId) return <NoRestaurantNotice />;

  const stations = (board.data?.stations ?? []).filter((station) => station.isActive);
  const tickets = board.data?.tickets ?? [];
  const columns = stationId ? stations.filter((station) => station.id === stationId) : stations;

  return (
    <div>
      <PageHeader
        title="Kitchen board"
        description="Every open ticket, by station. Oldest first, rush and VIP ahead of the queue."
        actions={
          <Button variant="secondary" size="sm" onClick={() => void board.reload()}>
            Refresh
          </Button>
        }
      />

      <Result error={state.error} notice={state.notice} />

      <div className="mt-4 flex flex-wrap gap-2">
        <button
          type="button"
          aria-pressed={stationId === ''}
          onClick={() => setStationId('')}
          className={cn(
            'h-9 rounded-full border px-3 text-body-sm',
            stationId === ''
              ? 'border-ember-600 bg-ember-600 text-content-on-brand'
              : 'border-border-default text-content-secondary',
          )}
        >
          All stations
        </button>
        {stations.map((station) => (
          <button
            key={station.id}
            type="button"
            aria-pressed={stationId === station.id}
            onClick={() => setStationId(station.id)}
            className={cn(
              'h-9 rounded-full border px-3 text-body-sm',
              stationId === station.id
                ? 'border-ember-600 bg-ember-600 text-content-on-brand'
                : 'border-border-default text-content-secondary',
            )}
          >
            {station.name}
            <span className="ml-1 text-caption">{station.openTickets}</span>
          </button>
        ))}
        <Link href="/app/preparation" className={buttonStyles({ variant: 'ghost', size: 'sm' })}>
          Prep times
        </Link>
      </div>

      <ResourceState loading={board.loading || contextLoading} error={board.error ?? contextError}>
        {tickets.length === 0 ? (
          <div className="mt-6">
            <EmptyState title="Nothing on the pass">
              Tickets appear the moment an order is accepted, and disappear when the station is
              done.
            </EmptyState>
          </div>
        ) : (
          <div className="mt-6 grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {columns.map((station) => {
              const column = tickets.filter((ticket) => ticket.stationId === station.id);
              return (
                <section
                  key={station.id}
                  className="rounded-lg border border-border-subtle bg-surface-sunken"
                >
                  <header className="flex items-center justify-between border-b border-border-subtle px-3 py-2">
                    <h2 className="text-body-sm font-semibold">{station.name}</h2>
                    <span className="text-caption text-content-muted">
                      {column.length} open · {station.kind}
                    </span>
                  </header>
                  <div className="flex flex-col gap-2 p-2">
                    {column.length === 0 ? (
                      <p className="px-2 py-4 text-caption text-content-muted">Clear.</p>
                    ) : (
                      column.map((ticket) => {
                        const minutes = ageMinutes(ticket.startedAt ?? ticket.createdAt, now);
                        const tone = latenessTone(minutes, ticket.estimateMinutes);
                        const busy = state.busy?.startsWith(ticket.id);
                        return (
                          <article
                            key={ticket.id}
                            className={cn(
                              'rounded-md border bg-surface-raised p-3',
                              tone === 'danger'
                                ? 'border-intent-danger-border'
                                : tone === 'warning'
                                  ? 'border-intent-warning-border'
                                  : 'border-border-subtle',
                            )}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <p className="text-body-sm font-semibold">
                                #{ticket.orderNumber} · {ticket.tableName}
                              </p>
                              <AgeChip minutes={minutes} estimate={ticket.estimateMinutes} />
                            </div>
                            <ul className="mt-2 flex flex-col gap-1">
                              {ticket.items.map((item) => (
                                <li key={item.orderItemId} className="text-body-sm">
                                  <span className="font-medium">{item.quantity} ×</span> {item.name}
                                  {item.variantName ? (
                                    <span className="text-content-muted">
                                      {' '}
                                      · {item.variantName}
                                    </span>
                                  ) : null}
                                  {item.modifiers.length > 0 ? (
                                    <span className="block text-caption text-content-secondary">
                                      {item.modifiers.join(', ')}
                                    </span>
                                  ) : null}
                                  {item.notes ? (
                                    <span className="block text-caption text-intent-warning-fg">
                                      “{item.notes}”
                                    </span>
                                  ) : null}
                                </li>
                              ))}
                            </ul>
                            <div className="mt-2 flex items-center justify-between gap-2">
                              <div className="flex items-center gap-1">
                                {ticket.priority > 0 ? (
                                  <Badge tone="warning">
                                    {ticket.priority === 2 ? 'VIP' : 'Rush'}
                                  </Badge>
                                ) : null}
                                {ticket.status === 'ready' ? (
                                  <Badge tone="success">ready</Badge>
                                ) : null}
                                {ticket.recallCount > 0 ? (
                                  <Badge tone="danger">recalled ×{ticket.recallCount}</Badge>
                                ) : null}
                              </div>
                              <div className="flex gap-1">
                                {canBump && ticket.status === 'queued' ? (
                                  <Button
                                    size="sm"
                                    loading={busy}
                                    onClick={() => void bump(ticket, 'start')}
                                  >
                                    Start
                                  </Button>
                                ) : null}
                                {canBump && ticket.status === 'in_progress' ? (
                                  <Button
                                    size="sm"
                                    loading={busy}
                                    onClick={() => void bump(ticket, 'ready')}
                                  >
                                    Ready
                                  </Button>
                                ) : null}
                                {canBump && ticket.status === 'ready' ? (
                                  <Button
                                    size="sm"
                                    variant="secondary"
                                    loading={busy}
                                    onClick={() => void bump(ticket, 'recall')}
                                  >
                                    Recall
                                  </Button>
                                ) : null}
                                <Link
                                  href={`/app/orders/${ticket.orderId}`}
                                  className={buttonStyles({ variant: 'ghost', size: 'sm' })}
                                >
                                  Order
                                </Link>
                              </div>
                            </div>
                          </article>
                        );
                      })
                    )}
                  </div>
                </section>
              );
            })}
          </div>
        )}
      </ResourceState>
    </div>
  );
}

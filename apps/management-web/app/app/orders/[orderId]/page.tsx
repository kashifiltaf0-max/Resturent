'use client';

import type { OrderStatus, StaffOrder } from '@restaurant-os/contracts';
import { Badge, Button, Card, CardContent, CardHeader, CardTitle } from '@restaurant-os/ui';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useState } from 'react';

import { PageHeader } from '@/components/app-shell';
import { ResourceState } from '@/components/restaurant-context';
import { Result, money } from '@/components/ui-bits';
import { useAuth } from '@/lib/auth-provider';
import { ApiError, api } from '@/lib/api';
import { useResource } from '@/lib/use-resource';

const NEXT: Partial<Record<OrderStatus, { to: OrderStatus; label: string }>> = {
  placed: { to: 'confirmed', label: 'Accept order' },
  confirmed: { to: 'preparing', label: 'Start preparing' },
  preparing: { to: 'ready', label: 'Mark ready' },
  ready: { to: 'served', label: 'Mark served' },
  served: { to: 'completed', label: 'Complete' },
};

/** One order in full: what was ordered, what it costs, and every move it has made. */
export default function OrderDetailPage() {
  const params = useParams<{ orderId: string }>();
  const { can } = useAuth();
  const [state, setState] = useState<{ error?: string; notice?: string; busy: boolean }>({
    busy: false,
  });
  const [reason, setReason] = useState('');

  const order = useResource<StaffOrder>(
    () => api.get<StaffOrder>(`/orders/${params.orderId}`),
    [params.orderId],
  );

  async function move(to: OrderStatus) {
    setState({ busy: true });
    try {
      await api.post(`/orders/${params.orderId}/status`, {
        status: to,
        reason: to === 'cancelled' ? reason.trim() : null,
      });
      await order.reload();
      setState({ busy: false, notice: `Order moved to ${to.replace('_', ' ')}.` });
    } catch (caught) {
      setState({
        busy: false,
        error: caught instanceof ApiError ? caught.message : 'The order could not be updated.',
      });
    }
  }

  const data = order.data;
  const next = data ? NEXT[data.status] : undefined;
  const finished = data?.status === 'cancelled' || data?.status === 'completed';

  return (
    <div>
      <PageHeader
        title={data ? `Order #${data.orderNumber}` : 'Order'}
        description={data ? `${data.table.name} · ${data.branch.name}` : undefined}
        actions={
          <Link href="/app/orders" className="text-body-sm text-ember-600 underline">
            Back to the board
          </Link>
        }
      />

      <Result error={state.error} notice={state.notice} />

      <ResourceState loading={order.loading} error={order.error}>
        {data ? (
          <div className="mt-4 grid gap-4 lg:grid-cols-3">
            <Card className="lg:col-span-2">
              <CardHeader>
                <CardTitle>Items</CardTitle>
              </CardHeader>
              <CardContent>
                <ul className="flex flex-col gap-3">
                  {data.items.map((item) => (
                    <li key={item.id} className="flex justify-between gap-3">
                      <div>
                        <p className="text-body-sm font-medium">
                          {item.quantity} × {item.name}
                          {item.variantName ? ` · ${item.variantName}` : ''}
                        </p>
                        {item.modifiers.length > 0 ? (
                          <p className="text-caption text-content-muted">
                            {item.modifiers.map((modifier) => modifier.name).join(', ')}
                          </p>
                        ) : null}
                        {item.notes ? (
                          <p className="text-caption text-intent-warning-fg">“{item.notes}”</p>
                        ) : null}
                      </div>
                      <span className="text-body-sm tabular-nums">
                        {money(item.lineTotal, data.currency)}
                      </span>
                    </li>
                  ))}
                </ul>

                <dl className="mt-4 flex flex-col gap-1 border-t border-border-subtle pt-3 text-body-sm">
                  <Row label="Subtotal" value={money(data.subtotal, data.currency)} />
                  <Row label="Service charge" value={money(data.serviceCharge, data.currency)} />
                  <Row label="Tax" value={money(data.tax, data.currency)} />
                  <Row label="Total" value={money(data.total, data.currency)} emphasis />
                </dl>

                {data.guestNotes ? (
                  <p className="mt-3 rounded-md bg-surface-sunken px-3 py-2 text-body-sm">
                    Guest note: “{data.guestNotes}”
                  </p>
                ) : null}
              </CardContent>
            </Card>

            <div className="flex flex-col gap-4">
              <Card>
                <CardHeader>
                  <CardTitle>Status</CardTitle>
                </CardHeader>
                <CardContent>
                  <Badge tone={data.status === 'cancelled' ? 'danger' : 'brand'}>
                    {data.status.replace('_', ' ')}
                  </Badge>
                  <ol className="mt-3 flex flex-col gap-2">
                    {data.timeline.map((entry) => (
                      <li key={`${entry.status}-${entry.at}`} className="text-body-sm">
                        <span className="font-medium">{entry.status.replace('_', ' ')}</span>
                        <span className="ml-2 text-caption text-content-muted">
                          {new Date(entry.at).toLocaleTimeString()}
                        </span>
                        {entry.reason ? (
                          <span className="block text-caption text-content-muted">
                            {entry.reason}
                          </span>
                        ) : null}
                      </li>
                    ))}
                  </ol>
                </CardContent>
              </Card>

              {!finished && can('order.update_status') ? (
                <Card>
                  <CardHeader>
                    <CardTitle>Actions</CardTitle>
                  </CardHeader>
                  <CardContent>
                    <div className="flex flex-col gap-2">
                      {next ? (
                        <Button loading={state.busy} onClick={() => void move(next.to)}>
                          {next.label}
                        </Button>
                      ) : null}
                      {can('order.cancel') && data.status !== 'served' ? (
                        <>
                          <input
                            aria-label="Reason for cancelling"
                            value={reason}
                            onChange={(event) => setReason(event.target.value)}
                            placeholder="Reason for cancelling"
                            className="h-9 rounded-md border border-border-default bg-surface-raised px-2 text-body-sm"
                          />
                          <Button
                            variant="danger"
                            disabled={state.busy || reason.trim().length === 0}
                            onClick={() => void move('cancelled')}
                          >
                            Cancel order
                          </Button>
                          <p className="text-caption text-content-muted">
                            Cancelling is recorded against your account and shown to the guest.
                          </p>
                        </>
                      ) : null}
                    </div>
                  </CardContent>
                </Card>
              ) : null}
            </div>
          </div>
        ) : null}
      </ResourceState>
    </div>
  );
}

function Row({ label, value, emphasis }: { label: string; value: string; emphasis?: boolean }) {
  return (
    <div className="flex justify-between gap-3">
      <dt className={emphasis ? 'font-semibold' : 'text-content-muted'}>{label}</dt>
      <dd className={emphasis ? 'font-semibold tabular-nums' : 'tabular-nums'}>{value}</dd>
    </div>
  );
}

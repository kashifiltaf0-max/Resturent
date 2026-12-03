'use client';

import type { OrderOperationsDetail, OrderStatus } from '@restaurant-os/contracts';
import { Badge, Button, Card, CardContent, CardHeader, CardTitle } from '@restaurant-os/ui';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useState } from 'react';

import { PageHeader } from '@/components/app-shell';
import { AgeChip, ageMinutes, useOpsClock } from '@/components/ops-bits';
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
  const [estimate, setEstimate] = useState('');
  const [refundAmount, setRefundAmount] = useState('');
  const [refundReason, setRefundReason] = useState('');

  const order = useResource<OrderOperationsDetail>(
    () => api.get<OrderOperationsDetail>(`/operations/orders/${params.orderId}/detail`),
    [params.orderId],
  );
  const now = useOpsClock(order.reload, 20_000);

  async function run(action: () => Promise<unknown>, notice: string) {
    setState({ busy: true });
    try {
      await action();
      await order.reload();
      setState({ busy: false, notice });
    } catch (caught) {
      setState({
        busy: false,
        error: caught instanceof ApiError ? caught.message : 'That did not work.',
      });
    }
  }

  const move = (to: OrderStatus) =>
    run(
      () =>
        api.post(`/orders/${params.orderId}/status`, {
          status: to,
          reason: to === 'cancelled' ? reason.trim() : null,
        }),
      `Order moved to ${to.replace('_', ' ')}.`,
    );

  const accept = () => {
    const minutes = Number(estimate);
    return run(
      () =>
        api.post(
          `/orders/${params.orderId}/accept?version=${order.data?.version ?? 0}`,
          Number.isFinite(minutes) && minutes > 0 ? { estimateMinutes: minutes } : {},
        ),
      'Accepted: the kitchen has the tickets.',
    );
  };

  const reject = () =>
    run(
      () =>
        api.post(`/orders/${params.orderId}/reject`, {
          reason: reason.trim(),
          requestRefund: true,
        }),
      'Refused with a reason the guest can read, and a refund requested.',
    );

  const prioritise = (priority: number) =>
    run(
      () =>
        api.post(`/orders/${params.orderId}/priority`, {
          priority,
          reason: reason.trim() || null,
        }),
      priority === 0 ? 'Priority cleared.' : priority === 2 ? 'Marked VIP.' : 'Marked rush.',
    );

  const bump = (ticketId: string, action: 'start' | 'ready' | 'recall') =>
    run(() => api.post(`/operations/tickets/${ticketId}/${action}`, {}), `Ticket ${action}.`);

  const requestRefund = () =>
    run(
      () =>
        api.post(`/orders/${params.orderId}/refunds`, {
          ...(refundAmount.trim() ? { amount: refundAmount.trim() } : {}),
          reason: refundReason.trim(),
        }),
      'Refund requested: a manager has to approve it.',
    );

  const data = order.data;
  const next = data ? NEXT[data.status] : undefined;
  const finished = data?.status === 'cancelled' || data?.status === 'completed';
  const awaitingAcceptance = data?.status === 'placed';
  const canEdit = data ? ['placed', 'confirmed', 'preparing'].includes(data.status) : false;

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

              {!finished ? (
                <Card>
                  <CardHeader>
                    <CardTitle>Actions</CardTitle>
                  </CardHeader>
                  <CardContent>
                    <div className="flex flex-col gap-2">
                      {awaitingAcceptance && can('order.update_status') ? (
                        <>
                          <label className="flex flex-col gap-1 text-caption text-content-muted">
                            Promise (minutes, blank = station default)
                            <input
                              inputMode="numeric"
                              value={estimate}
                              onChange={(event) => setEstimate(event.target.value)}
                              className="h-9 rounded-md border border-border-default bg-surface-raised px-2 text-body-sm"
                            />
                          </label>
                          <Button loading={state.busy} onClick={() => void accept()}>
                            Accept &amp; send to kitchen
                          </Button>
                        </>
                      ) : null}

                      {canEdit && can('order.update_status') ? (
                        <div className="flex flex-wrap gap-1">
                          {[
                            { value: 0, label: 'Normal' },
                            { value: 1, label: 'Rush' },
                            { value: 2, label: 'VIP' },
                          ].map((entry) => (
                            <Button
                              key={entry.value}
                              size="sm"
                              variant={data.priority === entry.value ? 'primary' : 'secondary'}
                              loading={state.busy}
                              onClick={() => void prioritise(entry.value)}
                            >
                              {entry.label}
                            </Button>
                          ))}
                        </div>
                      ) : null}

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

                      {awaitingAcceptance && can('order.cancel') ? (
                        <Button
                          variant="danger"
                          disabled={state.busy || reason.trim().length < 3}
                          onClick={() => void reject()}
                        >
                          Refuse order &amp; refund
                        </Button>
                      ) : null}

                      {can('refund.request') ? (
                        <div className="mt-2 flex flex-col gap-2 border-t border-border-subtle pt-3">
                          <p className="text-caption text-content-muted">
                            Refund request — a manager approves it.
                          </p>
                          <input
                            aria-label="Refund amount"
                            inputMode="decimal"
                            value={refundAmount}
                            onChange={(event) => setRefundAmount(event.target.value)}
                            placeholder={`Amount (blank = ${data.total})`}
                            className="h-9 rounded-md border border-border-default bg-surface-raised px-2 text-body-sm"
                          />
                          <input
                            aria-label="Refund reason"
                            value={refundReason}
                            onChange={(event) => setRefundReason(event.target.value)}
                            placeholder="Why the refund is owed"
                            className="h-9 rounded-md border border-border-default bg-surface-raised px-2 text-body-sm"
                          />
                          <Button
                            variant="secondary"
                            disabled={state.busy || refundReason.trim().length < 3}
                            onClick={() => void requestRefund()}
                          >
                            Request refund
                          </Button>
                        </div>
                      ) : null}
                    </div>
                  </CardContent>
                </Card>
              ) : null}

              {data.tickets.length > 0 ? (
                <Card className="lg:col-span-2">
                  <CardHeader>
                    <CardTitle>Kitchen tickets</CardTitle>
                  </CardHeader>
                  <CardContent>
                    <ul className="flex flex-col gap-2">
                      {data.tickets.map((ticket) => (
                        <li
                          key={ticket.id}
                          className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-border-subtle px-3 py-2"
                        >
                          <div>
                            <p className="text-body-sm font-medium">{ticket.stationName}</p>
                            <p className="text-caption text-content-muted">
                              {ticket.status.replace('_', ' ')}
                              {ticket.recallCount > 0 ? ` · recalled ×${ticket.recallCount}` : ''}
                            </p>
                          </div>
                          <div className="flex items-center gap-2">
                            <AgeChip
                              minutes={ageMinutes(ticket.startedAt ?? data.placedAt, now)}
                              estimate={ticket.estimateMinutes}
                            />
                            {can('kitchen.manage') && ticket.status === 'queued' ? (
                              <Button
                                size="sm"
                                loading={state.busy}
                                onClick={() => void bump(ticket.id, 'start')}
                              >
                                Start
                              </Button>
                            ) : null}
                            {can('kitchen.manage') && ticket.status === 'in_progress' ? (
                              <Button
                                size="sm"
                                loading={state.busy}
                                onClick={() => void bump(ticket.id, 'ready')}
                              >
                                Ready
                              </Button>
                            ) : null}
                            {can('kitchen.manage') && ticket.status === 'ready' ? (
                              <Button
                                size="sm"
                                variant="secondary"
                                loading={state.busy}
                                onClick={() => void bump(ticket.id, 'recall')}
                              >
                                Recall
                              </Button>
                            ) : null}
                          </div>
                        </li>
                      ))}
                    </ul>
                  </CardContent>
                </Card>
              ) : null}

              {data.edits.length > 0 || data.refunds.length > 0 ? (
                <Card className="lg:col-span-3">
                  <CardHeader>
                    <CardTitle>Changes and money</CardTitle>
                  </CardHeader>
                  <CardContent>
                    {data.edits.length > 0 ? (
                      <ul className="flex flex-col gap-2">
                        {data.edits.map((edit) => (
                          <li
                            key={edit.id}
                            className="rounded-md border border-border-subtle px-3 py-2"
                          >
                            <p className="text-body-sm font-medium">
                              {edit.kind.replace(/_/g, ' ')}
                              <span className="ml-2 text-caption text-content-muted">
                                {new Date(edit.createdAt).toLocaleTimeString()}
                              </span>
                            </p>
                            {edit.reason ? (
                              <p className="text-caption text-content-muted">“{edit.reason}”</p>
                            ) : null}
                          </li>
                        ))}
                      </ul>
                    ) : null}
                    {data.refunds.length > 0 ? (
                      <ul className="mt-3 flex flex-col gap-2 border-t border-border-subtle pt-3">
                        {data.refunds.map((refund) => (
                          <li
                            key={refund.id}
                            className="flex flex-wrap items-center justify-between gap-2"
                          >
                            <div>
                              <p className="text-body-sm font-medium">
                                {money(refund.amount, refund.currency)} · {refund.status}
                              </p>
                              <p className="text-caption text-content-muted">“{refund.reason}”</p>
                              {refund.decisionNote ? (
                                <p className="text-caption text-content-muted">
                                  Decision: {refund.decisionNote}
                                </p>
                              ) : null}
                            </div>
                            <Badge
                              tone={
                                refund.status === 'approved'
                                  ? 'success'
                                  : refund.status === 'rejected'
                                    ? 'danger'
                                    : 'warning'
                              }
                            >
                              {refund.status}
                            </Badge>
                          </li>
                        ))}
                      </ul>
                    ) : null}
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

'use client';

import type {
  AttentionItem,
  OrderOperationsDetail,
  OrderStatus,
  StaffOrderListResponse,
} from '@restaurant-os/contracts';
import { Badge, Button } from '@restaurant-os/ui';
import Link from 'next/link';
import { useState } from 'react';

import { PageHeader } from '@/components/app-shell';
import { SeverityBadge } from '@/components/ops-bits';
import {
  NoRestaurantNotice,
  ResourceState,
  useRestaurantContext,
} from '@/components/restaurant-context';
import { EmptyState, Result, money } from '@/components/ui-bits';
import { useAuth } from '@/lib/auth-provider';
import { ApiError, api } from '@/lib/api';
import { useResource } from '@/lib/use-resource';

interface RefundRow {
  refundId: string;
  orderId: string;
  orderNumber: number;
  amount: string;
  currency: string;
  reason: string;
  requestedBy: string | null;
  ageMinutes: number;
}

/**
 * Exceptions: refunds waiting on an authorised decision, and today's cancellations.
 *
 * Refunds arrive here from the attention queue — the same derivation the dashboard uses, so this
 * screen cannot show a stale list of requests that were already decided. Approving needs
 * `refund.approve` (staff can request, managers decide) and the API refuses self-approval; the
 * buttons here mirror that, they do not enforce it.
 */
export default function ExceptionsPage() {
  const { branchId, loading: contextLoading, error: contextError } = useRestaurantContext();
  const { can } = useAuth();
  const [state, setState] = useState<{ error?: string; notice?: string; busy?: string }>({});
  const [note, setNote] = useState<Record<string, string>>({});

  const canApprove = can('refund.approve');

  const attention = useResource<{ data: AttentionItem[] }>(
    () => api.get<{ data: AttentionItem[] }>(`/operations/branch/${branchId}/attention`),
    [branchId],
  );
  const cancellations = useResource<StaffOrderListResponse>(() => {
    const from = new Date();
    from.setHours(0, 0, 0, 0);
    return api
      .get<StaffOrderListResponse>(`/orders?branchId=${branchId}&status=cancelled&limit=50`)
      .then((response) => ({
        ...response,
        data: response.data.filter(
          (order) =>
            (order.status as OrderStatus) === 'cancelled' && new Date(order.placedAt) >= from,
        ),
      }));
  }, [branchId]);

  const refundItems = (attention.data?.data ?? []).filter(
    (item) => item.kind === 'refund_requested' && item.refundId && item.orderId,
  );

  const refunds = useResource<RefundRow[]>(async () => {
    const rows: RefundRow[] = [];
    for (const item of refundItems) {
      const detail = await api.get<OrderOperationsDetail>(
        `/operations/orders/${item.orderId as string}/detail`,
      );
      const refund = detail.refunds.find((entry) => entry.id === item.refundId);
      if (!refund || refund.status !== 'requested') continue;
      rows.push({
        refundId: refund.id,
        orderId: detail.id,
        orderNumber: detail.orderNumber,
        amount: refund.amount,
        currency: refund.currency,
        reason: refund.reason,
        requestedBy: refund.requestedByUserId,
        ageMinutes: item.ageMinutes,
      });
    }
    return rows;
  }, [attention.data]);

  async function decide(refund: RefundRow, decision: 'approve' | 'reject') {
    setState({ busy: refund.refundId });
    try {
      await api.post(`/operations/refunds/${refund.refundId}/decision`, {
        decision,
        ...(note[refund.refundId] ? { note: note[refund.refundId] } : {}),
      });
      await Promise.all([attention.reload(), refunds.reload(), cancellations.reload()]);
      setState({
        notice: `Refund on #${refund.orderNumber} ${decision === 'approve' ? 'approved' : 'rejected'}.`,
      });
    } catch (caught) {
      setState({
        error: caught instanceof ApiError ? caught.message : 'The refund could not be decided.',
      });
    }
  }

  if (!can('order.read')) {
    return (
      <p className="text-body-sm text-content-muted">
        Your role cannot see cancellations and refunds.
      </p>
    );
  }
  if (!contextLoading && !branchId) return <NoRestaurantNotice />;

  const cancelled = cancellations.data?.data ?? [];

  return (
    <div>
      <PageHeader
        title="Refunds & cancellations"
        description="Money that needs an authorised decision, and today’s refusals."
        actions={
          <Button
            variant="secondary"
            size="sm"
            onClick={() => {
              void attention.reload();
              void refunds.reload();
              void cancellations.reload();
            }}
          >
            Refresh
          </Button>
        }
      />

      <Result error={state.error} notice={state.notice} />

      <section className="mt-6">
        <h2 className="text-body-lg font-semibold">Refund requests</h2>
        <div className="mt-3">
          <ResourceState
            loading={attention.loading || refunds.loading || contextLoading}
            error={attention.error ?? refunds.error ?? contextError}
          >
            {refunds.data && refunds.data.length === 0 ? (
              <EmptyState title="No refunds waiting">
                Requests appear here when staff ask for one on an order.
              </EmptyState>
            ) : (
              <ul className="flex flex-col gap-3">
                {(refunds.data ?? []).map((refund) => (
                  <li
                    key={refund.refundId}
                    className="rounded-lg border border-border-subtle bg-surface-raised p-4"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <p className="text-body font-semibold">
                          {money(refund.amount, refund.currency)} · order #{refund.orderNumber}
                        </p>
                        <p className="text-caption text-content-muted">
                          “{refund.reason}” · waiting {refund.ageMinutes} min
                        </p>
                      </div>
                      <Link
                        href={`/app/orders/${refund.orderId}`}
                        className="text-caption text-ember-600 underline"
                      >
                        Open order
                      </Link>
                    </div>

                    {canApprove ? (
                      <div className="mt-3 flex flex-wrap items-end gap-2 border-t border-border-subtle pt-3">
                        <label className="flex flex-col gap-1 text-caption text-content-muted">
                          Decision note (optional)
                          <input
                            value={note[refund.refundId] ?? ''}
                            onChange={(event) =>
                              setNote((current) => ({
                                ...current,
                                [refund.refundId]: event.target.value,
                              }))
                            }
                            placeholder="e.g. verified with the kitchen"
                            className="h-9 w-64 rounded-md border border-border-default bg-surface-raised px-2 text-body-sm"
                          />
                        </label>
                        <Button
                          size="sm"
                          loading={state.busy === refund.refundId}
                          onClick={() => void decide(refund, 'approve')}
                        >
                          Approve refund
                        </Button>
                        <Button
                          size="sm"
                          variant="secondary"
                          loading={state.busy === refund.refundId}
                          onClick={() => void decide(refund, 'reject')}
                        >
                          Reject
                        </Button>
                        <p className="text-caption text-content-muted">
                          No money moves yet: the approval is the authorisation the payments step
                          will use.
                        </p>
                      </div>
                    ) : (
                      <p className="mt-2 text-caption text-content-muted">
                        Your role can request refunds but not approve them.
                      </p>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </ResourceState>
        </div>
      </section>

      <section className="mt-8">
        <h2 className="text-body-lg font-semibold">Cancelled today</h2>
        <div className="mt-3">
          <ResourceState
            loading={cancellations.loading || contextLoading}
            error={cancellations.error ?? contextError}
          >
            {cancelled.length === 0 ? (
              <EmptyState title="Nothing cancelled today">A clean service.</EmptyState>
            ) : (
              <ul className="flex flex-col gap-2">
                {cancelled.map((order) => (
                  <li
                    key={order.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-border-subtle px-3 py-2"
                  >
                    <div>
                      <p className="text-body-sm font-medium">
                        #{order.orderNumber} · {order.table.name}
                      </p>
                      <p className="text-caption text-content-muted">
                        {order.rejectionReason ?? 'Cancelled'} ·{' '}
                        {new Date(order.placedAt).toLocaleTimeString([], {
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <Badge tone="danger">cancelled</Badge>
                      <span className="text-body-sm tabular-nums">
                        {money(order.total, order.currency)}
                      </span>
                      <Link
                        href={`/app/orders/${order.id}`}
                        className="text-caption text-ember-600 underline"
                      >
                        Open
                      </Link>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </ResourceState>
        </div>
      </section>

      <div className="mt-8 flex flex-wrap gap-2">
        <SeverityBadge severity="info" />
        <p className="text-caption text-content-muted">
          Refunds are derived from the same attention queue the dashboard uses — a decided request
          disappears from here immediately.
        </p>
      </div>
    </div>
  );
}

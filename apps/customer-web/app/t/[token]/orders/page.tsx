'use client';

import type { GuestOrderListResponse } from '@restaurant-os/contracts';
import { buttonStyles } from '@restaurant-os/ui';
import Link from 'next/link';
import { useParams } from 'next/navigation';

import { useGuest } from '@/components/guest-context';
import { EmptyState, ErrorBlock, LoadingBlock, StatusBadge } from '@/components/guest-ui';
import { api } from '@/lib/api';
import { money } from '@/lib/money';
import { useResource } from '@/lib/use-resource';

/**
 * Screen 10 — everything ordered at this table in this sitting.
 *
 * Ordered newest first and labelled by number, so a guest who ordered three rounds can tell which is
 * which without recomputing times. Each row opens its own tracking screen.
 */
export default function OrderHistoryPage() {
  const params = useParams<{ token: string }>();
  const token = params.token;
  const { table } = useGuest();

  const orders = useResource<GuestOrderListResponse>(
    () => api.get<GuestOrderListResponse>(`/public/tables/${token}/orders`),
    [token],
  );

  if (orders.loading) return <LoadingBlock label="Loading your orders…" rows={3} />;
  if (orders.error) {
    return (
      <ErrorBlock
        title="Could not load your orders"
        message={orders.error}
        onRetry={() => void orders.reload()}
      />
    );
  }

  const rows = [...(orders.data?.data ?? [])].sort(
    (left, right) => new Date(right.placedAt).getTime() - new Date(left.placedAt).getTime(),
  );

  if (rows.length === 0) {
    return (
      <EmptyState
        title="No orders yet"
        action={
          <Link href={`/t/${token}/menu`} className={buttonStyles()}>
            Browse the menu
          </Link>
        }
      >
        Anything you order at {table ? `table ${table.table.name}` : 'this table'} will appear here.
      </EmptyState>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-heading font-semibold">Your orders</h1>
      <ul className="flex flex-col gap-2">
        {rows.map((order) => (
          <li key={order.id}>
            <Link
              href={`/t/${token}/order/${order.id}`}
              className="flex flex-col gap-1 rounded-lg border border-border-subtle bg-surface-raised px-4 py-3"
            >
              <div className="flex items-center justify-between gap-3">
                <span className="text-body-sm font-medium">
                  #{order.orderNumber} · {order.items.length}{' '}
                  {order.items.length === 1 ? 'item' : 'items'}
                </span>
                <span className="text-body-sm tabular-nums">
                  {money(order.total, order.currency)}
                </span>
              </div>
              <div className="flex items-center justify-between gap-3">
                <span className="text-caption text-content-muted">
                  {new Date(order.placedAt).toLocaleTimeString([], {
                    hour: '2-digit',
                    minute: '2-digit',
                  })}
                  {order.orderType === 'takeaway' ? ' · takeaway' : ''}
                </span>
                <StatusBadge status={order.status} />
              </div>
            </Link>
          </li>
        ))}
      </ul>
      <Link
        href={`/t/${token}/menu`}
        className={buttonStyles({ variant: 'secondary', size: 'lg' })}
      >
        Order something else
      </Link>
    </div>
  );
}

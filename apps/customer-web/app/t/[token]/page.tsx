'use client';

import type { GuestOrderListResponse } from '@restaurant-os/contracts';
import { Badge, buttonStyles } from '@restaurant-os/ui';
import Link from 'next/link';
import { useParams } from 'next/navigation';

import { useGuest } from '@/components/guest-context';
import { ErrorBlock, LoadingBlock, StatusBadge } from '@/components/guest-ui';
import { api } from '@/lib/api';
import { money } from '@/lib/money';
import { useResource } from '@/lib/use-resource';

/**
 * Screen 1 — restaurant landing.
 *
 * The first thing after a scan answers three questions in one screenful: where am I, what is this
 * place, and what can I do next. The menu is one tap away and never more than one.
 */
export default function LandingPage() {
  const params = useParams<{ token: string }>();
  const token = params.token;
  const { table, loading, error } = useGuest();

  const orders = useResource<GuestOrderListResponse>(
    () => api.get<GuestOrderListResponse>(`/public/tables/${token}/orders`),
    [token],
  );

  if (loading) return <LoadingBlock label="Finding your table…" rows={2} />;
  if (error) return <ErrorBlock title="This table code is not active" message={error} />;
  if (!table) return null;

  const activeOrders = (orders.data?.data ?? []).filter(
    (order) => !['completed', 'cancelled'].includes(order.status),
  );

  return (
    <div className="flex flex-col gap-6">
      <section className="flex flex-col gap-3">
        {table.restaurant.logoUrl ? (
          // A menu logo is decorative here: the restaurant name sits right next to it.
          <img
            src={table.restaurant.logoUrl}
            alt=""
            className="size-16 rounded-lg object-cover"
            width={64}
            height={64}
          />
        ) : null}
        <div>
          <h1 className="text-heading font-semibold tracking-tight">{table.restaurant.name}</h1>
          <p className="mt-1 text-body-sm text-content-secondary">
            {table.restaurant.cuisine ?? 'Restaurant'} · {table.branch.name}
            {table.branch.city ? `, ${table.branch.city}` : ''}
          </p>
        </div>
        {table.restaurant.description ? (
          <p className="text-body-sm text-content-secondary">{table.restaurant.description}</p>
        ) : null}
        <div className="flex flex-wrap items-center gap-2">
          <Badge tone="brand">Table {table.table.name}</Badge>
          <Badge tone={table.branch.isOpenNow ? 'success' : 'warning'}>
            {table.branch.isOpenNow ? 'Open now' : 'Closed — orders may be delayed'}
          </Badge>
        </div>
      </section>

      <section className="flex flex-col gap-2">
        <Link href={`/t/${token}/menu`} className={buttonStyles({ size: 'lg' })}>
          View the menu
        </Link>
        <Link
          href={`/t/${token}/orders`}
          className={buttonStyles({ size: 'lg', variant: 'secondary' })}
        >
          {table.hasOrders ? 'Your orders at this table' : 'Your orders'}
        </Link>
      </section>

      {activeOrders.length > 0 ? (
        <section className="flex flex-col gap-2">
          <h2 className="text-body-sm font-semibold">In progress</h2>
          {activeOrders.map((order) => (
            <Link
              key={order.id}
              href={`/t/${token}/order/${order.id}`}
              className="flex items-center justify-between gap-3 rounded-lg border border-border-subtle bg-surface-raised px-4 py-3"
            >
              <span className="text-body-sm">
                Order #{order.orderNumber}
                <span className="ml-2 text-caption text-content-muted">
                  {money(order.total, order.currency)}
                </span>
              </span>
              <StatusBadge status={order.status} />
            </Link>
          ))}
        </section>
      ) : null}

      {orders.error ? (
        <ErrorBlock
          title="Could not load your orders"
          message={orders.error}
          onRetry={() => void orders.reload()}
        />
      ) : null}

      <p className="text-caption text-content-muted">
        Ordering for table {table.table.name}. Prices include all charges shown at checkout.
      </p>
    </div>
  );
}

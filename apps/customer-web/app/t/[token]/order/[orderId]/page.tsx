'use client';

import type { GuestOrder, OrderEvent } from '@restaurant-os/contracts';
import { buttonStyles, cn } from '@restaurant-os/ui';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useCallback, useEffect, useRef, useState } from 'react';

import { useGuest } from '@/components/guest-context';
import {
  ErrorBlock,
  LoadingBlock,
  StatusBadge,
  StatusTimeline,
  TotalRow,
} from '@/components/guest-ui';
import { ApiError, api } from '@/lib/api';
import { money } from '@/lib/money';

/**
 * Screens 8 and 9 — confirmation, then live tracking.
 *
 * One screen, because they are one moment: the confirmation is simply the first state of the tracker.
 * The order is fetched once, then kept current by the server-sent event stream. If the stream cannot
 * be opened or drops, the screen falls back to polling and says so, rather than pretending to be live.
 */
export default function OrderPage() {
  const params = useParams<{ token: string; orderId: string }>();
  const { token, orderId } = params;
  const { table } = useGuest();

  const [order, setOrder] = useState<GuestOrder | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [live, setLive] = useState<'connecting' | 'live' | 'polling'>('connecting');
  const [justArrived, setJustArrived] = useState(false);
  const lastStatus = useRef<string | null>(null);

  const apply = useCallback((next: GuestOrder) => {
    // The previous status is read from a ref rather than from state, so this stays a plain update —
    // a state updater that triggers another state change is a trap under StrictMode.
    const previous = lastStatus.current;
    if (previous !== null && previous !== next.status) setJustArrived(true);
    lastStatus.current = next.status;
    setOrder(next);
    setError(null);
  }, []);

  // First paint comes from a plain read: the page is useful even if EventSource never connects.
  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const loaded = await api.get<GuestOrder>(`/public/tables/${token}/orders/${orderId}`);
        if (!cancelled) apply(loaded);
      } catch (caught) {
        if (!cancelled) {
          setError(caught instanceof ApiError ? caught.message : 'We could not load this order.');
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [token, orderId, apply]);

  // Then the stream takes over. `EventSource` reconnects on its own; we only report the state.
  useEffect(() => {
    const source = new EventSource(`/api/v1/public/tables/${token}/orders/${orderId}/stream`);

    const receive = (event: MessageEvent<string>) => {
      try {
        const payload = JSON.parse(event.data) as OrderEvent;
        apply(payload.order);
        setLive('live');
      } catch {
        // A malformed frame is dropped; the next snapshot repairs the screen.
      }
    };

    source.addEventListener('snapshot', receive as EventListener);
    source.addEventListener('status', receive as EventListener);
    source.onopen = () => setLive('live');
    source.onerror = () => {
      // `EventSource` retries by itself, but a blocked or buffered route will not recover.
      setLive('polling');
    };

    return () => source.close();
  }, [token, orderId, apply]);

  // Convergence net for the fallback mode: a slow read keeps the screen honest.
  useEffect(() => {
    if (live !== 'polling') return;
    const timer = window.setInterval(() => {
      void api
        .get<GuestOrder>(`/public/tables/${token}/orders/${orderId}`)
        .then(apply)
        .catch(() => undefined);
    }, 10_000);
    return () => window.clearInterval(timer);
  }, [live, token, orderId, apply]);

  if (error) {
    return (
      <div className="flex flex-col gap-3">
        <ErrorBlock title="Order not found" message={error} />
        <Link href={`/t/${token}`} className="text-body-sm text-ember-600 underline">
          Back to {table?.restaurant.name ?? 'the restaurant'}
        </Link>
      </div>
    );
  }

  if (!order) return <LoadingBlock label="Loading your order…" rows={3} />;

  const finished = order.status === 'completed' || order.status === 'cancelled';

  return (
    <div className="flex flex-col gap-5">
      <header className="flex flex-col gap-2">
        <p className="text-body-sm text-content-muted">Order #{order.orderNumber}</p>
        <h1 className="text-heading font-semibold">
          {order.status === 'placed'
            ? 'Sent to the kitchen'
            : order.status === 'cancelled'
              ? 'Order cancelled'
              : 'Your order'}
        </h1>
        <div className="flex flex-wrap items-center gap-2">
          <StatusBadge status={order.status} />
          <span className="text-caption text-content-muted">
            {order.orderType === 'takeaway' ? 'Takeaway' : `Table ${order.table.name}`}
          </span>
          <span
            className={cn(
              'inline-flex items-center gap-1 text-caption',
              live === 'live' ? 'text-intent-success-fg' : 'text-content-muted',
            )}
          >
            <span
              className={cn(
                'size-1.5 rounded-full',
                live === 'live' ? 'bg-intent-success-fg' : 'bg-content-muted',
              )}
              aria-hidden="true"
            />
            {live === 'live' ? 'Updating live' : live === 'polling' ? 'Refreshing' : 'Connecting…'}
          </span>
        </div>
      </header>

      {/* Announced when the status changes, so a guest is not staring at a silent screen. */}
      <p className="sr-only" role="status" aria-live="polite">
        {justArrived ? `Order status is now ${order.status}.` : ''}
      </p>

      <StatusTimeline timeline={order.timeline} status={order.status} />

      <section className="flex flex-col gap-2 rounded-lg border border-border-subtle bg-surface-raised px-4 py-3">
        <h2 className="text-body-sm font-semibold">What you ordered</h2>
        <ul className="flex flex-col gap-2">
          {order.items.map((item) => (
            <li key={item.id} className="flex justify-between gap-3 text-body-sm">
              <span className="min-w-0">
                <span className="font-medium">
                  {item.quantity} × {item.name}
                </span>
                {item.variantName ? (
                  <span className="text-content-muted"> · {item.variantName}</span>
                ) : null}
                {item.modifiers.length > 0 ? (
                  <span className="block text-caption text-content-muted">
                    {item.modifiers.map((modifier) => modifier.name).join(', ')}
                  </span>
                ) : null}
                {item.notes ? (
                  <span className="block text-caption text-content-muted">“{item.notes}”</span>
                ) : null}
              </span>
              <span className="whitespace-nowrap tabular-nums">
                {money(item.lineTotal, order.currency)}
              </span>
            </li>
          ))}
        </ul>
        <div className="mt-1 flex flex-col gap-1 border-t border-border-subtle pt-2">
          <TotalRow label="Subtotal" value={order.subtotal} currency={order.currency} />
          {Number(order.serviceCharge) > 0 ? (
            <TotalRow
              label="Service charge"
              value={order.serviceCharge}
              currency={order.currency}
            />
          ) : null}
          {Number(order.tax) > 0 ? (
            <TotalRow label="Tax" value={order.tax} currency={order.currency} />
          ) : null}
          <TotalRow label="Total" value={order.total} currency={order.currency} emphasis />
        </div>
        {order.guestNotes ? (
          <p className="mt-1 text-caption text-content-muted">Your note: “{order.guestNotes}”</p>
        ) : null}
      </section>

      <div className="flex flex-col gap-2">
        {order.canReview ? (
          <Link
            href={`/t/${token}/order/${order.id}/review`}
            className={buttonStyles({ size: 'lg' })}
          >
            Leave a review
          </Link>
        ) : null}
        {!finished ? (
          <Link
            href={`/t/${token}/menu`}
            className={buttonStyles({
              size: 'lg',
              variant: order.canReview ? 'secondary' : 'primary',
            })}
          >
            Order something else
          </Link>
        ) : null}
        <Link
          href={`/t/${token}/orders`}
          className={buttonStyles({ size: 'lg', variant: 'ghost' })}
        >
          All orders at this table
        </Link>
      </div>

      <p className="text-caption text-content-muted">
        Keep this page open to follow your order. Paying at the table — nothing is charged here.
      </p>
    </div>
  );
}

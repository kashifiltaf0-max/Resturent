'use client';

import type { GuestOrder, GuestQuoteResponse } from '@restaurant-os/contracts';
import { Button } from '@restaurant-os/ui';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { useState } from 'react';

import { useCart } from '@/components/cart-context';
import { useGuest } from '@/components/guest-context';
import { ErrorBlock, LoadingBlock } from '@/components/guest-ui';
import { QuoteSummary } from '@/components/quote-summary';
import { ApiError, api } from '@/lib/api';
import { checkoutKey, resetCheckoutKey } from '@/lib/idempotency';
import { money } from '@/lib/money';
import { useResource } from '@/lib/use-resource';

/**
 * Screen 7 — review and submit.
 *
 * The last screen before the kitchen sees the order: the whole basket, the whole bill, one optional
 * note, one button. The submit is guarded three ways — the button locks while in flight, the key is
 * stable across retries so the server can recognise a repeat, and the totals shown are the server's
 * own quote rather than anything the browser computed.
 */
export default function CheckoutPage() {
  const params = useParams<{ token: string }>();
  const token = params.token;
  const router = useRouter();
  const cart = useCart();
  const { table, currency, refresh } = useGuest();

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<{ title: string; message: string } | null>(null);

  const signature = cart.cart.lines
    .map(
      (line) =>
        `${line.productId}:${line.variantId ?? ''}:${(line.modifierIds ?? []).join('+')}:${line.quantity}`,
    )
    .join('|');

  const quote = useResource<GuestQuoteResponse>(
    () =>
      api.post<GuestQuoteResponse>(`/public/tables/${token}/quote`, {
        lines: cart.requestLines,
        orderType: cart.cart.orderType,
      }),
    [signature, cart.cart.orderType, token],
  );

  if (cart.cart.lines.length === 0 && !submitting) {
    return (
      <div className="flex flex-col gap-3">
        <h1 className="text-heading font-semibold">Nothing to order yet</h1>
        <p className="text-body-sm text-content-secondary">
          Your basket is empty, so there is nothing to send to the kitchen.
        </p>
        <Link href={`/t/${token}/menu`} className="text-body-sm text-ember-600 underline">
          Back to the menu
        </Link>
      </div>
    );
  }

  async function submit() {
    if (submitting) return;
    setSubmitting(true);
    setError(null);

    try {
      const order = await api.post<GuestOrder>(`/public/tables/${token}/orders`, {
        idempotencyKey: checkoutKey(token),
        orderType: cart.cart.orderType,
        guestNotes: cart.cart.guestNotes.trim() || null,
        lines: cart.requestLines,
      });

      cart.clear();
      resetCheckoutKey(token);
      // The table context now has an order; the landing screen reads `hasOrders` from it.
      void refresh();
      router.replace(`/t/${token}/order/${order.id}`);
    } catch (caught) {
      const apiError = caught instanceof ApiError ? caught : null;
      if (apiError?.status === 409) {
        setError({
          title: 'Your basket changed',
          message: apiError.hint ?? apiError.message,
        });
      } else if (apiError?.status === 422) {
        setError({ title: 'Check your order', message: apiError.hint ?? apiError.message });
      } else if (apiError?.status === 404) {
        setError({ title: 'This table code is no longer active', message: apiError.message });
      } else {
        setError({
          title: 'We could not send your order',
          message:
            apiError?.message ??
            'Nothing has been charged. Please check your connection and try again.',
        });
      }
      // The key stays, so a retry resolves to the same order if the first attempt did reach the API.
      setSubmitting(false);
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-baseline justify-between">
        <h1 className="text-heading font-semibold">Check your order</h1>
        <Link href={`/t/${token}/cart`} className="text-body-sm text-ember-600 underline">
          Edit
        </Link>
      </div>

      <p className="text-body-sm text-content-secondary">
        {cart.cart.orderType === 'takeaway'
          ? 'Takeaway'
          : `Eat here · table ${table?.table.name ?? ''}`}
        {' · '}
        {cart.count} {cart.count === 1 ? 'item' : 'items'}
      </p>

      <ul className="flex flex-col gap-2 rounded-lg border border-border-subtle bg-surface-raised px-4 py-3">
        {cart.cart.lines.map((line) => (
          <li key={cart.lineKey(line)} className="flex justify-between gap-3 text-body-sm">
            <span className="min-w-0">
              <span className="font-medium">
                {line.quantity} × {line.name}
              </span>
              {line.variantName ? (
                <span className="text-content-muted"> · {line.variantName}</span>
              ) : null}
              {line.modifierNames.length > 0 ? (
                <span className="block text-caption text-content-muted">
                  {line.modifierNames.join(', ')}
                </span>
              ) : null}
              {line.notes ? (
                <span className="block text-caption text-content-muted">“{line.notes}”</span>
              ) : null}
            </span>
            <span className="whitespace-nowrap tabular-nums">
              {quote.data
                ? money(
                    String(
                      Number(
                        quote.data.lines.find((entry) => entry.productId === line.productId)
                          ?.unitPrice ?? 0,
                      ) * line.quantity,
                    ),
                    currency,
                  )
                : '—'}
            </span>
          </li>
        ))}
      </ul>

      <label className="flex flex-col gap-1">
        <span className="text-body-sm font-semibold">Note for the kitchen (optional)</span>
        <textarea
          value={cart.cart.guestNotes}
          onChange={(event) => cart.setGuestNotes(event.target.value)}
          maxLength={500}
          rows={2}
          placeholder="Allergies, timing, anything else…"
          className="rounded-md border border-border-default bg-surface-raised px-3 py-2 text-body-sm"
        />
      </label>

      {quote.loading ? (
        <LoadingBlock label="Confirming prices…" rows={1} />
      ) : quote.error ? (
        <ErrorBlock
          title="We could not confirm the prices"
          message={quote.error}
          onRetry={() => void quote.reload()}
        />
      ) : quote.data ? (
        <QuoteSummary quote={quote.data} />
      ) : null}

      {error ? <ErrorBlock title={error.title} message={error.message} /> : null}

      <Button
        size="lg"
        loading={submitting}
        disabled={submitting || Boolean(quote.error) || quote.loading || !quote.data}
        onClick={() => void submit()}
      >
        {submitting
          ? 'Sending to the kitchen…'
          : `Place order · ${quote.data ? money(quote.data.total, currency) : ''}`}
      </Button>

      <p className="text-center text-caption text-content-muted">
        Nothing is charged in the app. Pay at the table or at the counter.
      </p>
    </div>
  );
}

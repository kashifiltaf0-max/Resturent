'use client';

import type { GuestQuoteResponse } from '@restaurant-os/contracts';
import { buttonStyles } from '@restaurant-os/ui';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useMemo } from 'react';

import { useCart } from '@/components/cart-context';
import { useGuest } from '@/components/guest-context';
import { EmptyState, ErrorBlock, LoadingBlock, QuantityStepper } from '@/components/guest-ui';
import { QuoteSummary } from '@/components/quote-summary';
import { api } from '@/lib/api';
import { money } from '@/lib/money';
import { useResource } from '@/lib/use-resource';

/**
 * Screen 6 — the basket.
 *
 * Every quantity change re-asks the server to price the basket, so the totals on this screen are the
 * totals the order will have. Editing stays on the screen: no dialog, no re-entry, no lost state.
 */
export default function CartPage() {
  const params = useParams<{ token: string }>();
  const token = params.token;
  const cart = useCart();
  const { table, currency } = useGuest();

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

  const acceptsBoth = useMemo(
    () => Boolean(table?.branch.acceptsDineIn && table?.branch.acceptsTakeaway),
    [table],
  );

  if (cart.cart.lines.length === 0) {
    return (
      <EmptyState
        title="Your basket is empty"
        action={
          <Link href={`/t/${token}/menu`} className={buttonStyles()}>
            Browse the menu
          </Link>
        }
      >
        Add something from the menu and it will appear here.
      </EmptyState>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-baseline justify-between">
        <h1 className="text-heading font-semibold">Your basket</h1>
        <Link href={`/t/${token}/menu`} className="text-body-sm text-ember-600 underline">
          Add more
        </Link>
      </div>

      <ul className="flex flex-col gap-2">
        {cart.cart.lines.map((line) => {
          const key = cart.lineKey(line);
          const priced = quote.data?.lines.find(
            (entry) =>
              entry.productId === line.productId &&
              entry.variantId === line.variantId &&
              entry.modifiers.length === (line.modifierIds ?? []).length,
          );

          return (
            <li
              key={key}
              className="flex gap-3 rounded-lg border border-border-subtle bg-surface-raised p-3"
            >
              <div className="min-w-0 flex-1">
                <p className="text-body-sm font-medium">
                  {line.name}
                  {line.variantName ? ` · ${line.variantName}` : ''}
                </p>
                {line.modifierNames.length > 0 ? (
                  <p className="text-caption text-content-muted">{line.modifierNames.join(', ')}</p>
                ) : null}
                {line.notes ? (
                  <p className="text-caption text-content-muted">“{line.notes}”</p>
                ) : null}
                <div className="mt-2 flex items-center gap-3">
                  <QuantityStepper
                    value={line.quantity}
                    onChange={(next) => cart.setLineQuantity(key, next)}
                    label={line.name}
                  />
                  <button
                    type="button"
                    onClick={() => cart.remove(key)}
                    className="text-caption text-content-muted underline"
                  >
                    Remove
                  </button>
                </div>
              </div>
              <p className="whitespace-nowrap text-body-sm tabular-nums">
                {priced ? money(priced.lineTotal, currency) : '—'}
              </p>
            </li>
          );
        })}
      </ul>

      {acceptsBoth ? (
        <fieldset className="flex flex-col gap-2">
          <legend className="mb-1 text-body-sm font-semibold">How are you having this?</legend>
          <div className="grid grid-cols-2 gap-2">
            {(['dine_in', 'takeaway'] as const).map((type) => (
              <label
                key={type}
                className={`flex cursor-pointer items-center justify-center rounded-md border px-3 py-3 text-body-sm ${
                  cart.cart.orderType === type
                    ? 'border-ember-600 bg-surface-sunken font-medium'
                    : 'border-border-default'
                }`}
              >
                <input
                  type="radio"
                  name="order-type"
                  className="sr-only"
                  checked={cart.cart.orderType === type}
                  onChange={() => cart.setOrderType(type)}
                />
                {type === 'dine_in' ? `Eat here · table ${table?.table.name ?? ''}` : 'Takeaway'}
              </label>
            ))}
          </div>
        </fieldset>
      ) : null}

      {quote.loading ? (
        <LoadingBlock label="Pricing your basket…" rows={1} />
      ) : quote.error ? (
        <ErrorBlock
          title="We could not price your basket"
          message={quote.error}
          onRetry={() => void quote.reload()}
        />
      ) : quote.data ? (
        <QuoteSummary quote={quote.data} />
      ) : null}

      <Link
        href={`/t/${token}/checkout`}
        aria-disabled={Boolean(quote.error) || quote.loading}
        className={buttonStyles({ size: 'lg' })}
      >
        Review and place order
      </Link>
    </div>
  );
}

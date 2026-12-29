'use client';

import type { GuestQuoteResponse } from '@restaurant-os/contracts';

import { TotalRow } from './guest-ui';
import { percent } from '@/lib/money';

/**
 * The money block, rendered only from a server quote.
 *
 * Service charge and tax are shown as their own lines with the rate beside them: a guest should never
 * have to work out why the total is larger than the sum of the prices they tapped.
 */
export function QuoteSummary({ quote }: { quote: GuestQuoteResponse }) {
  return (
    <dl className="flex flex-col gap-1.5 rounded-lg border border-border-subtle bg-surface-raised px-4 py-3">
      <TotalRow label="Subtotal" value={quote.subtotal} currency={quote.currency} />
      {Number(quote.serviceCharge) > 0 ? (
        <TotalRow
          label={`Service charge (${percent(quote.serviceChargeRate)})`}
          value={quote.serviceCharge}
          currency={quote.currency}
        />
      ) : null}
      {Number(quote.tax) > 0 ? (
        <TotalRow
          label={`${quote.taxRateName ?? 'Tax'} (${percent(quote.taxRate)})`}
          value={quote.tax}
          currency={quote.currency}
        />
      ) : null}
      <div className="mt-1 border-t border-border-subtle">
        <TotalRow label="Total" value={quote.total} currency={quote.currency} emphasis />
      </div>
    </dl>
  );
}

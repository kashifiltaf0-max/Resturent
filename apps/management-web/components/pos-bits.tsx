'use client';

import type {
  BillStatus,
  PaymentMethod,
  PaymentProviderStatus,
  PaymentStatus,
} from '@restaurant-os/contracts';
import { Badge, SurfaceNotice, cn } from '@restaurant-os/ui';
import type { ReactNode } from 'react';

/**
 * The pieces every till screen shares.
 *
 * One rule drives all of them: **a simulated payment must look simulated, everywhere.** A screen that
 * printed "Paid by card" without the adapter's name would be lying to a cashier about money, so the
 * provider mode is a prop every summary carries and a badge every payment shows.
 */

const paymentTones: Record<PaymentStatus, 'success' | 'warning' | 'danger' | 'neutral' | 'info'> = {
  pending: 'neutral',
  authorised: 'info',
  captured: 'success',
  partially_refunded: 'warning',
  refunded: 'warning',
  failed: 'danger',
  cancelled: 'neutral',
};

const billTones: Record<BillStatus, 'success' | 'warning' | 'danger' | 'neutral' | 'info'> = {
  open: 'neutral',
  partially_paid: 'warning',
  paid: 'success',
  void: 'danger',
};

export function PaymentStatusBadge({ status }: { status: PaymentStatus }) {
  return <Badge tone={paymentTones[status]}>{status.replace(/_/g, ' ')}</Badge>;
}

export function BillStatusBadge({ status }: { status: BillStatus }) {
  return <Badge tone={billTones[status]}>{status.replace(/_/g, ' ')}</Badge>;
}

/**
 * Says what this deployment can actually do with money.
 *
 * `mode: 'none'` and `mode: 'simulated'` are not errors — they are the truth about a build with no
 * provider keys. They are shown as information, in the same place, with the same wording, so nobody
 * has to guess whether a card payment was real.
 */
export function ProviderBanner({ provider }: { provider: PaymentProviderStatus }) {
  const tone =
    provider.mode === 'live' ? 'success' : provider.mode === 'simulated' ? 'info' : 'warning';
  return (
    <SurfaceNotice
      tone={tone}
      title={
        provider.mode === 'live'
          ? 'Live payment provider connected'
          : provider.mode === 'simulated'
            ? 'Simulated payments — no live provider'
            : 'Card payments are switched off'
      }
    >
      {provider.message}
      {provider.mode === 'live' && !provider.verifiedAgainstProvider ? (
        <span className="mt-1 block text-caption">
          This provider has not been verified against its own sandbox from this deployment.
        </span>
      ) : null}
    </SurfaceNotice>
  );
}

export function SimulatedChip({ isSimulated }: { isSimulated: boolean }) {
  if (!isSimulated) return null;
  return <Badge tone="warning">Simulated</Badge>;
}

/**
 * One selectable way to pay.
 *
 * An unavailable method is rendered, not hidden: "Card terminal — no payment provider is available"
 * answers a cashier's question, whereas a missing row sends them looking for a terminal that is not
 * there.
 */
export function MethodOption({
  method,
  selected,
  onSelect,
  disabled,
}: {
  method: PaymentMethod;
  selected: boolean;
  onSelect: () => void;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onSelect}
      disabled={disabled || !method.isAvailable}
      aria-pressed={selected}
      className={cn(
        'flex w-full flex-col items-start gap-1 rounded-lg border p-3 text-left transition',
        selected
          ? 'border-ember-600 bg-surface-raised ring-1 ring-ember-600'
          : 'border-border-subtle hover:border-border-default',
        !method.isAvailable && 'cursor-not-allowed opacity-60',
      )}
    >
      <span className="flex w-full items-center justify-between gap-2">
        <span className="text-body-sm font-medium">{method.label}</span>
        {method.isAvailable ? (
          <Badge tone={method.provider ? 'info' : 'neutral'}>
            {method.provider ? 'Provider' : 'Recorded'}
          </Badge>
        ) : (
          <Badge tone="danger">Unavailable</Badge>
        )}
      </span>
      <span className="text-caption text-content-muted">
        {method.isAvailable
          ? method.provider
            ? `Handled by the ${method.provider} adapter`
            : 'Taken by staff and captured immediately'
          : method.unavailableReason}
      </span>
    </button>
  );
}

/** A labelled row of money, used by bills, receipts and the closing report. */
export function MoneyRow({
  label,
  value,
  emphasis,
  muted,
}: {
  label: ReactNode;
  value: ReactNode;
  emphasis?: boolean;
  muted?: boolean;
}) {
  return (
    <div
      className={cn(
        'flex items-center justify-between gap-4 py-1 text-body-sm',
        emphasis && 'border-t border-border-subtle pt-2 text-body font-semibold',
        muted && 'text-content-muted',
      )}
    >
      <span>{label}</span>
      <span className="tabular-nums">{value}</span>
    </div>
  );
}

/** Where the operator can and cannot go, in one place. */
export function PermissionNote({ children }: { children: ReactNode }) {
  return <p className="text-body-sm text-content-muted">{children}</p>;
}

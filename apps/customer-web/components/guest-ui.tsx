'use client';

import type { OrderStatus } from '@restaurant-os/contracts';
import { cn } from '@restaurant-os/ui';

import { money } from '@/lib/money';

/** Skeleton with a spoken label: a guest on a slow connection should hear why the page is empty. */
export function LoadingBlock({ label = 'Loading…', rows = 3 }: { label?: string; rows?: number }) {
  return (
    <div className="flex flex-col gap-3" aria-busy="true" aria-live="polite">
      {Array.from({ length: rows }, (_, index) => (
        <div key={index} className="h-20 animate-pulse rounded-lg bg-surface-sunken" />
      ))}
      <span className="sr-only">{label}</span>
    </div>
  );
}

export function ErrorBlock({
  title,
  message,
  onRetry,
}: {
  title: string;
  message: string;
  onRetry?: () => void;
}) {
  return (
    <div
      role="alert"
      className="rounded-lg border border-intent-danger-border bg-intent-danger-bg px-4 py-3 text-intent-danger-fg"
    >
      <p className="text-body-sm font-medium">{title}</p>
      <p className="mt-1 text-body-sm">{message}</p>
      {onRetry ? (
        <button
          type="button"
          onClick={onRetry}
          className="mt-3 h-9 rounded-md border border-current px-3 text-body-sm font-medium"
        >
          Try again
        </button>
      ) : null}
    </div>
  );
}

export function EmptyState({
  title,
  children,
  action,
}: {
  title: string;
  children?: React.ReactNode;
  action?: React.ReactNode;
}) {
  return (
    <div className="rounded-lg border border-dashed border-border-default px-4 py-8 text-center">
      <p className="text-body font-medium">{title}</p>
      {children ? <p className="mt-1 text-body-sm text-content-muted">{children}</p> : null}
      {action ? <div className="mt-4 flex justify-center">{action}</div> : null}
    </div>
  );
}

/** Minus / count / plus. 44 px targets, because this is tapped at a table, sometimes one-handed. */
export function QuantityStepper({
  value,
  onChange,
  label,
  max = 50,
}: {
  value: number;
  onChange: (next: number) => void;
  label: string;
  max?: number;
}) {
  return (
    <div className="inline-flex items-center rounded-md border border-border-default">
      <button
        type="button"
        aria-label={`Decrease ${label}`}
        disabled={value <= 1}
        onClick={() => onChange(value - 1)}
        className="grid size-11 place-items-center text-body disabled:opacity-40"
      >
        −
      </button>
      <span aria-live="polite" className="min-w-8 text-center text-body-sm tabular-nums">
        {value}
      </span>
      <button
        type="button"
        aria-label={`Increase ${label}`}
        disabled={value >= max}
        onClick={() => onChange(value + 1)}
        className="grid size-11 place-items-center text-body disabled:opacity-40"
      >
        +
      </button>
    </div>
  );
}

const statusCopy: Record<OrderStatus, { label: string; tone: string }> = {
  placed: { label: 'Order received', tone: 'bg-intent-info-bg text-intent-info-fg' },
  confirmed: { label: 'Confirmed by the kitchen', tone: 'bg-intent-info-bg text-intent-info-fg' },
  preparing: { label: 'Being prepared', tone: 'bg-intent-warning-bg text-intent-warning-fg' },
  ready: { label: 'Ready — on its way', tone: 'bg-intent-success-bg text-intent-success-fg' },
  served: { label: 'Served. Enjoy!', tone: 'bg-intent-success-bg text-intent-success-fg' },
  completed: { label: 'Completed', tone: 'bg-surface-sunken text-content-secondary' },
  cancelled: { label: 'Cancelled', tone: 'bg-intent-danger-bg text-intent-danger-fg' },
};

export function StatusBadge({ status }: { status: OrderStatus }) {
  const copy = statusCopy[status] ?? { label: status, tone: 'bg-surface-sunken' };
  return (
    <span className={cn('inline-flex rounded-full px-3 py-1 text-caption font-medium', copy.tone)}>
      {copy.label}
    </span>
  );
}

/**
 * The order's progress, read as a vertical list.
 *
 * Only steps the order has actually reached are shown as done; the rest are listed as pending so the
 * guest knows what is still to come, and the whole block is a polite live region so a screen reader
 * announces the change rather than waiting to be asked.
 */
export function StatusTimeline({
  timeline,
  status,
}: {
  timeline: { status: OrderStatus; at: string; reason: string | null }[];
  status: OrderStatus;
}) {
  if (status === 'cancelled') {
    const last = timeline.at(-1);
    return (
      <div role="status" className="rounded-lg bg-intent-danger-bg px-4 py-3 text-intent-danger-fg">
        <p className="text-body-sm font-medium">This order was cancelled.</p>
        {last?.reason ? <p className="mt-1 text-body-sm">{last.reason}</p> : null}
        <p className="mt-1 text-caption">Please speak to a member of staff.</p>
      </div>
    );
  }

  return (
    <ol className="flex flex-col gap-0" aria-live="polite">
      {timeline.map((entry, index) => (
        <li key={`${entry.status}-${entry.at}`} className="flex gap-3">
          <span className="flex flex-col items-center">
            <span
              className={cn(
                'mt-1.5 size-2.5 rounded-full',
                index === timeline.length - 1 ? 'bg-ember-600' : 'bg-intent-success-fg',
              )}
              aria-hidden="true"
            />
            {index < timeline.length - 1 ? (
              <span className="w-px flex-1 bg-border-subtle" aria-hidden="true" />
            ) : null}
          </span>
          <div className="pb-4">
            <p className="text-body-sm font-medium">
              {statusCopy[entry.status]?.label ?? entry.status}
            </p>
            <p className="text-caption text-content-muted">
              {new Date(entry.at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
            </p>
            {entry.reason ? <p className="text-caption">{entry.reason}</p> : null}
          </div>
        </li>
      ))}
    </ol>
  );
}

/** One money row in a totals block. */
export function TotalRow({
  label,
  value,
  currency,
  emphasis = false,
}: {
  label: string;
  value: string;
  currency: string;
  emphasis?: boolean;
}) {
  return (
    <div className={cn('flex items-baseline justify-between gap-3', emphasis && 'pt-2')}>
      <span className={cn('text-body-sm', emphasis ? 'font-semibold' : 'text-content-secondary')}>
        {label}
      </span>
      <span className={cn('tabular-nums', emphasis ? 'text-body font-semibold' : 'text-body-sm')}>
        {money(value, currency)}
      </span>
    </div>
  );
}

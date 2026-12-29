'use client';

import { Field, Input, SurfaceNotice } from '@restaurant-os/ui';
import type { ReactNode } from 'react';

/**
 * Small shared pieces for the M2 screens.
 *
 * Money is never a `<input type="number">`: the value is an exact decimal string, and a number input
 * would round 12.345 in the browser before the server ever saw it.
 */
export function MoneyField({
  label,
  value,
  onChange,
  hint,
  required,
  disabled,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  hint?: string;
  required?: boolean;
  disabled?: boolean;
}) {
  return (
    <Field label={label} hint={hint} required={required}>
      {(props) => (
        <Input
          {...props}
          inputMode="decimal"
          value={value}
          onChange={(event) => onChange(event.target.value)}
          placeholder="0.00"
          disabled={disabled}
          required={required}
        />
      )}
    </Field>
  );
}

export function EmptyState({
  title,
  children,
  action,
}: {
  title: string;
  children?: ReactNode;
  action?: ReactNode;
}) {
  return (
    <div className="flex flex-col items-start gap-3 rounded-lg border border-dashed border-border-subtle p-6">
      <div>
        <p className="text-body font-medium">{title}</p>
        {children ? <p className="mt-1 text-body-sm text-content-muted">{children}</p> : null}
      </div>
      {action}
    </div>
  );
}

export function StatTile({
  label,
  value,
  hint,
}: {
  label: string;
  value: ReactNode;
  hint?: string;
}) {
  return (
    <div className="rounded-lg border border-border-subtle bg-surface-raised p-4">
      <p className="text-caption uppercase tracking-wide text-content-muted">{label}</p>
      <p className="mt-1 text-heading-sm font-semibold">{value}</p>
      {hint ? <p className="mt-1 text-caption text-content-muted">{hint}</p> : null}
    </div>
  );
}

/** A consistent banner for the result of a mutation. */
export function Result({ error, notice }: { error?: string; notice?: string }) {
  if (error) {
    return (
      <SurfaceNotice tone="danger" title="That did not work">
        {error}
      </SurfaceNotice>
    );
  }
  if (notice) return <SurfaceNotice tone="success" title={notice} />;
  return null;
}

/** Formats a decimal string for display without touching its precision. */
export function money(value: string, currency = 'USD'): string {
  const [whole = '0', fraction = '00'] = value.split('.');
  const grouped = whole.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  return `${currency === 'USD' ? '$' : `${currency} `}${grouped}.${fraction.slice(0, 2)}`;
}

export function percent(rate: string): string {
  return `${(Number(rate) * 100).toFixed((Number(rate) * 100) % 1 === 0 ? 0 : 2)}%`;
}

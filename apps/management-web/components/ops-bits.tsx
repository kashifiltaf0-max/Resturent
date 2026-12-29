'use client';

import { Badge, cn } from '@restaurant-os/ui';
import { useEffect, useState } from 'react';

/**
 * The small pieces the operations screens share.
 *
 * Two decisions live here so every screen makes them the same way:
 *
 *  - **Time is read from a clock that only moves on refresh.** Reading `Date.now()` during render
 *    would make the render impure, and two identical renders would show different ages.
 *  - **Lateness is a colour, not a number to interpret.** A ticket past its estimate is amber; twice
 *    past it is red. On a pass, that distinction is the whole conversation.
 */
export function useOpsClock(reload: () => Promise<void>, intervalMs = 15_000) {
  const [now, setNow] = useState<number | null>(null);

  useEffect(() => {
    const tick = () => {
      setNow(Date.now());
      void reload();
    };
    tick();
    const timer = window.setInterval(tick, intervalMs);
    return () => window.clearInterval(timer);
  }, [reload, intervalMs]);

  return now;
}

export function ageMinutes(iso: string, now: number | null): number | null {
  if (now === null) return null;
  return Math.max(0, Math.floor((now - new Date(iso).getTime()) / 60_000));
}

export function latenessTone(
  minutes: number | null,
  estimate: number,
): 'neutral' | 'warning' | 'danger' {
  if (minutes === null) return 'neutral';
  if (minutes > estimate * 2) return 'danger';
  if (minutes > estimate) return 'warning';
  return 'neutral';
}

export function AgeChip({ minutes, estimate }: { minutes: number | null; estimate?: number }) {
  const tone = estimate === undefined ? 'neutral' : latenessTone(minutes, estimate);
  return (
    <span
      className={cn(
        'rounded-full px-2 py-0.5 text-caption tabular-nums',
        tone === 'danger'
          ? 'bg-intent-danger-bg text-intent-danger-fg'
          : tone === 'warning'
            ? 'bg-intent-warning-bg text-intent-warning-fg'
            : 'bg-surface-sunken text-content-muted',
      )}
    >
      {minutes === null ? '—' : `${minutes} min`}
      {estimate === undefined ? '' : ` / ${estimate}`}
    </span>
  );
}

export function StatTile({
  label,
  value,
  hint,
  tone = 'neutral',
}: {
  label: string;
  value: string | number;
  hint?: string;
  tone?: 'neutral' | 'warning' | 'danger' | 'success';
}) {
  return (
    <div
      className={cn(
        'rounded-lg border p-4',
        tone === 'danger'
          ? 'border-intent-danger-border bg-intent-danger-bg'
          : tone === 'warning'
            ? 'border-intent-warning-border bg-intent-warning-bg'
            : tone === 'success'
              ? 'border-intent-success-border bg-intent-success-bg'
              : 'border-border-subtle bg-surface-raised',
      )}
    >
      <p className="text-caption text-content-muted">{label}</p>
      <p className="mt-1 text-heading-sm font-semibold tabular-nums">{value}</p>
      {hint ? <p className="mt-1 text-caption text-content-muted">{hint}</p> : null}
    </div>
  );
}

export function SeverityBadge({ severity }: { severity: 'info' | 'warning' | 'critical' }) {
  return (
    <Badge tone={severity === 'critical' ? 'danger' : severity === 'warning' ? 'warning' : 'info'}>
      {severity}
    </Badge>
  );
}

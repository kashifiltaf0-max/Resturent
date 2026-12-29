import type { ComponentProps } from 'react';

import { cn } from './cn';

export type BadgeTone = 'neutral' | 'brand' | 'success' | 'warning' | 'danger' | 'info';

const tones: Record<BadgeTone, string> = {
  neutral: 'bg-surface-sunken text-content-secondary border-border-subtle',
  brand:
    'bg-ember-50 text-ember-700 border-ember-100 dark:bg-ember-950 dark:text-ember-200 dark:border-ember-800',
  success: 'bg-intent-success-bg text-intent-success-fg border-intent-success-border',
  warning: 'bg-intent-warning-bg text-intent-warning-fg border-intent-warning-border',
  danger: 'bg-intent-danger-bg text-intent-danger-fg border-intent-danger-border',
  info: 'bg-intent-info-bg text-intent-info-fg border-intent-info-border',
};

export interface BadgeProps extends ComponentProps<'span'> {
  tone?: BadgeTone;
}

/** Small, non-interactive status label (order states, stock levels, integration health). */
export function Badge({ tone = 'neutral', className, children, ...props }: BadgeProps) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-caption font-medium',
        tones[tone],
        className,
      )}
      {...props}
    >
      {children}
    </span>
  );
}

import type { ComponentProps } from 'react';

import { cn } from './cn';
import type { BadgeTone } from './badge';

const tones: Record<Exclude<BadgeTone, 'neutral' | 'brand'>, string> = {
  success: 'border-intent-success-border bg-intent-success-bg text-intent-success-fg',
  warning: 'border-intent-warning-border bg-intent-warning-bg text-intent-warning-fg',
  danger: 'border-intent-danger-border bg-intent-danger-bg text-intent-danger-fg',
  info: 'border-intent-info-border bg-intent-info-bg text-intent-info-fg',
};

export interface SurfaceNoticeProps extends ComponentProps<'div'> {
  tone?: keyof typeof tones;
  title: string;
}

/** Inline page/section message for empty states, degraded dependencies and blocking errors. */
export function SurfaceNotice({
  tone = 'info',
  title,
  className,
  children,
  ...props
}: SurfaceNoticeProps) {
  return (
    <div
      role="status"
      className={cn('rounded-md border px-4 py-3 text-body-sm', tones[tone], className)}
      {...props}
    >
      <p className="font-medium">{title}</p>
      {children ? <div className="mt-1 text-body-sm opacity-90">{children}</div> : null}
    </div>
  );
}

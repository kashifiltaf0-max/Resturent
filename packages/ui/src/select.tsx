import type { ComponentProps } from 'react';

import { cn } from './cn';

export type SelectProps = ComponentProps<'select'>;

/** Native select, styled to match `Input`. Native wins on mobile, accessibility and keyboard. */
export function Select({ className, children, ...props }: SelectProps) {
  return (
    <select
      className={cn(
        'h-10 w-full appearance-none rounded-md border border-border-default bg-surface-raised px-3 text-body-sm text-content-primary',
        'bg-[length:16px] bg-[right_0.65rem_center] bg-no-repeat pr-9',
        'focus-visible:border-border-focus focus-visible:outline-2 focus-visible:outline-offset-0 focus-visible:outline-border-focus/35',
        'disabled:cursor-not-allowed disabled:bg-surface-sunken disabled:text-content-muted',
        'aria-[invalid=true]:border-danger-600',
        className,
      )}
      {...props}
    >
      {children}
    </select>
  );
}

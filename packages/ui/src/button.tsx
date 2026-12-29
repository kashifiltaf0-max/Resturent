import type { ComponentProps, ReactNode } from 'react';

import { cn } from './cn';

export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger';
export type ButtonSize = 'sm' | 'md' | 'lg';

const variants: Record<ButtonVariant, string> = {
  primary:
    'bg-ember-600 text-content-on-brand hover:bg-ember-700 active:bg-ember-800 shadow-elevation-1',
  secondary:
    'bg-surface-raised text-content-primary border border-border-default hover:bg-surface-sunken active:bg-surface-sunken',
  ghost: 'bg-transparent text-content-secondary hover:bg-surface-sunken hover:text-content-primary',
  danger: 'bg-danger-600 text-white hover:bg-danger-700 active:bg-danger-700',
};

const base =
  'inline-flex select-none items-center justify-center font-medium transition-colors ' +
  'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-border-focus ' +
  'disabled:cursor-not-allowed disabled:opacity-55';

const sizes: Record<ButtonSize, string> = {
  sm: 'h-8 gap-1.5 px-3 text-body-sm rounded-sm',
  md: 'h-10 gap-2 px-4 text-body-sm rounded-md',
  lg: 'h-12 gap-2 px-6 text-body rounded-md',
};

/**
 * Button styling without the element. Use it when the control has to be a link:
 * `<Link className={buttonStyles({ variant: 'secondary' })}>`. Never nest an `<a>` inside a
 * `<button>` — it is invalid HTML and breaks keyboard and screen-reader semantics.
 */
export function buttonStyles({
  variant = 'primary',
  size = 'md',
}: { variant?: ButtonVariant; size?: ButtonSize } = {}): string {
  return cn(base, variants[variant], sizes[size]);
}

export interface ButtonProps extends ComponentProps<'button'> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  /** Renders a spinner and blocks interaction while preserving button width. */
  loading?: boolean;
  leadingIcon?: ReactNode;
}

export function Button({
  variant = 'primary',
  size = 'md',
  loading = false,
  leadingIcon,
  className,
  children,
  disabled,
  type = 'button',
  ...props
}: ButtonProps) {
  return (
    <button
      type={type}
      // `aria-busy` communicates the pending state to assistive tech; the label stays visible.
      aria-busy={loading || undefined}
      disabled={disabled || loading}
      className={cn(buttonStyles({ variant, size }), className)}
      {...props}
    >
      {loading ? (
        <span
          aria-hidden="true"
          className="size-4 animate-spin rounded-full border-2 border-current border-t-transparent"
        />
      ) : (
        leadingIcon
      )}
      {children}
    </button>
  );
}

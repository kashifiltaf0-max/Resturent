import { useId, type ComponentProps, type ReactNode } from 'react';

import { cn } from './cn';

export interface FieldProps {
  label: string;
  /** Error text replaces the hint and is announced politely. */
  error?: string | undefined;
  hint?: string | undefined;
  required?: boolean;
  children: (props: {
    id: string;
    'aria-invalid': boolean | undefined;
    'aria-describedby': string | undefined;
  }) => ReactNode;
  className?: string;
}

/**
 * Label + control + message wrapper. It owns id/aria wiring so individual inputs stay dumb.
 * Always use `Field` instead of hand-written labels: form accessibility is a project standard.
 */
export function Field({ label, error, hint, required, children, className }: FieldProps) {
  const id = useId();
  const messageId = `${id}-message`;
  const message = error ?? hint;

  return (
    <div className={cn('flex flex-col gap-1.5', className)}>
      <label htmlFor={id} className="text-body-sm font-medium text-content-primary">
        {label}
        {required ? (
          <span aria-hidden="true" className="ml-0.5 text-danger-600">
            *
          </span>
        ) : null}
      </label>
      {children({
        id,
        'aria-invalid': error ? true : undefined,
        'aria-describedby': message ? messageId : undefined,
      })}
      {message ? (
        <p
          id={messageId}
          className={cn(
            'text-caption',
            error ? 'text-danger-700 dark:text-danger-500' : 'text-content-muted',
          )}
        >
          {message}
        </p>
      ) : null}
    </div>
  );
}

export type InputProps = ComponentProps<'input'>;

export function Input({ className, ...props }: InputProps) {
  return (
    <input
      className={cn(
        'h-10 w-full rounded-md border border-border-default bg-surface-raised px-3 text-body-sm text-content-primary',
        'placeholder:text-content-muted',
        'focus-visible:border-border-focus focus-visible:outline-2 focus-visible:outline-offset-0 focus-visible:outline-border-focus/35',
        'disabled:cursor-not-allowed disabled:bg-surface-sunken disabled:text-content-muted',
        'aria-[invalid=true]:border-danger-600',
        className,
      )}
      {...props}
    />
  );
}

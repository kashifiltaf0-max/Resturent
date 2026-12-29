import Link from 'next/link';
import type { ReactNode } from 'react';

/**
 * Split layout for the unauthenticated screens (sign in, register, password reset).
 * The left panel carries the product identity; the right pane holds the single task.
 */
export function AuthLayout({
  title,
  description,
  children,
  footer,
}: {
  title: string;
  description: string;
  children: ReactNode;
  footer?: ReactNode;
}) {
  return (
    <div className="grid min-h-dvh lg:grid-cols-[minmax(0,1fr)_minmax(0,520px)]">
      <aside className="relative hidden flex-col justify-between overflow-hidden bg-sand-950 p-12 text-sand-50 lg:flex">
        <div className="flex items-center gap-3">
          <span className="grid size-10 place-items-center rounded-md bg-ember-600 font-semibold">
            S
          </span>
          <span className="text-body-lg font-semibold">ServeMind</span>
        </div>
        <div className="flex max-w-md flex-col gap-6">
          <h2 className="text-heading-lg font-semibold leading-tight">
            One control plane for every branch, ticket and stock movement.
          </h2>
          <p className="text-body text-sand-300">
            Sign in to manage your restaurants, invite your team and keep each branch inside its own
            boundary.
          </p>
        </div>
        <p className="text-caption text-sand-400">
          Restaurant OS · platform foundation · milestone M1
        </p>
      </aside>

      <main className="flex flex-col justify-center px-6 py-12 sm:px-10">
        <div className="mx-auto w-full max-w-sm">
          <Link href="/" className="mb-8 flex items-center gap-3 lg:hidden">
            <span className="grid size-9 place-items-center rounded-md bg-ember-600 text-body-sm font-semibold text-content-on-brand">
              S
            </span>
            <span className="text-body font-semibold">ServeMind</span>
          </Link>
          <header className="mb-6 flex flex-col gap-2">
            <h1 className="text-heading-md font-semibold tracking-tight">{title}</h1>
            <p className="text-body-sm text-content-muted">{description}</p>
          </header>
          {children}
          {footer ? <div className="mt-6 text-body-sm text-content-muted">{footer}</div> : null}
        </div>
      </main>
    </div>
  );
}

/** Consistent error display for form submissions and failed loads. */
export function FormError({ message }: { message: string | null }) {
  if (!message) return null;
  return (
    <p
      role="alert"
      className="rounded-md border border-intent-danger-border bg-intent-danger-bg px-3 py-2 text-body-sm text-intent-danger-fg"
    >
      {message}
    </p>
  );
}

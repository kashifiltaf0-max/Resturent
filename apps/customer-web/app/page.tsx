import { buttonStyles } from '@restaurant-os/ui';
import Link from 'next/link';

/**
 * The guest app's front door.
 *
 * A guest never arrives here on purpose — they scan the code on their table and land under
 * `/t/<token>`. This page exists for two real cases: someone opened the site by hand, and someone
 * needs to be told what to do when their code did not work.
 */
export default function GuestHomePage() {
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-md flex-col justify-center gap-8 px-6 py-12">
      <header className="flex flex-col gap-3">
        <span className="flex items-center gap-2 text-body-sm font-semibold tracking-tight text-content-secondary">
          <span className="size-2.5 rounded-full bg-ember-500" aria-hidden="true" />
          ServeMind
        </span>
        <h1 className="text-heading-lg font-semibold tracking-tight">Order from your table</h1>
        <p className="text-body-sm text-content-secondary">
          Scan the QR code on your table to see the menu and send your order straight to the
          kitchen.
        </p>
      </header>

      <ol className="flex flex-col gap-3">
        {[
          ['Scan', 'Open the camera on your phone and point it at the code on the table.'],
          ['Choose', 'Browse the menu, pick your options and build your basket.'],
          ['Send', 'Review the total — service charge and tax included — and place the order.'],
          ['Track', 'Watch the order move from received to served, without asking anyone.'],
        ].map(([title, body], index) => (
          <li key={title} className="flex gap-3">
            <span className="grid size-7 shrink-0 place-items-center rounded-full bg-surface-sunken text-caption font-semibold">
              {index + 1}
            </span>
            <div>
              <p className="text-body-sm font-medium">{title}</p>
              <p className="text-caption text-content-muted">{body}</p>
            </div>
          </li>
        ))}
      </ol>

      <div className="rounded-lg border border-border-subtle bg-surface-raised px-4 py-3">
        <p className="text-body-sm font-medium">Code not working?</p>
        <p className="mt-1 text-body-sm text-content-muted">
          Codes are retired when a table is re-printed. Ask a member of staff for the current one.
        </p>
      </div>

      <Link href="/design" className={buttonStyles({ variant: 'ghost', size: 'sm' })}>
        Design system reference
      </Link>
    </main>
  );
}

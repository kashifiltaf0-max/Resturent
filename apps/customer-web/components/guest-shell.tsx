'use client';

import { Badge, SurfaceNotice } from '@restaurant-os/ui';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import type { ReactNode } from 'react';

import { CartProvider, useCart } from './cart-context';
import { GuestProvider, useGuest } from './guest-context';

/**
 * The frame around every guest screen: who you are ordering from, which table you are at, and one
 * obvious way back to your basket.
 *
 * The header stays short on purpose — on a phone at a table, the menu is the page, not the chrome.
 */
export function GuestShell({ token, children }: { token: string; children: ReactNode }) {
  return (
    <GuestProvider token={token}>
      <CartProvider token={token}>
        <div className="flex min-h-dvh flex-col bg-surface-base">
          <Header token={token} />
          <main id="main" className="mx-auto w-full max-w-2xl flex-1 px-4 pb-28 pt-4">
            <SessionGate token={token}>{children}</SessionGate>
          </main>
          <CartBarWrapper token={token} />
        </div>
      </CartProvider>
    </GuestProvider>
  );
}

function Header({ token }: { token: string }) {
  const { table, loading, error } = useGuest();
  const pathname = usePathname();
  const isLanding = pathname === `/t/${token}`;

  return (
    <header className="sticky top-0 z-20 border-b border-border-subtle bg-surface-base/95 backdrop-blur">
      <div className="mx-auto flex w-full max-w-2xl items-center gap-3 px-4 py-3">
        {isLanding ? (
          <span className="grid size-9 place-items-center rounded-md bg-ember-600 text-body-sm font-semibold text-content-on-brand">
            {table?.restaurant.name.slice(0, 1) ?? 'S'}
          </span>
        ) : (
          <Link
            href={`/t/${token}`}
            aria-label="Back to the restaurant"
            className="grid size-9 place-items-center rounded-md border border-border-default text-body"
          >
            ←
          </Link>
        )}
        <div className="min-w-0 flex-1">
          <p className="truncate text-body-sm font-semibold">
            {table?.restaurant.name ?? (loading ? 'Loading…' : 'Your table')}
          </p>
          <p className="truncate text-caption text-content-muted">
            {table
              ? `${table.branch.name}${table.table.area ? ` · ${table.table.area}` : ''}`
              : ' '}
          </p>
        </div>
        {table ? <Badge tone="brand">Table {table.table.name}</Badge> : null}
      </div>
      {error ? (
        <div className="mx-auto w-full max-w-2xl px-4 pb-3">
          <SurfaceNotice tone="danger" title="This table is not taking orders">
            {error}
          </SurfaceNotice>
        </div>
      ) : null}
    </header>
  );
}

/**
 * Blocks the ordering screens until the table is resolved.
 *
 * A guest who scans a retired code should see one clear sentence, not a menu that fails when they tap
 * "Add".
 */
function SessionGate({ token, children }: { token: string; children: ReactNode }) {
  const { table, loading, error } = useGuest();
  const pathname = usePathname();

  if (loading) {
    return (
      <div className="flex flex-col gap-3" aria-busy="true" aria-live="polite">
        <div className="h-24 animate-pulse rounded-lg bg-surface-sunken" />
        <div className="h-16 animate-pulse rounded-lg bg-surface-sunken" />
        <div className="h-16 animate-pulse rounded-lg bg-surface-sunken" />
        <span className="sr-only">Loading your table…</span>
      </div>
    );
  }

  if (!table || error) {
    // The header already explains the failure; the landing page is the only screen that renders.
    if (pathname === `/t/${token}`) return <>{children}</>;
    return (
      <SurfaceNotice tone="danger" title="We could not open this table">
        Ask a member of staff for a fresh QR code, or try scanning again.
      </SurfaceNotice>
    );
  }

  return <>{children}</>;
}

/** The basket summary that follows the guest from screen to screen. */
function CartBarWrapper({ token }: { token: string }) {
  const { count } = useCart();
  const pathname = usePathname();
  const hidden =
    pathname.endsWith('/cart') || pathname.includes('/order/') || pathname.endsWith('/checkout');
  if (count === 0 || hidden) return null;

  return (
    <div className="fixed inset-x-0 bottom-0 z-20 border-t border-border-subtle bg-surface-raised/95 px-4 py-3 backdrop-blur">
      <div className="mx-auto flex w-full max-w-2xl items-center justify-between gap-3">
        <p className="text-body-sm text-content-secondary">
          {count} {count === 1 ? 'item' : 'items'} in your basket
        </p>
        <Link
          href={`/t/${token}/cart`}
          className="inline-flex h-10 items-center rounded-md bg-ember-600 px-4 text-body-sm font-medium text-content-on-brand"
        >
          View basket
        </Link>
      </div>
    </div>
  );
}

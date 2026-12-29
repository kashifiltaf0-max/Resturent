'use client';

import type { PublicMenu, PublicMenuItem } from '@restaurant-os/contracts';
import { Badge, buttonStyles, cn } from '@restaurant-os/ui';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { useMemo, useState } from 'react';

import { useCart } from '@/components/cart-context';
import { useGuest } from '@/components/guest-context';
import { EmptyState, ErrorBlock, LoadingBlock } from '@/components/guest-ui';
import { api } from '@/lib/api';
import { money } from '@/lib/money';
import { useResource } from '@/lib/use-resource';

/**
 * Screens 2 and 3 — the menu, and browsing it by category.
 *
 * A category strip that sticks under the header, sections in the same order as the strip, and the
 * price next to every name. Items that need choices say "from" and open their own screen; items that
 * do not can be added with one tap, in place, without losing the scroll position.
 */
export default function MenuPage() {
  const params = useParams<{ token: string }>();
  const token = params.token;
  const router = useRouter();
  const { currency } = useGuest();
  const cart = useCart();

  const menu = useResource<PublicMenu>(
    () => api.get<PublicMenu>(`/public/tables/${token}/menu`),
    [token],
  );
  const [activeCategory, setActiveCategory] = useState<string | null>(null);
  const [added, setAdded] = useState<string | null>(null);

  const categories = useMemo(
    () => (menu.data?.categories ?? []).filter((category) => category.items.length > 0),
    [menu.data],
  );

  if (menu.loading) return <LoadingBlock label="Loading the menu…" rows={4} />;
  if (menu.error) {
    return (
      <ErrorBlock
        title="The menu is not available"
        message={menu.error}
        onRetry={() => void menu.reload()}
      />
    );
  }
  if (!menu.data) return null;

  if (categories.length === 0) {
    return (
      <EmptyState
        title="Nothing on the menu right now"
        action={
          <Link href={`/t/${token}`} className={buttonStyles()}>
            Back
          </Link>
        }
      >
        The kitchen has not published any dishes today. Please ask a member of staff.
      </EmptyState>
    );
  }

  const quickAdd = (item: PublicMenuItem) => {
    cart.add({
      productId: item.id,
      variantId: item.variants.find((variant) => variant.isDefault)?.id ?? null,
      modifierIds: [],
      quantity: 1,
      notes: null,
      name: item.name,
      variantName: item.variants.find((variant) => variant.isDefault)?.name ?? null,
      modifierNames: [],
    });
    setAdded(item.id);
    window.setTimeout(() => setAdded((current) => (current === item.id ? null : current)), 1600);
  };

  return (
    <div className="flex flex-col gap-4">
      {!menu.data.branch.isOpenNow ? (
        <p className="rounded-lg bg-intent-warning-bg px-4 py-3 text-body-sm text-intent-warning-fg">
          The kitchen is closed. You can still browse, but orders may be declined.
        </p>
      ) : null}

      <nav
        aria-label="Menu categories"
        className="sticky top-[57px] z-10 -mx-4 bg-surface-base/95 px-4 py-2 backdrop-blur"
      >
        <ul className="flex gap-2 overflow-x-auto pb-1">
          {categories.map((category) => {
            const active = (activeCategory ?? categories[0]?.id) === category.id;
            return (
              <li key={category.id}>
                <a
                  href={`#category-${category.id}`}
                  onClick={() => setActiveCategory(category.id)}
                  aria-current={active ? 'true' : undefined}
                  className={cn(
                    'inline-flex h-9 items-center whitespace-nowrap rounded-full border px-3 text-body-sm',
                    active
                      ? 'border-ember-600 bg-ember-600 text-content-on-brand'
                      : 'border-border-default text-content-secondary',
                  )}
                >
                  {category.name}
                </a>
              </li>
            );
          })}
        </ul>
      </nav>

      {categories.map((category) => (
        <section key={category.id} id={`category-${category.id}`} className="scroll-mt-32">
          <h2 className="mb-2 text-body font-semibold">{category.name}</h2>
          {category.description ? (
            <p className="mb-2 text-body-sm text-content-muted">{category.description}</p>
          ) : null}
          <ul className="flex flex-col gap-2">
            {category.items.map((item) => {
              const needsChoices = item.variants.length > 0 || item.modifierGroups.length > 0;
              const from = item.variants.length
                ? item.variants.reduce(
                    (min, variant) => (Number(variant.price) < Number(min) ? variant.price : min),
                    item.variants[0]!.price,
                  )
                : item.price;

              return (
                <li
                  key={item.id}
                  className={cn(
                    'flex gap-3 rounded-lg border border-border-subtle bg-surface-raised p-3',
                    !item.isAvailable && 'opacity-60',
                  )}
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-start justify-between gap-2">
                      <h3 className="text-body-sm font-medium">{item.name}</h3>
                      <p className="whitespace-nowrap text-body-sm tabular-nums">
                        {item.variants.length ? 'from ' : ''}
                        {money(from, currency)}
                      </p>
                    </div>
                    {item.description ? (
                      <p className="mt-0.5 line-clamp-2 text-caption text-content-muted">
                        {item.description}
                      </p>
                    ) : null}
                    {!item.isAvailable ? (
                      <Badge tone="warning" className="mt-1">
                        Sold out
                      </Badge>
                    ) : null}
                  </div>

                  {item.isAvailable ? (
                    needsChoices ? (
                      <button
                        type="button"
                        onClick={() => router.push(`/t/${token}/item/${item.id}`)}
                        className="h-11 shrink-0 rounded-md border border-border-default px-3 text-body-sm"
                      >
                        Choose
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => quickAdd(item)}
                        className="h-11 shrink-0 rounded-md bg-ember-600 px-3 text-body-sm font-medium text-content-on-brand"
                      >
                        {added === item.id ? 'Added' : 'Add'}
                      </button>
                    )
                  ) : null}
                </li>
              );
            })}
          </ul>
        </section>
      ))}

      {/* Announced, not just drawn: a sighted guest sees "Added", a screen reader hears it. */}
      <p className="sr-only" role="status" aria-live="polite">
        {added ? 'Added to your basket.' : ''}
      </p>
    </div>
  );
}

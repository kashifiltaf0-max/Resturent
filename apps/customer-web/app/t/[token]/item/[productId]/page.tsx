'use client';

import type { PublicMenu, PublicMenuItem } from '@restaurant-os/contracts';
import { Badge, Button, buttonStyles, cn } from '@restaurant-os/ui';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { useMemo, useState } from 'react';

import { useCart } from '@/components/cart-context';
import { useGuest } from '@/components/guest-context';
import { EmptyState, ErrorBlock, LoadingBlock, QuantityStepper } from '@/components/guest-ui';
import { api } from '@/lib/api';
import { money } from '@/lib/money';
import { useResource } from '@/lib/use-resource';

/**
 * Screens 4 and 5 — product detail and the choice of variations and add-ons.
 *
 * Both live on one screen on purpose: a guest who taps a dish has already decided to order it, and
 * sending them to a second page to pick a portion adds a tap and a load for no information. The
 * screen is ordered the way the decision is made — what it is, how big, what to add, how many.
 *
 * Nothing here sends a price. The chosen ids go into the basket; the server prices them.
 */
export default function ItemPage() {
  const params = useParams<{ token: string; productId: string }>();
  const { token, productId } = params;
  const router = useRouter();
  const cart = useCart();
  const { currency } = useGuest();

  const menu = useResource<PublicMenu>(
    () => api.get<PublicMenu>(`/public/tables/${token}/menu`),
    [token],
  );

  const item = useMemo<PublicMenuItem | null>(() => {
    for (const category of menu.data?.categories ?? []) {
      const found = category.items.find((entry) => entry.id === productId);
      if (found) return found;
    }
    return null;
  }, [menu.data, productId]);

  if (menu.loading) return <LoadingBlock label="Loading this dish…" rows={3} />;
  if (menu.error) {
    return (
      <ErrorBlock
        title="Could not load this dish"
        message={menu.error}
        onRetry={() => void menu.reload()}
      />
    );
  }
  if (!item) {
    return (
      <EmptyState
        title="This dish is no longer on the menu"
        action={
          <Link href={`/t/${token}/menu`} className={buttonStyles()}>
            Back to the menu
          </Link>
        }
      />
    );
  }

  return (
    <ItemForm
      key={item.id}
      item={item}
      currency={currency}
      onAdded={() => router.push(`/t/${token}/menu`)}
      cart={cart}
    />
  );
}

function ItemForm({
  item,
  currency,
  cart,
  onAdded,
}: {
  item: PublicMenuItem;
  currency: string;
  cart: ReturnType<typeof useCart>;
  onAdded: () => void;
}) {
  const defaultVariant = item.variants.find((variant) => variant.isDefault) ?? item.variants[0];
  const [variantId, setVariantId] = useState<string | null>(defaultVariant?.id ?? null);
  const [selected, setSelected] = useState<Record<string, string[]>>({});
  const [quantity, setQuantity] = useState(1);
  const [notes, setNotes] = useState('');

  const chosenModifiers = useMemo(() => Object.values(selected).flat(), [selected]);

  /** Display only. The basket's totals come back from the server's quote. */
  const unitPrice = useMemo(() => {
    const base = item.variants.find((variant) => variant.id === variantId)?.price ?? item.price;
    const deltas = item.modifierGroups
      .flatMap((group) => group.modifiers)
      .filter((modifier) => chosenModifiers.includes(modifier.id))
      .reduce((sum, modifier) => sum + Number(modifier.priceDelta), 0);
    return base ? String(Number(base) + deltas) : '0';
  }, [item, variantId, chosenModifiers]);

  const toggle = (groupId: string, modifierId: string, maxSelect: number) => {
    setSelected((current) => {
      const group = current[groupId] ?? [];
      if (group.includes(modifierId)) {
        return { ...current, [groupId]: group.filter((id) => id !== modifierId) };
      }
      // A single-choice group replaces rather than accumulates; a multi-choice group caps at max.
      if (maxSelect === 1) return { ...current, [groupId]: [modifierId] };
      if (group.length >= maxSelect) return current;
      return { ...current, [groupId]: [...group, modifierId] };
    });
  };

  const unmet = item.modifierGroups.filter(
    (group) => group.isRequired && (selected[group.id]?.length ?? 0) < Math.max(1, group.minSelect),
  );

  const add = () => {
    if (unmet.length > 0) return;
    const variant = item.variants.find((entry) => entry.id === variantId) ?? null;
    const modifierNames = item.modifierGroups
      .flatMap((group) => group.modifiers)
      .filter((modifier) => chosenModifiers.includes(modifier.id))
      .map((modifier) => modifier.name);

    cart.add({
      productId: item.id,
      variantId: variant?.id ?? null,
      modifierIds: chosenModifiers,
      quantity,
      notes: notes.trim() ? notes.trim() : null,
      name: item.name,
      variantName: variant?.name ?? null,
      modifierNames,
    });
    onAdded();
  };

  return (
    <div className="flex flex-col gap-5">
      {item.imageUrl ? (
        <img
          src={item.imageUrl}
          alt={item.name}
          className="aspect-[4/3] w-full rounded-lg object-cover"
        />
      ) : null}

      <header className="flex flex-col gap-1">
        <div className="flex items-start justify-between gap-3">
          <h1 className="text-heading font-semibold">{item.name}</h1>
          <p className="whitespace-nowrap text-heading font-semibold tabular-nums">
            {money(unitPrice, currency)}
          </p>
        </div>
        {item.description ? (
          <p className="text-body-sm text-content-secondary">{item.description}</p>
        ) : null}
        {!item.isAvailable ? <Badge tone="warning">Sold out</Badge> : null}
      </header>

      {item.variants.length > 0 ? (
        <fieldset className="flex flex-col gap-2">
          <legend className="mb-1 text-body-sm font-semibold">
            Portion <span className="font-normal text-content-muted">(choose one)</span>
          </legend>
          {item.variants.map((variant) => (
            <label
              key={variant.id}
              className={cn(
                'flex cursor-pointer items-center justify-between gap-3 rounded-md border px-3 py-3',
                variantId === variant.id
                  ? 'border-ember-600 bg-surface-sunken'
                  : 'border-border-default',
              )}
            >
              <span className="flex items-center gap-3">
                <input
                  type="radio"
                  name="variant"
                  value={variant.id}
                  checked={variantId === variant.id}
                  onChange={() => setVariantId(variant.id)}
                  className="size-4 accent-ember-600"
                />
                <span className="text-body-sm">{variant.name}</span>
              </span>
              <span className="text-body-sm tabular-nums">{money(variant.price, currency)}</span>
            </label>
          ))}
        </fieldset>
      ) : null}

      {item.modifierGroups.map((group) => {
        const chosen = selected[group.id] ?? [];
        const rule =
          group.maxSelect === 1
            ? 'choose one'
            : `choose up to ${group.maxSelect}${group.minSelect > 0 ? `, at least ${group.minSelect}` : ''}`;

        return (
          <fieldset key={group.id} className="flex flex-col gap-2">
            <legend className="mb-1 text-body-sm font-semibold">
              {group.name}{' '}
              <span className="font-normal text-content-muted">
                ({group.isRequired ? 'required' : 'optional'} · {rule})
              </span>
            </legend>
            {group.modifiers.map((modifier) => {
              const checked = chosen.includes(modifier.id);
              return (
                <label
                  key={modifier.id}
                  className={cn(
                    'flex cursor-pointer items-center justify-between gap-3 rounded-md border px-3 py-3',
                    checked ? 'border-ember-600 bg-surface-sunken' : 'border-border-default',
                  )}
                >
                  <span className="flex items-center gap-3">
                    <input
                      type={group.maxSelect === 1 ? 'radio' : 'checkbox'}
                      name={`group-${group.id}`}
                      checked={checked}
                      onChange={() => toggle(group.id, modifier.id, group.maxSelect)}
                      className="size-4 accent-ember-600"
                    />
                    <span className="text-body-sm">{modifier.name}</span>
                  </span>
                  <span className="text-body-sm tabular-nums text-content-secondary">
                    {Number(modifier.priceDelta) === 0
                      ? 'Free'
                      : `+ ${money(modifier.priceDelta, currency)}`}
                  </span>
                </label>
              );
            })}
          </fieldset>
        );
      })}

      <label className="flex flex-col gap-1">
        <span className="text-body-sm font-semibold">Anything the kitchen should know?</span>
        <textarea
          value={notes}
          onChange={(event) => setNotes(event.target.value)}
          maxLength={200}
          rows={2}
          placeholder="No onions, extra spicy…"
          className="rounded-md border border-border-default bg-surface-raised px-3 py-2 text-body-sm"
        />
      </label>

      <div className="flex items-center justify-between gap-3">
        <QuantityStepper value={quantity} onChange={setQuantity} label={item.name} />
        <p className="text-body font-semibold tabular-nums">
          {money(String(Number(unitPrice) * quantity), currency)}
        </p>
      </div>

      {unmet.length > 0 ? (
        <p role="status" className="text-body-sm text-intent-warning-fg">
          Choose {unmet.map((group) => group.name).join(', ')} before adding this.
        </p>
      ) : null}

      <Button size="lg" onClick={add} disabled={!item.isAvailable || unmet.length > 0}>
        Add {quantity > 1 ? `${quantity} ` : ''}to basket
      </Button>
    </div>
  );
}

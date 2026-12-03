/**
 * The guest's basket, kept in the browser.
 *
 * There is deliberately no server-side cart in this milestone: the order is the only thing that
 * needs a durable record, and a cart row that expires is a row that needs cleaning up. The basket
 * lives in `localStorage` under the table's token, and every number the guest sees comes back from
 * `POST /public/tables/:token/quote`, which prices it server-side.
 *
 * A line's identity is "what the kitchen would need to distinguish it": the product, the variant, the
 * chosen options and the note. Two identical lines merge; two with different sauces do not.
 */
import type { BasketLineRequest } from '@restaurant-os/contracts';

export interface CartLine extends BasketLineRequest {
  /** Presentation only — the server re-resolves the name and price at quote and checkout. */
  name: string;
  variantName: string | null;
  modifierNames: string[];
}

export interface Cart {
  lines: CartLine[];
  orderType: 'dine_in' | 'takeaway';
  guestNotes: string;
}

const EMPTY: Cart = { lines: [], orderType: 'dine_in', guestNotes: '' };

const storageKey = (tableToken: string) => `servemind.cart.${tableToken}`;

export function lineKey(
  line: Pick<CartLine, 'productId' | 'variantId' | 'modifierIds' | 'notes'>,
): string {
  const modifiers = [...(line.modifierIds ?? [])].sort().join(',');
  return [line.productId, line.variantId ?? '', modifiers, line.notes ?? ''].join('|');
}

export function readCart(tableToken: string): Cart {
  if (typeof window === 'undefined') return EMPTY;
  try {
    const raw = window.localStorage.getItem(storageKey(tableToken));
    if (!raw) return EMPTY;
    const parsed = JSON.parse(raw) as Partial<Cart>;
    return {
      lines: Array.isArray(parsed.lines) ? (parsed.lines as CartLine[]) : [],
      orderType: parsed.orderType === 'takeaway' ? 'takeaway' : 'dine_in',
      guestNotes: typeof parsed.guestNotes === 'string' ? parsed.guestNotes : '',
    };
  } catch {
    // A corrupted blob is not worth a broken page: start clean.
    return EMPTY;
  }
}

export function writeCart(tableToken: string, cart: Cart): void {
  if (typeof window === 'undefined') return;
  try {
    if (cart.lines.length === 0 && !cart.guestNotes) {
      window.localStorage.removeItem(storageKey(tableToken));
      return;
    }
    window.localStorage.setItem(storageKey(tableToken), JSON.stringify(cart));
  } catch {
    // Private mode with storage disabled: the cart still works for this page view.
  }
}

export function clearCart(tableToken: string): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(storageKey(tableToken));
  } catch {
    /* ignore */
  }
}

export function addLine(cart: Cart, line: CartLine): Cart {
  const key = lineKey(line);
  const existing = cart.lines.find((entry) => lineKey(entry) === key);
  if (existing) {
    return {
      ...cart,
      lines: cart.lines.map((entry) =>
        lineKey(entry) === key
          ? { ...entry, quantity: Math.min(50, entry.quantity + line.quantity) }
          : entry,
      ),
    };
  }
  return { ...cart, lines: [...cart.lines, line] };
}

export function setQuantity(cart: Cart, key: string, quantity: number): Cart {
  if (quantity <= 0) return { ...cart, lines: cart.lines.filter((line) => lineKey(line) !== key) };
  return {
    ...cart,
    lines: cart.lines.map((line) =>
      lineKey(line) === key ? { ...line, quantity: Math.min(50, quantity) } : line,
    ),
  };
}

export function totalItems(cart: Cart): number {
  return cart.lines.reduce((count, line) => count + line.quantity, 0);
}

/** Strips presentation fields before the basket goes to the server. */
export function toRequestLines(cart: Cart): BasketLineRequest[] {
  return cart.lines.map((line) => ({
    productId: line.productId,
    variantId: line.variantId ?? null,
    modifierIds: line.modifierIds ?? [],
    quantity: line.quantity,
    notes: line.notes ?? null,
  }));
}

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import {
  addLine,
  clearCart,
  lineKey,
  readCart,
  setQuantity,
  toRequestLines,
  totalItems,
  writeCart,
  type Cart,
  type CartLine,
} from '../lib/cart';

const line = (overrides: Partial<CartLine> = {}): CartLine => ({
  productId: 'product-1',
  variantId: null,
  modifierIds: [],
  notes: null,
  quantity: 1,
  name: 'Seekh Kebab',
  variantName: null,
  modifierNames: [],
  ...overrides,
});

const empty: Cart = { lines: [], orderType: 'dine_in', guestNotes: '' };

describe('cart line identity', () => {
  it('merges lines the kitchen cannot tell apart and keeps the others separate', () => {
    // Same product, no variant, no options, no note → same line, regardless of modifier order.
    expect(lineKey(line())).toBe(lineKey(line({ name: 'Renamed on the server' })));
    expect(lineKey(line({ modifierIds: ['a', 'b'] }))).toBe(
      lineKey(line({ modifierIds: ['b', 'a'] })),
    );
    // Different sauce, different note, different variant → different lines.
    expect(lineKey(line({ modifierIds: ['a'] }))).not.toBe(lineKey(line({ modifierIds: ['b'] })));
    expect(lineKey(line({ notes: 'no onions' }))).not.toBe(lineKey(line()));
    expect(lineKey(line({ variantId: 'v-1' }))).not.toBe(lineKey(line()));
  });
});

describe('cart mutations', () => {
  it('adds a new line, then merges a second identical one up to the per-line cap', () => {
    const once = addLine(empty, line({ quantity: 2 }));
    expect(once.lines).toHaveLength(1);
    expect(totalItems(once)).toBe(2);

    const twice = addLine(once, line({ quantity: 49 }));
    expect(twice.lines).toHaveLength(1);
    // 2 + 49 = 51 is capped at 50: one line can never become an unbounded order.
    expect(totalItems(twice)).toBe(50);
  });

  it('keeps two lines that differ by option apart', () => {
    const withSauce = addLine(empty, line({ modifierIds: ['mild'] }));
    const mixed = addLine(withSauce, line({ modifierIds: ['hot'] }));
    expect(mixed.lines).toHaveLength(2);
    expect(totalItems(mixed)).toBe(2);
  });

  it('changes quantity by line key, removing the line at zero or below, and capping at 50', () => {
    const cart = addLine(addLine(empty, line({ productId: 'p1' })), line({ productId: 'p2' }));
    const key = lineKey(cart.lines[0]!);

    const bumped = setQuantity(cart, key, 3);
    expect(bumped.lines.find((entry) => lineKey(entry) === key)?.quantity).toBe(3);

    const capped = setQuantity(cart, key, 500);
    expect(capped.lines.find((entry) => lineKey(entry) === key)?.quantity).toBe(50);

    const removed = setQuantity(cart, key, 0);
    expect(removed.lines).toHaveLength(1);
    expect(removed.lines[0]?.productId).toBe('p2');

    // A negative quantity behaves like zero rather than creating a negative line.
    expect(setQuantity(cart, key, -2).lines).toHaveLength(1);
  });
});

describe('checkout payload', () => {
  it('strips presentation fields: the server receives ids and quantities only', () => {
    const cart = addLine(empty, line({ quantity: 2, modifierIds: ['m1'], notes: 'extra spicy' }));
    const payload = toRequestLines(cart);
    expect(payload).toEqual([
      {
        productId: 'product-1',
        variantId: null,
        modifierIds: ['m1'],
        quantity: 2,
        notes: 'extra spicy',
      },
    ]);
    expect(Object.keys(payload[0]!)).not.toContain('name');
    expect(Object.keys(payload[0]!)).not.toContain('price');
  });
});

/**
 * The cart is persisted in `localStorage`, which does not exist in the Node test environment.
 * A tiny Map-backed shim gives the storage functions the same observable behaviour a browser has.
 */
function installStorage() {
  const store = new Map<string, string>();
  const storage = {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => void store.set(key, value),
    removeItem: (key: string) => void store.delete(key),
    clear: () => store.clear(),
    key: (index: number) => [...store.keys()][index] ?? null,
    get length() {
      return store.size;
    },
  };
  (globalThis as { window?: unknown }).window = { localStorage: storage };
  return store;
}

describe('cart persistence', () => {
  beforeEach(() => {
    installStorage();
  });

  afterEach(() => {
    delete (globalThis as { window?: unknown }).window;
  });

  it('round-trips a cart under the table token, and clears the key when emptied', () => {
    const cart = addLine(empty, line({ quantity: 2 }));
    writeCart('token-a', cart);
    expect(readCart('token-a')).toEqual(cart);
    // Another table's token sees nothing of it.
    expect(readCart('token-b').lines).toEqual([]);

    clearCart('token-a');
    expect(readCart('token-a').lines).toEqual([]);
  });

  it('drops the storage key when the cart is emptied by writing an empty cart', () => {
    const store = installStorage();
    writeCart('token-a', addLine(empty, line()));
    expect(store.size).toBe(1);
    writeCart('token-a', { lines: [], orderType: 'dine_in', guestNotes: '' });
    expect(store.size).toBe(0);
  });

  it('starts clean rather than throwing when the stored blob is corrupt', () => {
    installStorage().set('servemind.cart.token-a', '{not json');
    expect(readCart('token-a')).toEqual({ lines: [], orderType: 'dine_in', guestNotes: '' });
  });

  it('returns an empty cart and writes nothing when there is no window (server render)', () => {
    delete (globalThis as { window?: unknown }).window;
    expect(readCart('token-a').lines).toEqual([]);
    expect(() => writeCart('token-a', addLine(empty, line()))).not.toThrow();
    expect(() => clearCart('token-a')).not.toThrow();
  });
});

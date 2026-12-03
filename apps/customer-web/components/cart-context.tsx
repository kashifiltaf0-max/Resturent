'use client';

import { createContext, useContext, useMemo, useSyncExternalStore, type ReactNode } from 'react';

import {
  lineKey,
  setQuantity,
  addLine,
  toRequestLines,
  totalItems,
  type Cart,
  type CartLine,
} from '@/lib/cart';
import { mutate, serverSnapshot, snapshotFor, subscribe } from '@/lib/cart-store';

interface CartContextValue {
  cart: Cart;
  count: number;
  add: (line: CartLine) => void;
  setLineQuantity: (key: string, quantity: number) => void;
  remove: (key: string) => void;
  setOrderType: (orderType: 'dine_in' | 'takeaway') => void;
  setGuestNotes: (notes: string) => void;
  clear: () => void;
  requestLines: ReturnType<typeof toRequestLines>;
  lineKey: typeof lineKey;
}

const CartContext = createContext<CartContextValue | null>(null);

/**
 * The basket, bound to one table.
 *
 * State lives in the store in `lib/cart-store.ts`; this component is the React view of it and the
 * single place screens mutate it.
 */
export function CartProvider({ token, children }: { token: string; children: ReactNode }) {
  const cart = useSyncExternalStore(subscribe, () => snapshotFor(token), serverSnapshot);

  const value = useMemo<CartContextValue>(
    () => ({
      cart,
      count: totalItems(cart),
      add: (line) => mutate(token, (existing) => addLine(existing, line)),
      setLineQuantity: (key, quantity) =>
        mutate(token, (existing) => setQuantity(existing, key, quantity)),
      remove: (key) => mutate(token, (existing) => setQuantity(existing, key, 0)),
      setOrderType: (orderType) => mutate(token, (existing) => ({ ...existing, orderType })),
      setGuestNotes: (guestNotes) => mutate(token, (existing) => ({ ...existing, guestNotes })),
      clear: () => mutate(token, () => ({ lines: [], orderType: 'dine_in', guestNotes: '' })),
      requestLines: toRequestLines(cart),
      lineKey,
    }),
    [cart, token],
  );

  return <CartContext.Provider value={value}>{children}</CartContext.Provider>;
}

export function useCart(): CartContextValue {
  const context = useContext(CartContext);
  if (!context) throw new Error('useCart must be used inside <CartProvider>.');
  return context;
}

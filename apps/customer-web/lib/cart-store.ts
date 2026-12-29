/**
 * The basket as an external store.
 *
 * The cart is browser state that must survive navigation and a reload, which makes `localStorage`
 * the source of truth and React a subscriber to it. Reading storage during render would disagree
 * with the server-rendered HTML, so the store is read through `useSyncExternalStore`: React uses the
 * empty server snapshot while hydrating and switches to the stored basket immediately afterwards.
 *
 * Two tabs at the same table stay in step through the `storage` event.
 */
import { readCart, writeCart, type Cart } from './cart';

const EMPTY: Cart = { lines: [], orderType: 'dine_in', guestNotes: '' };

let activeToken: string | null = null;
let current: Cart = EMPTY;
const listeners = new Set<() => void>();

function notify(): void {
  for (const listener of listeners) listener();
}

/** Cached read: returns the same object until something writes, as `useSyncExternalStore` requires. */
export function snapshotFor(token: string): Cart {
  if (token !== activeToken) {
    activeToken = token;
    current = readCart(token);
  }
  return current;
}

export function serverSnapshot(): Cart {
  return EMPTY;
}

export function mutate(token: string, update: (cart: Cart) => Cart): void {
  const base = snapshotFor(token);
  const next = update(base);
  activeToken = token;
  current = next;
  writeCart(token, next);
  notify();
}

export function subscribe(listener: () => void): () => void {
  listeners.add(listener);

  const onStorage = (event: StorageEvent) => {
    if (!activeToken || (event.key !== null && !event.key.endsWith(activeToken))) return;
    current = readCart(activeToken);
    notify();
  };
  window.addEventListener('storage', onStorage);

  return () => {
    listeners.delete(listener);
    window.removeEventListener('storage', onStorage);
  };
}

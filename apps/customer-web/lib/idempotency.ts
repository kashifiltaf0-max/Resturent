/**
 * One key per checkout attempt.
 *
 * The key is created when the guest opens the checkout screen and kept until the order is accepted.
 * A double tap, a retry after a timeout, or a browser reload mid-submit therefore resolves to the
 * same order on the server instead of placing a second one.
 */
const storageKey = (tableToken: string) => `servemind.checkout.${tableToken}`;

export function checkoutKey(tableToken: string): string {
  if (typeof window === 'undefined') return crypto.randomUUID();
  try {
    const existing = window.sessionStorage.getItem(storageKey(tableToken));
    if (existing) return existing;
    const created = crypto.randomUUID();
    window.sessionStorage.setItem(storageKey(tableToken), created);
    return created;
  } catch {
    return crypto.randomUUID();
  }
}

export function resetCheckoutKey(tableToken: string): void {
  if (typeof window === 'undefined') return;
  try {
    window.sessionStorage.removeItem(storageKey(tableToken));
  } catch {
    /* ignore */
  }
}

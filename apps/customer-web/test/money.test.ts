import { afterEach, describe, expect, it } from 'vitest';

import { checkoutKey, resetCheckoutKey } from '../lib/idempotency';
import { money, percent } from '../lib/money';

/**
 * Display formatting only: these functions must never do arithmetic a guest could be charged by.
 * The numbers come from the server as exact decimal strings.
 */
describe('money formatting', () => {
  it('formats a decimal string as currency with at most two decimals', () => {
    const text = money('12.5000', 'USD');
    expect(text).toMatch(/12\.5/);
    expect(text).not.toMatch(/12\.5000/);
    // Whole amounts show no decimals ("summary" formatting, not accounting precision).
    expect(money('10.0000', 'USD')).not.toMatch(/\./);
  });

  it('returns the raw value rather than NaN when the input is not a number', () => {
    expect(money('not-a-number', 'USD')).toBe('not-a-number');
  });

  it('falls back to "<currency> <value>" for a currency Intl does not know', () => {
    expect(money('5.0000', 'NOTACURRENCY')).toContain('5.0000');
  });

  it('renders a rate as a percentage with at most two decimals', () => {
    expect(percent('0.100000')).toBe('10%');
    expect(percent('0.125000')).toBe('12.5%');
    expect(percent('0')).toBe('0%');
    expect(percent('nonsense')).toBe('');
  });
});

/**
 * One key per checkout attempt: a double tap or a retry after timeout must resolve to the same
 * order on the server, so the key must be stable until the order is accepted.
 */
describe('checkout idempotency key', () => {
  const storage = new Map<string, string>();

  const installSession = () => {
    (globalThis as { window?: unknown }).window = {
      sessionStorage: {
        getItem: (key: string) => storage.get(key) ?? null,
        setItem: (key: string, value: string) => void storage.set(key, value),
        removeItem: (key: string) => void storage.delete(key),
      },
    };
  };

  afterEach(() => {
    delete (globalThis as { window?: unknown }).window;
    storage.clear();
  });

  it('returns the same key for every call until it is reset', () => {
    installSession();
    const first = checkoutKey('token-a');
    expect(first).toMatch(/^[0-9a-f-]{36}$/);
    expect(checkoutKey('token-a')).toBe(first);

    resetCheckoutKey('token-a');
    const second = checkoutKey('token-a');
    expect(second).not.toBe(first);
  });

  it('keeps a separate key per table token', () => {
    installSession();
    expect(checkoutKey('token-a')).not.toBe(checkoutKey('token-b'));
  });

  it('still produces a key with no window (server render) without throwing', () => {
    expect(checkoutKey('token-a')).toMatch(/^[0-9a-f-]{36}$/);
    expect(() => resetCheckoutKey('token-a')).not.toThrow();
  });
});

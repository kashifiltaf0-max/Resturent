/**
 * Display formatting only.
 *
 * Amounts arrive as exact decimal strings (`"12.5000"`). Every total shown to a guest is computed by
 * the server; this file never adds prices together, it only formats what it is given.
 */
export function money(value: string, currency: string): string {
  const amount = Number(value);
  if (!Number.isFinite(amount)) return value;
  try {
    return new Intl.NumberFormat(undefined, {
      style: 'currency',
      currency,
      // Four decimals exist for accounting precision, not for a menu.
      minimumFractionDigits: amount % 1 === 0 ? 0 : 2,
      maximumFractionDigits: 2,
    }).format(amount);
  } catch {
    return `${currency} ${value}`;
  }
}

/** `0.100000` → `10%`. Used for the service-charge line, never for arithmetic. */
export function percent(rate: string): string {
  const value = Number(rate) * 100;
  if (!Number.isFinite(value)) return '';
  return `${Number(value.toFixed(2))}%`;
}

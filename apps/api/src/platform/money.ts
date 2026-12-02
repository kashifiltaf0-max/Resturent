/**
 * Exact money arithmetic.
 *
 * Prices are `numeric(14,4)` in PostgreSQL and arrive as decimal strings. This module turns them into
 * scaled integers (BigInt) so nothing passes through a float: `0.1 + 0.2` must never be the answer to
 * a menu total. Rates are `numeric(9,6)` and are handled the same way.
 *
 * Every price the API returns is a string with exactly four decimals, which is also what the contract
 * pattern accepts.
 */
const MONEY_SCALE = 4;
const RATE_SCALE = 6;
const MONEY_FACTOR = 10n ** BigInt(MONEY_SCALE);
const RATE_FACTOR = 10n ** BigInt(RATE_SCALE);

export type Scaled = bigint;

/** Parses `"12.5"`, `"12.5000"` or `"0"` into a value scaled by 10^4. Throws on garbage. */
export function parseMoney(value: string | number | null | undefined): Scaled {
  if (value === null || value === undefined) return 0n;
  const text = String(value).trim();
  if (!/^-?\d+(\.\d+)?$/.test(text)) {
    throw new Error(`Not a decimal amount: ${text}`);
  }
  const negative = text.startsWith('-');
  const [whole, fraction = ''] = text.replace('-', '').split('.');
  const padded = (fraction + '0'.repeat(MONEY_SCALE)).slice(0, MONEY_SCALE);
  const scaled = BigInt(whole!) * MONEY_FACTOR + BigInt(padded || '0');
  return negative ? -scaled : scaled;
}

/** Renders a scaled value as `"12.5000"`. */
export function formatMoney(value: Scaled): string {
  const negative = value < 0n;
  const absolute = negative ? -value : value;
  const whole = absolute / MONEY_FACTOR;
  const fraction = (absolute % MONEY_FACTOR).toString().padStart(MONEY_SCALE, '0');
  return `${negative ? '-' : ''}${whole}.${fraction}`;
}

/** Parses `"0.075"` into a value scaled by 10^6. */
export function parseRate(value: string | number | null | undefined): Scaled {
  if (value === null || value === undefined) return 0n;
  const text = String(value).trim();
  if (!/^\d+(\.\d+)?$/.test(text)) throw new Error(`Not a rate: ${text}`);
  const [whole, fraction = ''] = text.split('.');
  const padded = (fraction + '0'.repeat(RATE_SCALE)).slice(0, RATE_SCALE);
  return BigInt(whole!) * RATE_FACTOR + BigInt(padded || '0');
}

/** Applies a rate (scaled by 10^6) to an amount, rounding half up to the nearest 0.0001. */
export function applyRate(amount: Scaled, rate: Scaled): Scaled {
  const product = amount * rate;
  const divisor = RATE_FACTOR;
  const negative = product < 0n;
  const absolute = negative ? -product : product;
  const quotient = absolute / divisor;
  const remainder = absolute % divisor;
  const rounded = remainder * 2n >= divisor ? quotient + 1n : quotient;
  return negative ? -rounded : rounded;
}

export function multiply(amount: Scaled, quantity: number): Scaled {
  return amount * BigInt(quantity);
}

export function sum(values: Scaled[]): Scaled {
  return values.reduce((total, value) => total + value, 0n);
}

/** `numeric` columns come back as strings; this keeps a null column null. */
export function moneyOrNull(value: string | null): string | null {
  return value === null ? null : formatMoney(parseMoney(value));
}

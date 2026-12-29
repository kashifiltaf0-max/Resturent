/**
 * Basket arithmetic. One implementation, used by the staff price preview, the guest quote and the
 * order that is finally written.
 *
 * The rules, in the order they apply:
 *
 *  1. A variant **replaces** the base price — it is a different portion of the same dish, not a
 *     surcharge.
 *  2. Each chosen modifier adds its signed `priceDelta`, once per unit.
 *  3. The service charge is a rate on the subtotal.
 *  4. Tax is applied to the subtotal **plus** the service charge, unless the branch says the service
 *     charge is not taxable.
 *
 * Everything is BigInt at scale 4 (money) or 6 (rates): no float touches a guest's bill.
 */
import {
  applyRate,
  formatMoney,
  multiply,
  parseMoney,
  parseRate,
  type Scaled,
} from '../../platform/money';

export interface BasketLineInput {
  productId: string;
  variantId?: string | null;
  modifierIds?: string[];
  quantity: number;
  notes?: string | null;
}

export interface ResolvedLine {
  productId: string;
  variantId: string | null;
  name: string;
  variantName: string | null;
  sku: string | null;
  quantity: number;
  unitPrice: Scaled;
  lineSubtotal: Scaled;
  notes: string | null;
  modifiers: { id: string; name: string; priceDelta: Scaled }[];
}

export interface PricingContext {
  currency: string;
  serviceChargeRate: string;
  serviceChargeTaxable: boolean;
  taxRate: string;
  taxRateName: string | null;
}

export interface PricedBasket {
  lines: ResolvedLine[];
  subtotal: Scaled;
  serviceCharge: Scaled;
  tax: Scaled;
  total: Scaled;
}

/** Applies the charge and tax rules to already-resolved unit prices. */
export function priceResolvedLines(lines: ResolvedLine[], context: PricingContext): PricedBasket {
  const subtotal = lines.reduce((sum, line) => sum + line.lineSubtotal, 0n);
  const serviceCharge = applyRate(subtotal, parseRate(context.serviceChargeRate));
  const taxableBase = context.serviceChargeTaxable ? subtotal + serviceCharge : subtotal;
  const tax = applyRate(taxableBase, parseRate(context.taxRate));

  return { lines, subtotal, serviceCharge, tax, total: subtotal + serviceCharge + tax };
}

/**
 * Splits an order-level amount across lines so the parts add up to the whole.
 *
 * Tax on the order is computed once, on the subtotal plus the service charge. Reporting needs it per
 * line, and the two must not disagree, so the taxable base of each line (its share of the service
 * charge included) is scaled to the order's exact figure, and the rounding residue lands on the
 * largest line. `sum(allocated) === total` is asserted by test.
 */
export function allocateProportionally(
  weights: Scaled[],
  budget: Scaled,
  taxableWeights: Scaled[],
): Scaled[] {
  const weightTotal = weights.reduce((sum, value) => sum + value, 0n);
  if (weightTotal === 0n || weights.length === 0) return weights.map(() => 0n);

  const basisTotal = taxableWeights.reduce((sum, value) => sum + value, 0n);
  if (basisTotal === 0n) return weights.map(() => 0n);

  const shares = taxableWeights.map((basis) => (budget * basis) / basisTotal);
  const allocated = shares.reduce((sum, share) => sum + share, 0n);

  // The residue is at most `weights.length - 1` units of the last decimal place; give it to the
  // biggest line rather than leaving the order and its items off by a fraction of a cent.
  let largest = 0;
  for (let index = 1; index < weights.length; index += 1) {
    if (weights[index]! > weights[largest]!) largest = index;
  }
  shares[largest] = shares[largest]! + (budget - allocated);
  return shares;
}

/** Convenience for turning resolved money into the strings the contract accepts. */
export function money(value: Scaled): string {
  return formatMoney(value);
}

/** Parses a stored decimal (from the database or a snapshot) into scaled money. */
export function toMoney(value: string | null | undefined): Scaled {
  return parseMoney(value ?? '0');
}

/** Multiplies a unit price by a quantity. Exported so item lines and totals cannot diverge. */
export function lineTotal(unitPrice: Scaled, quantity: number): Scaled {
  return multiply(unitPrice, quantity);
}

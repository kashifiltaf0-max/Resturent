/**
 * The payment provider seam.
 *
 * Everything that talks to the outside world about money goes through this interface, and there are
 * exactly two implementations in this build:
 *
 *  - **`cash`** — no adapter at all. Cash, counter and bank-transfer payments are recorded by a
 *    member of staff who has the money in hand. There is nothing to call and nothing to verify.
 *  - **`simulated`** — a real adapter shape with no network under it. It mints references, returns
 *    card brand and last four, agrees to refunds it issued, and can be told to fail. It exists so the
 *    pending → authorised → captured → refunded path, the failure path and the webhook path are all
 *    exercised by tests instead of by hope.
 *
 * **No live provider is wired here, and this build does not claim one works.** `PAYMENT_PROVIDER`
 * accepts `none`, `cash`, `manual` or `simulated`; any other name is refused at startup by the
 * configuration schema (`platform/config/env.ts`) rather than silently falling back to something
 * that pretends. A live adapter is added by implementing this interface, and only after it has been
 * exercised against the provider's own sandbox does `verifiedAgainstProvider` ever become true —
 * that flag is not an environment variable nobody can check, it is a constant in this file with a
 * comment telling the next person what to do.
 *
 * The rule the seam enforces: **card data never crosses it.** A charge request carries an amount and a
 * reference to a method, never a number. A charge result carries a provider reference, a brand and four
 * digits. There is no code path here that could accept a PAN, which is why there is no column for one.
 */
import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';

import type { PaymentsConfig } from '../../platform/config/env';

export type ProviderMode = 'none' | 'simulated' | 'live';

/** Result of an operation at a provider. `ok: false` is a refusal, not an exception. */
export interface ProviderOutcome {
  ok: boolean;
  /** The provider's own id for this operation. Stored in `provider_reference`. */
  reference: string | null;
  /** Only what a provider is allowed to tell us, and only when it chooses to. */
  cardBrand?: string | null;
  cardLast4?: string | null;
  failureCode?: string | null;
  failureReason?: string | null;
}

export interface ChargeInput {
  amount: string;
  currency: string;
  /** Our payment id; a provider idempotency key derived from it, never a card. */
  paymentId: string;
  idempotencyKey: string;
  methodCode: string;
}

export interface RefundInput {
  amount: string;
  currency: string;
  paymentId: string;
  reference: string | null;
  reason: string;
}

export interface WebhookVerdict {
  valid: boolean;
  reason: string | null;
}

export interface PaymentProvider {
  readonly name: string;
  readonly mode: Exclude<ProviderMode, 'none'>;
  /** Method codes this adapter can handle. */
  readonly methodCodes: readonly string[];
  readonly supportsRefunds: boolean;
  charge(input: ChargeInput): Promise<ProviderOutcome>;
  refund(input: RefundInput): Promise<ProviderOutcome>;
  /** True when this adapter can be asked about a payment after the fact. */
  readonly supportsStatusQuery: boolean;
  /** Signature check for the provider's callbacks, over the raw body. */
  verifyWebhook(
    rawBody: string,
    headers: Record<string, string | string[] | undefined>,
  ): WebhookVerdict;
}

/* ------------------------------------------------------------------------------------------------
 * The simulated adapter
 * ---------------------------------------------------------------------------------------------- */

const CARD_METHODS = ['card_terminal', 'card_online', 'wallet'] as const;

/**
 * Deterministic, offline, honest.
 *
 * - References look like `sim_ch_<24 hex>` so a database dump can never be mistaken for real charges.
 * - A charge fails when the amount ends in `.0013` — a deliberate, documented trigger used by tests and
 *   by the screen's "show me a declined payment" affordance, so the failure path is demonstrable.
 * - Webhook signatures are HMAC-SHA256 over the raw body with `PAYMENT_WEBHOOK_SECRET`. With no secret
 *   configured the adapter refuses every callback rather than trusting one.
 */
export class SimulatedProvider implements PaymentProvider {
  readonly name = 'simulated';
  readonly mode = 'simulated' as const;
  readonly methodCodes = CARD_METHODS;
  readonly supportsRefunds = true;
  readonly supportsStatusQuery = false;

  /** Resolved once at boot from `PaymentsConfig`; this class never reads `process.env`. */
  constructor(private readonly webhookSecret: string | undefined) {}

  async charge(input: ChargeInput): Promise<ProviderOutcome> {
    // A documented way to make a payment fail, for the tests and for staff training.
    if (input.amount.endsWith('0013')) {
      return {
        ok: false,
        reference: `sim_ch_${randomBytes(12).toString('hex')}`,
        failureCode: 'card_declined',
        failureReason: 'The issuer declined this card (simulated).',
      };
    }
    return {
      ok: true,
      reference: `sim_ch_${randomBytes(12).toString('hex')}`,
      cardBrand: input.methodCode === 'wallet' ? 'wallet' : 'visa',
      cardLast4: '4242',
    };
  }

  async refund(input: RefundInput): Promise<ProviderOutcome> {
    if (!input.reference) {
      return {
        ok: false,
        reference: null,
        failureCode: 'missing_reference',
        failureReason: 'The simulated provider cannot refund a payment it never referenced.',
      };
    }
    return { ok: true, reference: `sim_rf_${randomBytes(12).toString('hex')}` };
  }

  verifyWebhook(
    rawBody: string,
    headers: Record<string, string | string[] | undefined>,
  ): WebhookVerdict {
    const secret = this.webhookSecret;
    if (!secret) {
      return {
        valid: false,
        reason: 'PAYMENT_WEBHOOK_SECRET is not configured, so no callback can be verified.',
      };
    }
    const header = headers['x-payment-signature'];
    const provided = Array.isArray(header) ? header[0] : header;
    if (!provided) return { valid: false, reason: 'Missing x-payment-signature header.' };
    const expected = createHmac('sha256', secret).update(rawBody).digest('hex');
    const given = provided.replace(/^sha256=/, '').trim();
    const a = Buffer.from(expected, 'utf8');
    const b = Buffer.from(given, 'utf8');
    if (a.length !== b.length || !timingSafeEqual(a, b)) {
      return { valid: false, reason: 'Signature does not match the configured webhook secret.' };
    }
    return { valid: true, reason: null };
  }
}

/* ------------------------------------------------------------------------------------------------
 * Selection
 * ---------------------------------------------------------------------------------------------- */

export interface ProviderStatus {
  mode: ProviderMode;
  activeProvider: string | null;
  knownProviders: string[];
  message: string;
  verifiedAgainstProvider: boolean;
}

const KNOWN_PROVIDERS = ['cash', 'simulated'];

/**
 * Which adapter this process will use, decided by validated configuration.
 *
 * `simulated` (the default) is the offline adapter. `none`, `cash` and `manual` are all "manual
 * methods only": there is no card adapter, and card methods report themselves unavailable rather
 * than pretending. The configuration schema refuses every other name at boot.
 */
export function activeProvider(config: PaymentsConfig): PaymentProvider | null {
  if (config.provider === 'simulated') return new SimulatedProvider(config.webhookSecret);
  return null;
}

export function providerStatus(config: PaymentsConfig): ProviderStatus {
  const active = activeProvider(config);

  if (active) {
    return {
      mode: 'simulated',
      activeProvider: active.name,
      knownProviders: KNOWN_PROVIDERS,
      message:
        'No live payment provider is configured. Card payments run through the built-in simulated ' +
        'adapter: it records a reference and a capture, and moves no real money. Cash and counter ' +
        'payments are recorded exactly as taken.',
      verifiedAgainstProvider: false,
    };
  }

  const message =
    config.provider === 'none'
      ? 'No payment provider is configured. Cash and counter payments work; card methods are unavailable.'
      : `PAYMENT_PROVIDER="${config.provider}" means manual payments only: cash and counter ` +
        'payments work; card methods are unavailable.';
  return {
    mode: 'none',
    activeProvider: null,
    knownProviders: KNOWN_PROVIDERS,
    message,
    verifiedAgainstProvider: false,
  };
}

/** Codes that are recorded by a member of staff and need no adapter. */
export const MANUAL_METHOD_CODES = ['cash', 'counter', 'bank_transfer'] as const;

export function isManualMethod(code: string): boolean {
  return (MANUAL_METHOD_CODES as readonly string[]).includes(code);
}

/** Whether this adapter claims the method code. */
export function providerForMethod(code: string, config: PaymentsConfig): PaymentProvider | null {
  if (isManualMethod(code)) return null;
  const provider = activeProvider(config);
  return provider && (provider.methodCodes as readonly string[]).includes(code) ? provider : null;
}

export function providerByName(
  name: string | null,
  config: PaymentsConfig,
): PaymentProvider | null {
  if (!name) return null;
  if (name === 'simulated') return activeProvider(config);
  return null;
}

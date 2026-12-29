import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { buildTestApp } from './helpers';
import { inviteMember, seedTenant, type Session } from './fixtures';

/**
 * M3 — bills, payments, receipts and the ledger.
 *
 * These are the properties that cost a restaurant real money when they fail:
 *  - the bill is the unit of payment and its lines are frozen at billing time;
 *  - a cash payment is captured immediately and a card payment needs an adapter, and the API says
 *    out loud that its only adapter is simulated;
 *  - taking money is idempotent: the same key returns the same payment, confirming twice captures
 *    once;
 *  - the ledger is append-only, agrees with the payment cache, and reconciliation reports the
 *    disagreement instead of hiding it;
 *  - a refund cannot exceed what is held, and only a manager may issue one;
 *  - no card number can enter the system, because no column, contract or handler has a place for it.
 */

interface Pos {
  app: FastifyInstance;
  owner: Session;
  staff: Session;
  manager: Session;
  organizationId: string;
  branchId: string;
  qrToken: string;
  productId: string;
  close: () => Promise<void>;
}

const headers = (token: string) => ({ authorization: `Bearer ${token}` });

async function buildPos(label = 'Pos Till'): Promise<Pos> {
  // The webhook secret is configuration, not test data: pass it through the same validated path a
  // deployment uses, so tests never depend on (or mutate) `process.env`.
  const { app, close } = await buildTestApp({
    configOverrides: { PAYMENT_WEBHOOK_SECRET: 'test-webhook-secret' },
  });
  const tenant = await seedTenant(app, label);
  const auth = headers(tenant.owner.accessToken);

  const category = await app.inject({
    method: 'POST',
    url: `/api/v1/restaurants/${tenant.restaurantId}/categories`,
    headers: auth,
    payload: { name: 'All day' },
  });
  const tax = await app.inject({
    method: 'POST',
    url: `/api/v1/restaurants/${tenant.restaurantId}/tax-rates`,
    headers: auth,
    payload: { name: 'VAT', rate: '0.100000', isDefault: true },
  });
  const product = await app.inject({
    method: 'POST',
    url: `/api/v1/restaurants/${tenant.restaurantId}/products`,
    headers: auth,
    payload: {
      categoryId: category.json().id,
      name: 'Seekh Kebab',
      basePrice: '10.5000',
      taxRateId: tax.json().id,
      stationKind: 'hot',
    },
  });
  const menu = await app.inject({
    method: 'POST',
    url: `/api/v1/restaurants/${tenant.restaurantId}/menus`,
    headers: auth,
    payload: { name: 'All day menu' },
  });
  const menuId = menu.json().id;
  await app.inject({
    method: 'PUT',
    url: `/api/v1/menus/${menuId}/categories`,
    headers: auth,
    payload: { categoryIds: [category.json().id] },
  });
  await app.inject({
    method: 'POST',
    url: `/api/v1/menus/${menuId}/items`,
    headers: auth,
    payload: { productIds: [product.json().id] },
  });
  await app.inject({
    method: 'PATCH',
    url: `/api/v1/branches/${tenant.branchA}/settings`,
    headers: auth,
    payload: { serviceChargeRate: '0.100000', serviceChargeTaxable: true, menuId },
  });
  await app.inject({
    method: 'PUT',
    url: `/api/v1/branches/${tenant.branchA}/operating-hours`,
    headers: auth,
    payload: {
      days: Array.from({ length: 7 }, (_, day) => ({
        dayOfWeek: day,
        isClosed: false,
        opensAt: '00:00',
        closesAt: '23:59',
      })),
    },
  });
  await app.inject({
    method: 'POST',
    url: `/api/v1/menus/${menuId}/publish`,
    headers: auth,
    payload: {},
  });

  const table = await app.inject({
    method: 'POST',
    url: `/api/v1/branches/${tenant.branchA}/tables`,
    headers: auth,
    payload: { name: 'Table 2', code: 'T2', seats: 4 },
  });
  const qr = await app.inject({
    method: 'POST',
    url: `/api/v1/tables/${table.json().id}/qr-code`,
    headers: auth,
  });

  const staff = await inviteMember(app, tenant.owner, tenant.organizationId, {
    email: `pos-staff-${label.toLowerCase().replace(/\s+/g, '-')}@example.test`,
    roleCode: 'staff',
  });
  const manager = await inviteMember(app, tenant.owner, tenant.organizationId, {
    email: `pos-manager-${label.toLowerCase().replace(/\s+/g, '-')}@example.test`,
    roleCode: 'manager',
  });

  return {
    app,
    owner: tenant.owner,
    staff,
    manager,
    organizationId: tenant.organizationId,
    branchId: tenant.branchA,
    qrToken: new URL(qr.json().url).pathname.split('/').pop()!,
    productId: product.json().id,
    close,
  };
}

describe('payments, bills and the ledger', () => {
  let pos: Pos;

  beforeAll(async () => {
    pos = await buildPos();
  });

  afterAll(async () => {
    await pos.close();
  });

  const order = async (quantity: number) => {
    const response = await pos.app.inject({
      method: 'POST',
      url: `/api/v1/public/tables/${pos.qrToken}/orders`,
      payload: {
        idempotencyKey: globalThis.crypto.randomUUID(),
        orderType: 'dine_in',
        guestNotes: null,
        lines: [{ productId: pos.productId, variantId: null, modifierIds: [], quantity }],
      },
    });
    return response;
  };

  it('reports which provider mode it is in, and refuses to imply a live one', async () => {
    const response = await pos.app.inject({
      method: 'GET',
      url: '/api/v1/payments/providers',
      headers: headers(pos.owner.accessToken),
    });
    expect(response.statusCode).toBe(200);
    expect(response.json()).toMatchObject({
      mode: 'simulated',
      verifiedAgainstProvider: false,
    });
    expect(response.json().message).toMatch(/no live payment provider/i);
  });

  it('provisions the branch payment methods, marking card as simulated', async () => {
    const response = await pos.app.inject({
      method: 'GET',
      url: `/api/v1/payments/methods?branchId=${pos.branchId}`,
      headers: headers(pos.owner.accessToken),
    });
    expect(response.statusCode).toBe(200);
    const codes = response.json().data.map((method: { code: string }) => method.code);
    expect(codes).toEqual(
      expect.arrayContaining(['cash', 'card_terminal', 'card_online', 'wallet', 'bank_transfer']),
    );
    const cash = response.json().data.find((m: { code: string }) => m.code === 'cash');
    expect(cash).toMatchObject({ isAvailable: true, provider: null });
    expect(response.json().provider.mode).toBe('simulated');
  });

  it('opens one shift at a time and counts the drawer at close', async () => {
    const openResponse = await pos.app.inject({
      method: 'POST',
      url: `/api/v1/pos/branch/${pos.branchId}/shifts`,
      headers: headers(pos.owner.accessToken),
      payload: { openingFloat: '200.0000' },
    });
    expect(openResponse.statusCode).toBe(201);
    expect(openResponse.json()).toMatchObject({ status: 'open', openingFloat: '200.0000' });

    const second = await pos.app.inject({
      method: 'POST',
      url: `/api/v1/pos/branch/${pos.branchId}/shifts`,
      headers: headers(pos.owner.accessToken),
      payload: { openingFloat: '50.0000' },
    });
    expect(second.statusCode).toBe(409);

    const shiftId = openResponse.json().id;
    const closed = await pos.app.inject({
      method: 'POST',
      url: `/api/v1/pos/shifts/${shiftId}/close`,
      headers: headers(pos.owner.accessToken),
      payload: { countedCash: '200.0000' },
    });
    expect(closed.statusCode).toBe(200);
    expect(closed.json().shift).toMatchObject({ status: 'closed', variance: '0.0000' });
    expect(closed.json().summary.billsOpened).toBe(0);
  });

  it('bills a guest order, takes cash, then card, and issues one receipt per payment', async () => {
    const placed = await order(2);
    expect(placed.statusCode).toBe(201);
    const placedBody = placed.json() as { id: string; total: string };

    const billResponse = await pos.app.inject({
      method: 'POST',
      url: `/api/v1/bills?branchId=${pos.branchId}`,
      headers: headers(pos.owner.accessToken),
      payload: { orderIds: [placedBody.id] },
    });
    expect(billResponse.statusCode).toBe(201);
    const bill = billResponse.json();
    expect(bill.grandTotal).toBe(placedBody.total);
    expect(bill.items).toHaveLength(1);
    expect(bill.balanceDue).toBe(bill.grandTotal);

    const duplicate = await pos.app.inject({
      method: 'POST',
      url: `/api/v1/bills?branchId=${pos.branchId}`,
      headers: headers(pos.owner.accessToken),
      payload: { orderIds: [placedBody.id] },
    });
    expect(duplicate.statusCode).toBe(409);

    const cash = await pos.app.inject({
      method: 'POST',
      url: `/api/v1/bills/${bill.id}/payments/cash`,
      headers: headers(pos.staff.accessToken),
      payload: { amount: '10.0000', tenderedAmount: '20.0000' },
    });
    expect(cash.statusCode).toBe(200);
    expect(cash.json().payment).toMatchObject({ status: 'captured', isSimulated: false });
    expect(cash.json().payment.receiptNumber).toMatch(/^R-\d{4}$/);
    expect(cash.json().message).toMatch(/change due: 10\.0000/i);
    expect(cash.json().bill.status).toBe('partially_paid');

    const over = await pos.app.inject({
      method: 'POST',
      url: `/api/v1/bills/${bill.id}/payments/cash`,
      headers: headers(pos.staff.accessToken),
      payload: { amount: '500.0000' },
    });
    expect(over.statusCode).toBe(422);

    const start = await pos.app.inject({
      method: 'POST',
      url: `/api/v1/bills/${bill.id}/payments`,
      headers: headers(pos.staff.accessToken),
      payload: {
        amount: cash.json().bill.balanceDue,
        methodCode: 'card_terminal',
        idempotencyKey: `test-${globalThis.crypto.randomUUID()}`,
      },
    });
    expect(start.statusCode).toBe(201);
    expect(start.json().payment.status).toBe('authorised');
    expect(start.json().payment.providerReference).toMatch(/^sim_ch_/);
    expect(start.json().payment.cardLast4).toBe('4242');

    const confirm = await pos.app.inject({
      method: 'POST',
      url: `/api/v1/payments/${start.json().payment.id}/confirm`,
      headers: headers(pos.staff.accessToken),
      payload: {},
    });
    expect(confirm.statusCode).toBe(200);
    expect(confirm.json().payment.status).toBe('captured');
    expect(confirm.json().bill.status).toBe('paid');
    expect(confirm.json().bill.balanceDue).toBe('0.0000');

    const again = await pos.app.inject({
      method: 'POST',
      url: `/api/v1/payments/${start.json().payment.id}/confirm`,
      headers: headers(pos.staff.accessToken),
      payload: {},
    });
    expect(again.statusCode).toBe(200);
    expect(again.json().message).toMatch(/already captured/i);

    const receipt = await pos.app.inject({
      method: 'GET',
      url: `/api/v1/receipts/${confirm.json().payment.receiptId}`,
      headers: headers(pos.owner.accessToken),
    });
    expect(receipt.statusCode).toBe(200);
    expect(receipt.json()).toMatchObject({
      number: confirm.json().payment.receiptNumber,
      isReprint: true,
    });

    const voidPaid = await pos.app.inject({
      method: 'POST',
      url: `/api/v1/bills/${bill.id}/void`,
      headers: headers(pos.owner.accessToken),
      payload: { reason: 'Should refund instead' },
    });
    expect(voidPaid.statusCode).toBe(409);
  });

  it('refuses a refund that needs a manager, then allows it to a manager', async () => {
    const placed = await order(1);
    const bill = (
      await pos.app.inject({
        method: 'POST',
        url: `/api/v1/bills?branchId=${pos.branchId}`,
        headers: headers(pos.owner.accessToken),
        payload: { orderIds: [placed.json().id] },
      })
    ).json();

    const cash = (
      await pos.app.inject({
        method: 'POST',
        url: `/api/v1/bills/${bill.id}/payments/cash`,
        headers: headers(pos.staff.accessToken),
        payload: { amount: bill.grandTotal },
      })
    ).json();

    const denied = await pos.app.inject({
      method: 'POST',
      url: `/api/v1/payments/${cash.payment.id}/refund`,
      headers: headers(pos.staff.accessToken),
      payload: { reason: 'Cold food' },
    });
    expect(denied.statusCode).toBe(403);

    const tooMuch = await pos.app.inject({
      method: 'POST',
      url: `/api/v1/payments/${cash.payment.id}/refund`,
      headers: headers(pos.manager.accessToken),
      payload: { amount: '9999.0000', reason: 'Cold food' },
    });
    expect(tooMuch.statusCode).toBe(422);

    const partial = await pos.app.inject({
      method: 'POST',
      url: `/api/v1/payments/${cash.payment.id}/refund`,
      headers: headers(pos.manager.accessToken),
      payload: { amount: '1.0000', reason: 'Cold food' },
    });
    expect(partial.statusCode).toBe(200);
    expect(partial.json().payment).toMatchObject({
      status: 'partially_refunded',
      refundedAmount: '1.0000',
    });
  });

  it('is idempotent when the same key starts a payment twice', async () => {
    const placed = await order(1);
    const bill = (
      await pos.app.inject({
        method: 'POST',
        url: `/api/v1/bills?branchId=${pos.branchId}`,
        headers: headers(pos.owner.accessToken),
        payload: { orderIds: [placed.json().id] },
      })
    ).json();

    const key = `idem-${globalThis.crypto.randomUUID()}`;
    const first = await pos.app.inject({
      method: 'POST',
      url: `/api/v1/bills/${bill.id}/payments`,
      headers: headers(pos.owner.accessToken),
      payload: { amount: bill.grandTotal, methodCode: 'card_online', idempotencyKey: key },
    });
    const second = await pos.app.inject({
      method: 'POST',
      url: `/api/v1/bills/${bill.id}/payments`,
      headers: headers(pos.owner.accessToken),
      payload: { amount: bill.grandTotal, methodCode: 'card_online', idempotencyKey: key },
    });
    expect(first.statusCode).toBe(201);
    expect(second.statusCode).toBe(201);
    expect(second.json().payment.id).toBe(first.json().payment.id);
    expect(second.json().bill.payments).toHaveLength(1);
  });

  it('splits an unpaid bill into parts that add back up', async () => {
    const placed = await order(1);
    const bill = (
      await pos.app.inject({
        method: 'POST',
        url: `/api/v1/bills?branchId=${pos.branchId}`,
        headers: headers(pos.owner.accessToken),
        payload: { orderIds: [placed.json().id] },
      })
    ).json();

    const split = await pos.app.inject({
      method: 'POST',
      url: `/api/v1/bills/${bill.id}/split`,
      headers: headers(pos.owner.accessToken),
      payload: { parts: 3 },
    });
    expect(split.statusCode).toBe(201);
    const parts = split.json().data as Array<{ grandTotal: string }>;
    expect(parts).toHaveLength(3);
    const total = parts.reduce((sum, part) => sum + Number(part.grandTotal), 0);
    expect(total).toBeCloseTo(Number(bill.grandTotal), 4);

    const source = await pos.app.inject({
      method: 'GET',
      url: `/api/v1/bills/${bill.id}`,
      headers: headers(pos.owner.accessToken),
    });
    expect(source.json().status).toBe('void');
  });

  it('keeps an append-only ledger that agrees with the payment cache', async () => {
    const ledger = await pos.app.inject({
      method: 'GET',
      url: `/api/v1/transactions?branchId=${pos.branchId}&limit=100`,
      headers: headers(pos.owner.accessToken),
    });
    expect(ledger.statusCode).toBe(200);
    const types = ledger.json().data.map((row: { type: string }) => row.type);
    expect(types).toEqual(expect.arrayContaining(['capture', 'refund']));
    expect(Number(ledger.json().summary.net)).toBeGreaterThan(0);

    const reconciliation = await pos.app.inject({
      method: 'GET',
      url: `/api/v1/pos/branch/${pos.branchId}/reconciliation`,
      headers: headers(pos.owner.accessToken),
    });
    expect(reconciliation.statusCode).toBe(200);
    expect(reconciliation.json()).toMatchObject({ ok: true, scope: 'local' });
    expect(reconciliation.json().paymentsChecked).toBeGreaterThan(0);
  });

  it('accepts a signed provider callback once and treats the replay as a duplicate', async () => {
    const placed = await order(1);
    const bill = (
      await pos.app.inject({
        method: 'POST',
        url: `/api/v1/bills?branchId=${pos.branchId}`,
        headers: headers(pos.owner.accessToken),
        payload: { orderIds: [placed.json().id] },
      })
    ).json();

    const start = (
      await pos.app.inject({
        method: 'POST',
        url: `/api/v1/bills/${bill.id}/payments`,
        headers: headers(pos.owner.accessToken),
        payload: { amount: bill.grandTotal, methodCode: 'card_terminal' },
      })
    ).json();

    const eventBody = JSON.stringify({
      id: `evt-test-${globalThis.crypto.randomUUID()}`,
      type: 'payment.captured',
      data: { reference: start.payment.providerReference, amount: bill.grandTotal },
    });

    const unsigned = await pos.app.inject({
      method: 'POST',
      url: `/api/v1/payments/webhooks/simulated/${pos.organizationId}`,
      headers: { 'content-type': 'application/json', 'x-payment-signature': 'sha256=bad' },
      payload: eventBody,
    });
    expect(unsigned.statusCode).toBe(401);

    const { createHmac } = await import('node:crypto');
    const signature = createHmac('sha256', 'test-webhook-secret').update(eventBody).digest('hex');

    const signed = await pos.app.inject({
      method: 'POST',
      url: `/api/v1/payments/webhooks/simulated/${pos.organizationId}`,
      headers: { 'content-type': 'application/json', 'x-payment-signature': `sha256=${signature}` },
      payload: eventBody,
    });
    expect(signed.statusCode).toBe(200);
    expect(signed.json()).toMatchObject({ accepted: true, duplicate: false, processed: true });

    const replay = await pos.app.inject({
      method: 'POST',
      url: `/api/v1/payments/webhooks/simulated/${pos.organizationId}`,
      headers: {
        'content-type': 'application/json',
        'x-payment-signature': `sha256=${signature}`,
      },
      payload: eventBody,
    });
    expect(replay.statusCode).toBe(200);
    expect(replay.json()).toMatchObject({ duplicate: true });

    const payment = await pos.app.inject({
      method: 'GET',
      url: `/api/v1/payments/${start.payment.id}`,
      headers: headers(pos.owner.accessToken),
    });
    expect(payment.json().status).toBe('captured');
  });

  it('has nowhere to put a card number', async () => {
    const placed = await order(1);
    const bill = (
      await pos.app.inject({
        method: 'POST',
        url: `/api/v1/bills?branchId=${pos.branchId}`,
        headers: headers(pos.owner.accessToken),
        payload: { orderIds: [placed.json().id] },
      })
    ).json();

    const response = await pos.app.inject({
      method: 'POST',
      url: `/api/v1/bills/${bill.id}/payments/cash`,
      headers: headers(pos.owner.accessToken),
      payload: {
        amount: '1.0000',
        cardNumber: '4242424242424242',
        cvv: '123',
        expiry: '12/30',
      },
    });
    expect(response.statusCode).toBe(200);
    expect(response.body).not.toContain('4242424242424242');
    expect(Object.keys(response.json().payment)).not.toEqual(
      expect.arrayContaining(['pan', 'cvv', 'cardNumber']),
    );
  });

  it('summarises the day with a payment mix and a net that subtracts refunds', async () => {
    const summary = await pos.app.inject({
      method: 'GET',
      url: `/api/v1/pos/branch/${pos.branchId}/summary`,
      headers: headers(pos.owner.accessToken),
    });
    expect(summary.statusCode).toBe(200);
    const body = summary.json();
    expect(body.billsOpened).toBeGreaterThan(0);
    expect(body.paymentMix.length).toBeGreaterThan(0);
    expect(Number(body.netTakings)).toBeCloseTo(
      Number(body.grossTakings) - Number(body.refunds),
      4,
    );
  });

  it('stamps every simulated payment row in the database, and never a cash one', async () => {
    const placed = await order(1);
    const bill = (
      await pos.app.inject({
        method: 'POST',
        url: `/api/v1/bills?branchId=${pos.branchId}`,
        headers: headers(pos.owner.accessToken),
        payload: { orderIds: [placed.json().id] },
      })
    ).json();

    const cash = await pos.app.inject({
      method: 'POST',
      url: `/api/v1/bills/${bill.id}/payments/cash`,
      headers: headers(pos.staff.accessToken),
      payload: { amount: '1.0000' },
    });
    expect(cash.statusCode).toBe(200);

    const remaining = cash.json().bill.balanceDue;
    const card = await pos.app.inject({
      method: 'POST',
      url: `/api/v1/bills/${bill.id}/payments`,
      headers: headers(pos.staff.accessToken),
      payload: {
        amount: remaining,
        methodCode: 'card_terminal',
        idempotencyKey: `is-sim-${globalThis.crypto.randomUUID()}`,
      },
    });
    expect(card.statusCode).toBe(201);
    expect(card.json().payment.isSimulated).toBe(true);

    const { sql } = await import('drizzle-orm');
    const rows = await pos.app.database!.db.execute(
      sql`select id, provider, is_simulated from app.payments where bill_id = ${bill.id}`,
    );
    const data = (Array.isArray(rows) ? rows : (rows as { rows: unknown[] }).rows) as Array<{
      provider: string | null;
      is_simulated: boolean;
    }>;
    const cashRow = data.find((row) => row.provider === null);
    const cardRow = data.find((row) => row.provider === 'simulated');
    expect(cashRow?.is_simulated).toBe(false);
    expect(cardRow?.is_simulated).toBe(true);
  });

  it('keeps a member without the permission out of the till and the books', async () => {
    const dashboardAsStaff = await pos.app.inject({
      method: 'GET',
      url: `/api/v1/pos/branch/${pos.branchId}/dashboard`,
      headers: headers(pos.staff.accessToken),
    });
    expect(dashboardAsStaff.statusCode).toBe(200);

    const reconciliationAsStaff = await pos.app.inject({
      method: 'GET',
      url: `/api/v1/pos/branch/${pos.branchId}/reconciliation`,
      headers: headers(pos.staff.accessToken),
    });
    expect(reconciliationAsStaff.statusCode).toBe(200);

    // The staff role has `report.read`, but not `bill.void`: the two are deliberately separable.
    const voidAsStaff = await pos.app.inject({
      method: 'POST',
      url: `/api/v1/bills/${globalThis.crypto.randomUUID()}/void`,
      headers: headers(pos.staff.accessToken),
      payload: { reason: 'Trying it on' },
    });
    expect(voidAsStaff.statusCode).toBe(403);
  });
});

describe('payment provider configuration', () => {
  it('reports no card adapter when PAYMENT_PROVIDER is a manual setting, and refuses card payments', async () => {
    // `none`, `cash` and `manual` all mean "manual methods only". The validated config — not a
    // process-wide variable — must decide what the API reports and what it lets a cashier start.
    const { app, close } = await buildTestApp({
      configOverrides: { PAYMENT_PROVIDER: 'manual' },
    });
    try {
      const tenant = await seedTenant(app, 'Manual Till');
      const auth = headers(tenant.owner.accessToken);

      const providers = await app.inject({
        method: 'GET',
        url: '/api/v1/payments/providers',
        headers: auth,
      });
      expect(providers.statusCode).toBe(200);
      expect(providers.json()).toMatchObject({
        mode: 'none',
        activeProvider: null,
        verifiedAgainstProvider: false,
      });
      expect(providers.json().message).toMatch(/manual/i);

      const methods = await app.inject({
        method: 'GET',
        url: `/api/v1/payments/methods?branchId=${tenant.branchA}`,
        headers: auth,
      });
      expect(methods.statusCode).toBe(200);
      const card = methods
        .json()
        .data.find((method: { code: string }) => method.code === 'card_terminal');
      expect(card).toMatchObject({ isAvailable: false });
      expect(card.unavailableReason).toMatch(/unavailable/i);
      const cash = methods.json().data.find((method: { code: string }) => method.code === 'cash');
      expect(cash).toMatchObject({ isAvailable: true });
    } finally {
      await close();
    }
  });
});

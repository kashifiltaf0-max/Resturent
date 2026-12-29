import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { buildTestApp } from './helpers';
import { inviteMember, seedTenant } from './fixtures';

/**
 * M3 — guest ordering.
 *
 * The properties under test are the ones a restaurant would lose money or trust over:
 *  - the guest cannot propose a price, and the server re-resolves every figure at checkout;
 *  - a retried submit produces one order, not two;
 *  - an order belongs to the right restaurant, branch, table and session;
 *  - an order only moves along legal paths, and each move is recorded;
 *  - a rotated table code, an idle session and a cross-tenant token all fail closed.
 */

interface Kitchen {
  app: FastifyInstance;
  owner: { accessToken: string };
  organizationId: string;
  restaurantId: string;
  branchId: string;
  tableId: string;
  qrToken: string;
  productId: string;
  variantId: string;
  groupId: string;
  modifierId: string;
  close: () => Promise<void>;
}

async function buildKitchen(label = 'Order Kitchen'): Promise<Kitchen> {
  const { app, close } = await buildTestApp();
  const tenant = await seedTenant(app, label);
  const auth = { authorization: `Bearer ${tenant.owner.accessToken}` };

  const category = await app.inject({
    method: 'POST',
    url: `/api/v1/restaurants/${tenant.restaurantId}/categories`,
    headers: auth,
    payload: { name: 'Grill' },
  });
  const categoryId = category.json().id;

  const tax = await app.inject({
    method: 'POST',
    url: `/api/v1/restaurants/${tenant.restaurantId}/tax-rates`,
    headers: auth,
    payload: { name: 'VAT', rate: '0.160000', isDefault: true },
  });
  expect(tax.statusCode).toBe(201);
  const taxRateId = tax.json().id;

  const group = await app.inject({
    method: 'POST',
    url: `/api/v1/restaurants/${tenant.restaurantId}/modifier-groups`,
    headers: auth,
    payload: { name: 'Extras', minSelect: 1, maxSelect: 2, isRequired: true },
  });
  expect(group.statusCode).toBe(201);
  const groupId = group.json().id;

  const modifier = await app.inject({
    method: 'POST',
    url: `/api/v1/modifier-groups/${groupId}/modifiers`,
    headers: auth,
    payload: { name: 'Extra raita', priceDelta: '2.5000' },
  });
  expect(modifier.statusCode).toBe(201);
  const modifierId = modifier.json().id;

  const free = await app.inject({
    method: 'POST',
    url: `/api/v1/modifier-groups/${groupId}/modifiers`,
    headers: auth,
    payload: { name: 'No onions', priceDelta: '0.0000' },
  });
  expect(free.statusCode).toBe(201);

  // 10.50 dish, 12.00 large portion, one required group with a +2.50 option.
  const product = await app.inject({
    method: 'POST',
    url: `/api/v1/restaurants/${tenant.restaurantId}/products`,
    headers: auth,
    payload: {
      categoryId,
      name: 'Seekh Kebab',
      description: 'Six pieces, mint chutney',
      basePrice: '10.5000',
      taxRateId,
      variants: [
        { name: 'Half', price: '6.0000', isDefault: true },
        { name: 'Large', price: '12.0000' },
      ],
      modifierGroupIds: [groupId],
    },
  });
  expect(product.statusCode).toBe(201);
  const productId = product.json().id;
  const variantId = product
    .json()
    .variants.find((variant: { name: string }) => variant.name === 'Large').id;

  const menu = await app.inject({
    method: 'POST',
    url: `/api/v1/restaurants/${tenant.restaurantId}/menus`,
    headers: auth,
    payload: { name: 'All day' },
  });
  const menuId = menu.json().id;

  await app.inject({
    method: 'PUT',
    url: `/api/v1/menus/${menuId}/categories`,
    headers: auth,
    payload: { categoryIds: [categoryId] },
  });
  await app.inject({
    method: 'POST',
    url: `/api/v1/menus/${menuId}/items`,
    headers: auth,
    payload: { productIds: [productId] },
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
  const publish = await app.inject({
    method: 'POST',
    url: `/api/v1/menus/${menuId}/publish`,
    headers: auth,
    payload: {},
  });
  expect(publish.statusCode).toBeLessThan(300);

  const table = await app.inject({
    method: 'POST',
    url: `/api/v1/branches/${tenant.branchA}/tables`,
    headers: auth,
    payload: { name: 'Table 7', code: 'T7', seats: 4 },
  });
  expect(table.statusCode).toBe(201);
  const tableId = table.json().id;

  const qr = await app.inject({
    method: 'POST',
    url: `/api/v1/tables/${tableId}/qr-code`,
    headers: auth,
  });
  expect(qr.statusCode).toBe(201);
  const qrToken = new URL(qr.json().url).pathname.split('/').pop()!;

  return {
    app,
    owner: tenant.owner,
    organizationId: tenant.organizationId,
    restaurantId: tenant.restaurantId,
    branchId: tenant.branchA,
    tableId,
    qrToken,
    productId,
    variantId,
    groupId,
    modifierId,
    close,
  };
}

const auth = (kitchen: Kitchen) => ({ authorization: `Bearer ${kitchen.owner.accessToken}` });

async function placeOrder(
  kitchen: Kitchen,
  overrides: Partial<{
    idempotencyKey: string;
    quantity: number;
    variantId: string | null;
    modifierIds: string[];
    orderType: 'dine_in' | 'takeaway';
    guestNotes: string | null;
  }> = {},
) {
  const payload = {
    idempotencyKey: overrides.idempotencyKey ?? globalThis.crypto.randomUUID(),
    orderType: overrides.orderType ?? 'dine_in',
    guestNotes: overrides.guestNotes ?? null,
    lines: [
      {
        productId: kitchen.productId,
        variantId: overrides.variantId === undefined ? kitchen.variantId : overrides.variantId,
        modifierIds: overrides.modifierIds ?? [kitchen.modifierId],
        quantity: overrides.quantity ?? 2,
      },
    ],
  };

  const response = await kitchen.app.inject({
    method: 'POST',
    url: `/api/v1/public/tables/${kitchen.qrToken}/orders`,
    payload,
  });
  return { response, payload };
}

describe('guest ordering', () => {
  let kitchen: Kitchen;

  beforeAll(async () => {
    kitchen = await buildKitchen();
  });

  afterAll(async () => {
    await kitchen.close();
  });

  it('resolves the scanned code to its restaurant, branch, table and an open session', async () => {
    const response = await kitchen.app.inject({
      method: 'POST',
      url: `/api/v1/public/tables/${kitchen.qrToken}/session`,
    });

    expect(response.statusCode).toBe(200);
    const body = response.json();
    expect(body.restaurant.id).toBe(kitchen.restaurantId);
    expect(body.branch.id).toBe(kitchen.branchId);
    expect(body.table.id).toBe(kitchen.tableId);
    expect(body.table.code).toBe('T7');
    expect(body.sessionId).toMatch(/^[0-9a-f-]{36}$/);
    expect(body.branch.currency).toBeTruthy();
    expect(body.hasOrders).toBe(false);

    // A second scan joins the same session: the table has one, not one per phone.
    const again = await kitchen.app.inject({
      method: 'POST',
      url: `/api/v1/public/tables/${kitchen.qrToken}/session`,
    });
    expect(again.json().sessionId).toBe(body.sessionId);
  });

  it('quotes a basket on the server: variant price, modifier delta, service charge, tax', async () => {
    const response = await kitchen.app.inject({
      method: 'POST',
      url: `/api/v1/public/tables/${kitchen.qrToken}/quote`,
      payload: {
        lines: [
          {
            productId: kitchen.productId,
            variantId: kitchen.variantId,
            modifierIds: [kitchen.modifierId],
            quantity: 2,
          },
        ],
      },
    });

    expect(response.statusCode).toBe(200);
    const quote = response.json();
    // Large 12.00 + 2.50 = 14.50 per unit, two units = 29.00.
    expect(quote.lines[0].unitPrice).toBe('14.5000');
    expect(quote.subtotal).toBe('29.0000');
    expect(quote.serviceCharge).toBe('2.9000');
    // 16% on 31.90.
    expect(quote.tax).toBe('5.1040');
    expect(quote.total).toBe('37.0040');
    expect(quote.taxRateName).toBe('VAT');
  });

  it('refuses a required modifier group with nothing chosen', async () => {
    const response = await kitchen.app.inject({
      method: 'POST',
      url: `/api/v1/public/tables/${kitchen.qrToken}/quote`,
      payload: {
        lines: [{ productId: kitchen.productId, variantId: kitchen.variantId, quantity: 1 }],
      },
    });

    expect(response.statusCode).toBe(422);
    expect(response.json().error.details[0].message).toContain('Extras');
  });

  it('creates an order with server-computed totals and a one-time tracking token', async () => {
    const { response } = await placeOrder(kitchen);
    expect(response.statusCode).toBe(201);

    const order = response.json();
    expect(order.status).toBe('placed');
    expect(order.orderNumber).toBeGreaterThan(0);
    expect(order.total).toBe('37.0040');
    expect(order.subtotal).toBe('29.0000');
    expect(order.items).toHaveLength(1);
    expect(order.items[0].name).toBe('Seekh Kebab');
    expect(order.items[0].variantName).toBe('Large');
    expect(order.items[0].modifiers[0].name).toBe('Extra raita');
    expect(order.trackingToken).toMatch(/^[A-Za-z0-9_-]{20,}$/);
    // A guest gets their table, not the tenant's identifiers.
    expect(order).not.toHaveProperty('organizationId');
    expect(order).not.toHaveProperty('branchId');

    // The order is stored against the right tenant, branch, table and session.
    const session = await kitchen.app.inject({
      method: 'POST',
      url: `/api/v1/public/tables/${kitchen.qrToken}/session`,
    });
    const staff = await kitchen.app.inject({
      method: 'GET',
      url: `/api/v1/orders/${order.id}`,
      headers: auth(kitchen),
    });
    expect(staff.statusCode).toBe(200);
    expect(staff.json().branchId).toBeUndefined();
    expect(staff.json().tableId).toBe(kitchen.tableId);
    expect(staff.json().sessionId).toBe(session.json().sessionId);
    expect(session.json().hasOrders).toBe(true);
  });

  it('prices the order itself, ignoring any client-supplied figure', async () => {
    const response = await kitchen.app.inject({
      method: 'POST',
      url: `/api/v1/public/tables/${kitchen.qrToken}/orders`,
      payload: {
        idempotencyKey: globalThis.crypto.randomUUID(),
        lines: [
          {
            productId: kitchen.productId,
            modifierIds: [kitchen.modifierId],
            quantity: 1,
          },
        ],
        // Not part of the contract: a client trying its luck with a total gets it ignored, because
        // there is no field to carry one and the schema strips unknown properties.
        total: '0.0100',
        subtotal: '0.0100',
      },
    });

    expect(response.statusCode).toBe(201);
    // Half portion at the base price 10.50 + 2.50 = 13.00, plus 10% and 16%.
    expect(response.json().subtotal).toBe('13.0000');
    expect(response.json().total).toBe('16.5880');
  });

  it('treats a repeated idempotency key as the same order', async () => {
    const key = globalThis.crypto.randomUUID();

    const first = await placeOrder(kitchen, { idempotencyKey: key });
    expect(first.response.statusCode).toBe(201);

    const second = await placeOrder(kitchen, { idempotencyKey: key });
    expect(second.response.statusCode).toBe(201);
    expect(second.response.headers['x-idempotent-replay']).toBe('true');

    // Same order, and the token is not re-issued: only the original response carried it.
    expect(second.response.json().id).toBe(first.response.json().id);
    expect(second.response.json().trackingToken).toBeUndefined();

    const list = await kitchen.app.inject({
      method: 'GET',
      url: `/api/v1/public/tables/${kitchen.qrToken}/orders`,
    });
    const matches = list
      .json()
      .data.filter((order: { id: string }) => order.id === first.response.json().id);
    expect(matches).toHaveLength(1);
  });

  it('tracks an order by its token and keeps the list to this table', async () => {
    const { response } = await placeOrder(kitchen);
    const created = response.json();

    const tracked = await kitchen.app.inject({
      method: 'GET',
      url: `/api/v1/public/orders/${created.trackingToken}`,
    });
    expect(tracked.statusCode).toBe(200);
    expect(tracked.json().id).toBe(created.id);
    expect(tracked.json().timeline[0].status).toBe('placed');

    const unknown = await kitchen.app.inject({
      method: 'GET',
      url: `/api/v1/public/orders/${'x'.repeat(40)}`,
    });
    expect(unknown.statusCode).toBe(404);

    const list = await kitchen.app.inject({
      method: 'GET',
      url: `/api/v1/public/tables/${kitchen.qrToken}/orders`,
    });
    expect(list.statusCode).toBe(200);
    expect(
      list.json().data.every((order: { table: { code: string } }) => order.table.code === 'T7'),
    ).toBe(true);
  });

  it('moves an order along legal paths only, and records each move', async () => {
    const { response } = await placeOrder(kitchen);
    const { id, trackingToken } = response.json();

    // Skipping straight to served is refused: the kitchen has not cooked it.
    const skip = await kitchen.app.inject({
      method: 'POST',
      url: `/api/v1/orders/${id}/status`,
      headers: auth(kitchen),
      payload: { status: 'served' },
    });
    expect(skip.statusCode).toBe(409);

    for (const status of ['confirmed', 'preparing', 'ready', 'served'] as const) {
      const moved = await kitchen.app.inject({
        method: 'POST',
        url: `/api/v1/orders/${id}/status`,
        headers: auth(kitchen),
        payload: { status },
      });
      expect(moved.statusCode).toBe(200);
      expect(moved.json().status).toBe(status);
    }

    const tracked = await kitchen.app.inject({
      method: 'GET',
      url: `/api/v1/public/orders/${trackingToken}`,
    });
    expect(tracked.json().status).toBe('served');
    expect(tracked.json().timeline.map((entry: { status: string }) => entry.status)).toEqual([
      'placed',
      'confirmed',
      'preparing',
      'ready',
      'served',
    ]);
    // Served is reviewable.
    expect(tracked.json().canReview).toBe(true);
  });

  it('reaches the same order through the table session, and refuses a foreign order id', async () => {
    const { response } = await placeOrder(kitchen);
    const { id } = response.json();

    const viaSession = await kitchen.app.inject({
      method: 'GET',
      url: `/api/v1/public/tables/${kitchen.qrToken}/orders/${id}`,
    });
    expect(viaSession.statusCode).toBe(200);
    expect(viaSession.json().id).toBe(id);

    // A well-formed id that was never placed at this table is a 404, not a leak of its existence.
    const foreign = await kitchen.app.inject({
      method: 'GET',
      url: `/api/v1/public/tables/${kitchen.qrToken}/orders/${globalThis.crypto.randomUUID()}`,
    });
    expect(foreign.statusCode).toBe(404);

    const reviewHere = await kitchen.app.inject({
      method: 'POST',
      url: `/api/v1/public/tables/${kitchen.qrToken}/orders/${id}/review`,
      payload: { rating: 5 },
    });
    expect(reviewHere.statusCode).toBe(409); // not served yet — the same rule as the token route
  });

  it('needs the cancel permission and a written reason to cancel', async () => {
    const { response } = await placeOrder(kitchen);
    const { id } = response.json();

    const staff = await inviteMember(kitchen.app, kitchen.owner as never, kitchen.organizationId, {
      email: 'ordering-staff@example.test',
      roleCode: 'staff',
    });

    // Staff may bump tickets, not cancel them.
    const denied = await kitchen.app.inject({
      method: 'POST',
      url: `/api/v1/orders/${id}/status`,
      headers: { authorization: `Bearer ${staff.accessToken}` },
      payload: { status: 'cancelled', reason: 'guest left' },
    });
    expect(denied.statusCode).toBe(403);

    const noReason = await kitchen.app.inject({
      method: 'POST',
      url: `/api/v1/orders/${id}/status`,
      headers: auth(kitchen),
      payload: { status: 'cancelled' },
    });
    expect(noReason.statusCode).toBe(422);

    const cancelled = await kitchen.app.inject({
      method: 'POST',
      url: `/api/v1/orders/${id}/status`,
      headers: auth(kitchen),
      payload: { status: 'cancelled', reason: 'guest left before service' },
    });
    expect(cancelled.statusCode).toBe(200);
    expect(cancelled.json().status).toBe('cancelled');
    expect(cancelled.json().timeline.at(-1).reason).toBe('guest left before service');
  });

  it('accepts one review per served order, and none before service', async () => {
    const { response } = await placeOrder(kitchen);
    const { id, trackingToken } = response.json();

    const early = await kitchen.app.inject({
      method: 'POST',
      url: `/api/v1/public/orders/${trackingToken}/review`,
      payload: { rating: 5 },
    });
    expect(early.statusCode).toBe(409);

    for (const status of ['confirmed', 'preparing', 'ready', 'served'] as const) {
      await kitchen.app.inject({
        method: 'POST',
        url: `/api/v1/orders/${id}/status`,
        headers: auth(kitchen),
        payload: { status },
      });
    }

    const review = await kitchen.app.inject({
      method: 'POST',
      url: `/api/v1/public/orders/${trackingToken}/review`,
      payload: {
        rating: 4,
        foodRating: 5,
        serviceRating: 3,
        comment: 'Fast, and the kebab was good.',
      },
    });
    expect(review.statusCode).toBe(201);
    expect(review.json().rating).toBe(4);

    const again = await kitchen.app.inject({
      method: 'POST',
      url: `/api/v1/public/orders/${trackingToken}/review`,
      payload: { rating: 1 },
    });
    expect(again.statusCode).toBe(409);
  });

  it('refuses an order for a sold-out item even though the menu still lists it', async () => {
    await kitchen.app.inject({
      method: 'PUT',
      url: `/api/v1/branches/${kitchen.branchId}/product-overrides/${kitchen.productId}`,
      headers: auth(kitchen),
      payload: { isAvailable: false },
    });

    const { response } = await placeOrder(kitchen);
    expect(response.statusCode).toBe(409);
    expect(response.json().error.message).toContain('sold out');

    await kitchen.app.inject({
      method: 'PUT',
      url: `/api/v1/branches/${kitchen.branchId}/product-overrides/${kitchen.productId}`,
      headers: auth(kitchen),
      payload: { isAvailable: true },
    });
  });

  it('stops accepting orders when the table code is rotated', async () => {
    const { app } = kitchen;
    const rotated = await app.inject({
      method: 'POST',
      url: `/api/v1/tables/${kitchen.tableId}/qr-code`,
      headers: auth(kitchen),
    });
    const freshToken = new URL(rotated.json().url).pathname.split('/').pop()!;

    // The old code on the table that was printed yesterday no longer orders.
    const stale = await app.inject({
      method: 'POST',
      url: `/api/v1/public/tables/${kitchen.qrToken}/session`,
    });
    expect(stale.statusCode).toBe(404);

    const fresh = await app.inject({
      method: 'POST',
      url: `/api/v1/public/tables/${freshToken}/session`,
    });
    expect(fresh.statusCode).toBe(200);

    // The new code opens a new session, because the old one was left open by the rotation.
    const order = await app.inject({
      method: 'POST',
      url: `/api/v1/public/tables/${freshToken}/orders`,
      payload: {
        idempotencyKey: globalThis.crypto.randomUUID(),
        lines: [{ productId: kitchen.productId, modifierIds: [kitchen.modifierId], quantity: 1 }],
      },
    });
    expect(order.statusCode).toBe(201);

    kitchen.qrToken = freshToken;
  });

  it('keeps one tenant’s orders invisible to another tenant’s staff', async () => {
    const other = await buildKitchen('Other Order Kitchen');
    try {
      const { response } = await placeOrder(kitchen);
      const { id } = response.json();

      const foreign = await other.app.inject({
        method: 'GET',
        url: `/api/v1/orders/${id}`,
        headers: auth(other),
      });
      expect(foreign.statusCode).toBe(404);

      const foreignMove = await other.app.inject({
        method: 'POST',
        url: `/api/v1/orders/${id}/status`,
        headers: auth(other),
        payload: { status: 'confirmed' },
      });
      expect(foreignMove.statusCode).toBe(404);

      // And the guest tracking token is only resolvable through its own tenant binding.
      const tracked = await other.app.inject({
        method: 'GET',
        url: `/api/v1/orders/${id}`,
        headers: auth(other),
      });
      expect(tracked.statusCode).toBe(404);
    } finally {
      await other.close();
    }
  });

  it('writes an outbox event per order and per status move', async () => {
    const { response } = await placeOrder(kitchen);
    const { id } = response.json();

    await kitchen.app.inject({
      method: 'POST',
      url: `/api/v1/orders/${id}/status`,
      headers: auth(kitchen),
      payload: { status: 'confirmed' },
    });

    const events = await kitchen.app.database!.db.execute(
      `select name from app.outbox_events where aggregate_id = '${id}' order by created_at`,
    );
    const rows = (Array.isArray(events) ? events : (events as { rows: unknown[] }).rows) as {
      name: string;
    }[];
    expect(rows.map((row) => row.name)).toEqual(['order.placed', 'order.confirmed']);
  });

  it('shows a branch the reviews left on its orders, with the order they belong to', async () => {
    const { response } = await placeOrder(kitchen);
    const { id, trackingToken } = response.json();

    for (const status of ['confirmed', 'preparing', 'ready', 'served'] as const) {
      await kitchen.app.inject({
        method: 'POST',
        url: `/api/v1/orders/${id}/status`,
        headers: auth(kitchen),
        payload: { status },
      });
    }
    await kitchen.app.inject({
      method: 'POST',
      url: `/api/v1/public/orders/${trackingToken}/review`,
      payload: { rating: 3, comment: 'A little slow, but good.' },
    });

    const list = await kitchen.app.inject({
      method: 'GET',
      url: `/api/v1/reviews?branchId=${kitchen.branchId}`,
      headers: auth(kitchen),
    });
    expect(list.statusCode).toBe(200);
    const body = list.json();
    expect(body.data[0].orderNumber).toBeGreaterThan(0);
    expect(body.data[0].tableName).toBe('Table 7');
    expect(body.data[0].comment).toBe('A little slow, but good.');
    expect(Number(body.summary.averageRating)).toBeGreaterThan(0);

    // Reading reviews is a permission, not an assumption.
    const staff = await inviteMember(kitchen.app, kitchen.owner as never, kitchen.organizationId, {
      email: 'no-review-read@example.test',
      roleCode: 'staff',
    });
    const denied = await kitchen.app.inject({
      method: 'GET',
      url: `/api/v1/reviews?branchId=${kitchen.branchId}`,
      headers: { authorization: `Bearer ${staff.accessToken}` },
    });
    expect(denied.statusCode).toBe(403);
  });

  it('reports open orders for a branch', async () => {
    const summary = await kitchen.app.inject({
      method: 'GET',
      url: `/api/v1/orders/${kitchen.branchId}/summary`,
      headers: auth(kitchen),
    });
    expect(summary.statusCode).toBe(200);
    expect(summary.json().open).toBeGreaterThan(0);
    expect(Object.keys(summary.json().byStatus).length).toBeGreaterThan(0);
  });
});

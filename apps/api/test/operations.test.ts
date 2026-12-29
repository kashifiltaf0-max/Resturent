import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { buildTestApp } from './helpers';
import { inviteMember, seedTenant, type Session } from './fixtures';

/**
 * M2c — kitchen and order operations.
 *
 * These are the properties a restaurant loses money, guests or both over:
 *  - accepting an order routes every line to a station and promises a time;
 *  - two taps on Accept produce one set of tickets and one 409, never two;
 *  - the order status is derived from the tickets, so the kitchen board and the guest's phone
 *    cannot disagree, and a recall puts the promise back to "cooking";
 *  - an order edited after placement is re-priced by the server and leaves an audit row;
 *  - a refund needs a reason, cannot exceed the bill, and cannot be approved by the person who
 *    asked for it;
 *  - a table cannot be released while food is still with the kitchen.
 */

interface Ops {
  app: FastifyInstance;
  owner: Session;
  organizationId: string;
  restaurantId: string;
  branchId: string;
  tableId: string;
  qrToken: string;
  hotProductId: string;
  barProductId: string;
  close: () => Promise<void>;
}

const headers = (token: string) => ({ authorization: `Bearer ${token}` });

async function buildOps(label = 'Ops Kitchen'): Promise<Ops> {
  const { app, close } = await buildTestApp();
  const tenant = await seedTenant(app, label);
  const auth = headers(tenant.owner.accessToken);

  const category = await app.inject({
    method: 'POST',
    url: `/api/v1/restaurants/${tenant.restaurantId}/categories`,
    headers: auth,
    payload: { name: 'All day' },
  });
  expect(category.statusCode).toBe(201);

  const tax = await app.inject({
    method: 'POST',
    url: `/api/v1/restaurants/${tenant.restaurantId}/tax-rates`,
    headers: auth,
    payload: { name: 'VAT', rate: '0.100000', isDefault: true },
  });
  expect(tax.statusCode).toBe(201);

  const makeProduct = async (name: string, basePrice: string, stationKind: string) => {
    const response = await app.inject({
      method: 'POST',
      url: `/api/v1/restaurants/${tenant.restaurantId}/products`,
      headers: auth,
      payload: { categoryId: category.json().id, name, basePrice, stationKind },
    });
    expect(response.statusCode).toBe(201);
    return response.json().id as string;
  };

  const hotProductId = await makeProduct('Seekh Kebab', '10.5000', 'hot');
  const barProductId = await makeProduct('Mint Lemonade', '3.0000', 'bar');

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
    payload: { productIds: [hotProductId, barProductId] },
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
    payload: { name: 'Table 4', code: 'T4', seats: 4 },
  });
  expect(table.statusCode).toBe(201);
  const tableId = table.json().id;
  const qr = await app.inject({
    method: 'POST',
    url: `/api/v1/tables/${tableId}/qr-code`,
    headers: auth,
  });
  expect(qr.statusCode).toBe(201);

  return {
    app,
    owner: tenant.owner,
    organizationId: tenant.organizationId,
    restaurantId: tenant.restaurantId,
    branchId: tenant.branchA,
    tableId,
    qrToken: new URL(qr.json().url).pathname.split('/').pop()!,
    hotProductId,
    barProductId,
    close,
  };
}

function orderLines(ops: Ops, kind: 'mixed' | 'hot' = 'mixed') {
  const lines = [{ productId: ops.hotProductId, variantId: null, modifierIds: [], quantity: 1 }];
  if (kind === 'mixed') {
    lines.push({ productId: ops.barProductId, variantId: null, modifierIds: [], quantity: 2 });
  }
  return lines;
}

describe('kitchen operations', () => {
  let ops: Ops;
  let orderId: string;
  let hotTicketId: string;
  let barTicketId: string;
  let refundId: string;

  beforeAll(async () => {
    ops = await buildOps();
  });

  afterAll(async () => {
    await ops.close();
  });

  const place = async (kind: 'mixed' | 'hot' = 'mixed') => {
    const response = await ops.app.inject({
      method: 'POST',
      url: `/api/v1/public/tables/${ops.qrToken}/orders`,
      payload: {
        idempotencyKey: globalThis.crypto.randomUUID(),
        orderType: 'dine_in',
        guestNotes: null,
        lines: orderLines(ops, kind),
      },
    });
    expect(response.statusCode).toBe(201);
    return response.json() as { id: string; total: string; status: string };
  };

  it('creates stations, and refuses a duplicate name in the same branch', async () => {
    const grill = await ops.app.inject({
      method: 'POST',
      url: `/api/v1/operations/stations?branchId=${ops.branchId}`,
      headers: headers(ops.owner.accessToken),
      payload: { name: 'Grill', kind: 'hot', defaultPrepMinutes: 8, sortOrder: 1 },
    });
    expect(grill.statusCode).toBe(201);
    expect(grill.json().data).toHaveLength(1);
    expect(grill.json().data[0]).toMatchObject({ name: 'Grill', kind: 'hot', openTickets: 0 });

    const bar = await ops.app.inject({
      method: 'POST',
      url: `/api/v1/operations/stations?branchId=${ops.branchId}`,
      headers: headers(ops.owner.accessToken),
      payload: { name: 'Bar', kind: 'bar', defaultPrepMinutes: 3, sortOrder: 2 },
    });
    expect(bar.statusCode).toBe(201);

    const duplicate = await ops.app.inject({
      method: 'POST',
      url: `/api/v1/operations/stations?branchId=${ops.branchId}`,
      headers: headers(ops.owner.accessToken),
      payload: { name: 'grill' },
    });
    expect(duplicate.statusCode).toBe(409);
  });

  it('accepts an order: one ticket per station, a promise, and an accepted-by record', async () => {
    const order = await place('mixed');
    orderId = order.id;
    expect(order.status).toBe('placed');

    const accepted = await ops.app.inject({
      method: 'POST',
      url: `/api/v1/orders/${orderId}/accept`,
      headers: headers(ops.owner.accessToken),
      payload: {},
    });
    expect(accepted.statusCode).toBe(200);

    const body = accepted.json();
    expect(body.status).toBe('confirmed');
    expect(body.acceptedAt).toBeTruthy();
    expect(body.acceptedByUserId).toBe(ops.owner.userId);
    // The slowest station sets the promise: Grill promises 8, Bar 3.
    expect(body.estimatedPrepMinutes).toBe(8);
    expect(body.estimatedReadyAt).toBeTruthy();
    expect(body.tickets).toHaveLength(2);
    expect(
      body.tickets.map((ticket: { stationName: string }) => ticket.stationName).sort(),
    ).toEqual(['Bar', 'Grill']);

    hotTicketId = body.tickets.find(
      (ticket: { stationName: string }) => ticket.stationName === 'Grill',
    ).id;
    barTicketId = body.tickets.find(
      (ticket: { stationName: string }) => ticket.stationName === 'Bar',
    ).id;
  });

  it('treats a second accept as a replay rather than a second set of tickets', async () => {
    const again = await ops.app.inject({
      method: 'POST',
      url: `/api/v1/orders/${orderId}/accept`,
      headers: headers(ops.owner.accessToken),
      payload: {},
    });
    expect(again.statusCode).toBe(200);

    const board = await ops.app.inject({
      method: 'GET',
      url: `/api/v1/operations/kitchen/board?branchId=${ops.branchId}`,
      headers: headers(ops.owner.accessToken),
    });
    expect(board.statusCode).toBe(200);
    expect(board.json().tickets).toHaveLength(2);
  });

  it('shows the kitchen what to cook, in rush order, with the table on the ticket', async () => {
    const board = await ops.app.inject({
      method: 'GET',
      url: `/api/v1/operations/kitchen/board?branchId=${ops.branchId}`,
      headers: headers(ops.owner.accessToken),
    });
    const tickets = board.json().tickets as {
      stationName: string;
      tableName: string;
      items: { name: string; quantity: number }[];
      ageMinutes: number;
    }[];

    const grill = tickets.find((ticket) => ticket.stationName === 'Grill');
    expect(grill?.tableName).toBe('Table 4');
    expect(grill?.items).toEqual([{ ...grill?.items[0], name: 'Seekh Kebab', quantity: 1 }]);
    const bar = tickets.find((ticket) => ticket.stationName === 'Bar');
    expect(bar?.items[0]).toMatchObject({ name: 'Mint Lemonade', quantity: 2 });

    // The stations report their own load, so the screen needs one call.
    const stations = await ops.app.inject({
      method: 'GET',
      url: `/api/v1/operations/stations?branchId=${ops.branchId}`,
      headers: headers(ops.owner.accessToken),
    });
    const byName = Object.fromEntries(
      (stations.json().data as { name: string; openTickets: number }[]).map((station) => [
        station.name,
        station.openTickets,
      ]),
    );
    expect(byName).toEqual({ Grill: 1, Bar: 1 });
  });

  it('derives the order status from the tickets: preparing, then ready, then back on recall', async () => {
    const started = await ops.app.inject({
      method: 'POST',
      url: `/api/v1/operations/tickets/${hotTicketId}/start`,
      headers: headers(ops.owner.accessToken),
      payload: {},
    });
    expect(started.statusCode).toBe(200);
    expect(started.json().status).toBe('preparing');

    const readyHot = await ops.app.inject({
      method: 'POST',
      url: `/api/v1/operations/tickets/${hotTicketId}/ready`,
      headers: headers(ops.owner.accessToken),
      payload: {},
    });
    // One station is done, the other has not started: the order is still being cooked.
    expect(readyHot.json().status).toBe('preparing');

    const readyBar = await ops.app.inject({
      method: 'POST',
      url: `/api/v1/operations/tickets/${barTicketId}/ready`,
      headers: headers(ops.owner.accessToken),
      payload: {},
    });
    expect(readyBar.json().status).toBe('ready');

    const recall = await ops.app.inject({
      method: 'POST',
      url: `/api/v1/operations/tickets/${barTicketId}/recall`,
      headers: headers(ops.owner.accessToken),
      payload: { reason: 'Lemonade was flat' },
    });
    expect(recall.statusCode).toBe(200);
    expect(recall.json().status).toBe('preparing');
    const barTicket = recall
      .json()
      .tickets.find((ticket: { id: string }) => ticket.id === barTicketId);
    expect(barTicket).toMatchObject({ status: 'in_progress', recallCount: 1 });

    const back = await ops.app.inject({
      method: 'POST',
      url: `/api/v1/operations/tickets/${barTicketId}/ready`,
      headers: headers(ops.owner.accessToken),
      payload: {},
    });
    expect(back.json().status).toBe('ready');
  });

  it('edits an order that is already with the kitchen and records why', async () => {
    // A fresh order, so this test does not depend on how far the previous one got through service.
    const editable = await place('mixed');
    const accepted = await ops.app.inject({
      method: 'POST',
      url: `/api/v1/orders/${editable.id}/accept`,
      headers: headers(ops.owner.accessToken),
      payload: {},
    });
    expect(accepted.statusCode).toBe(200);
    const grillTicket = (accepted.json().tickets as { id: string; stationName: string }[]).find(
      (ticket) => ticket.stationName === 'Grill',
    )!;
    // Cooking, not ready: the window in which a change is still honest.
    const started = await ops.app.inject({
      method: 'POST',
      url: `/api/v1/operations/tickets/${grillTicket.id}/start`,
      headers: headers(ops.owner.accessToken),
      payload: {},
    });
    expect(started.json().status).toBe('preparing');

    const before = await ops.app.inject({
      method: 'GET',
      url: `/api/v1/operations/orders/${editable.id}/detail`,
      headers: headers(ops.owner.accessToken),
    });
    const beforeTotal = before.json().total as string;

    const added = await ops.app.inject({
      method: 'PATCH',
      url: `/api/v1/orders/${editable.id}`,
      headers: headers(ops.owner.accessToken),
      payload: {
        addLines: [{ productId: ops.hotProductId, variantId: null, modifierIds: [], quantity: 1 }],
        reason: 'Guest added another kebab',
      },
    });
    expect(added.statusCode).toBe(200);
    // 10.50 more, re-priced by the server from the published menu.
    expect(Number(added.json().total)).toBeCloseTo(Number(beforeTotal) + 10.5 * 1.1 * 1.1, 2);
    expect(added.json().items).toHaveLength(3);
    // A line added to the Grill reuses the open Grill ticket rather than opening a second one.
    expect(added.json().tickets).toHaveLength(2);

    const detail = await ops.app.inject({
      method: 'GET',
      url: `/api/v1/operations/orders/${editable.id}/detail`,
      headers: headers(ops.owner.accessToken),
    });
    const edits = detail.json().edits as { kind: string; reason: string }[];
    expect(edits[0]).toMatchObject({ kind: 'items_added', reason: 'Guest added another kebab' });

    const addedItemId =
      (added.json().items as { id: string; name: string }[]).filter(
        (item) => item.name === 'Seekh Kebab',
      )[1]?.id ?? '';
    const removed = await ops.app.inject({
      method: 'PATCH',
      url: `/api/v1/orders/${editable.id}`,
      headers: headers(ops.owner.accessToken),
      payload: { removeItemIds: [addedItemId], reason: 'Ordered by mistake' },
    });
    expect(removed.statusCode).toBe(200);
    expect(removed.json().items).toHaveLength(2);
    expect(removed.json().total).toBe(beforeTotal);
  });

  it('refuses an edit that would empty the order, and one after the food is ready', async () => {
    const editable = await place('mixed');
    const accepted = await ops.app.inject({
      method: 'POST',
      url: `/api/v1/orders/${editable.id}/accept`,
      headers: headers(ops.owner.accessToken),
      payload: {},
    });
    const detail = await ops.app.inject({
      method: 'GET',
      url: `/api/v1/operations/orders/${editable.id}/detail`,
      headers: headers(ops.owner.accessToken),
    });
    const allIds = (detail.json().items as { id: string }[]).map((item) => item.id);

    const empty = await ops.app.inject({
      method: 'PATCH',
      url: `/api/v1/orders/${editable.id}`,
      headers: headers(ops.owner.accessToken),
      payload: { removeItemIds: allIds, reason: 'Everything' },
    });
    expect(empty.statusCode).toBe(422);

    // Once every ticket is ready the bill is settled: edits stop, cancellation and refund start.
    for (const ticket of accepted.json().tickets as { id: string }[]) {
      const ready = await ops.app.inject({
        method: 'POST',
        url: `/api/v1/operations/tickets/${ticket.id}/ready`,
        headers: headers(ops.owner.accessToken),
        payload: {},
      });
      expect(ready.statusCode).toBe(200);
    }

    const tooLate = await ops.app.inject({
      method: 'PATCH',
      url: `/api/v1/orders/${editable.id}`,
      headers: headers(ops.owner.accessToken),
      payload: {
        addLines: [{ productId: ops.hotProductId, variantId: null, modifierIds: [], quantity: 1 }],
        reason: 'One more',
      },
    });
    expect(tooLate.statusCode).toBe(409);
  });

  it('records a refund, caps it at the bill, and keeps the requester out of the decision', async () => {
    const requested = await ops.app.inject({
      method: 'POST',
      url: `/api/v1/orders/${orderId}/refunds`,
      headers: headers(ops.owner.accessToken),
      payload: { amount: '5.0000', reason: 'Kebab was cold' },
    });
    expect(requested.statusCode).toBe(201);
    expect(requested.json()).toMatchObject({ amount: '5.0000', status: 'requested' });
    refundId = requested.json().id;

    const detail = await ops.app.inject({
      method: 'GET',
      url: `/api/v1/operations/orders/${orderId}/detail`,
      headers: headers(ops.owner.accessToken),
    });
    const over = await ops.app.inject({
      method: 'POST',
      url: `/api/v1/orders/${orderId}/refunds`,
      headers: headers(ops.owner.accessToken),
      payload: { amount: detail.json().total, reason: 'More than the bill' },
    });
    expect(over.statusCode).toBe(422);

    const selfApprove = await ops.app.inject({
      method: 'POST',
      url: `/api/v1/operations/refunds/${refundId}/decision`,
      headers: headers(ops.owner.accessToken),
      payload: { decision: 'approve' },
    });
    expect(selfApprove.statusCode).toBe(403);

    const manager = await inviteMember(ops.app, ops.owner, ops.organizationId, {
      email: 'refund-manager@example.test',
      roleCode: 'manager',
    });
    const approved = await ops.app.inject({
      method: 'POST',
      url: `/api/v1/operations/refunds/${refundId}/decision`,
      headers: headers(manager.accessToken),
      payload: { decision: 'approve', note: 'Verified with the kitchen' },
    });
    expect(approved.statusCode).toBe(200);
    expect(approved.json()).toMatchObject({
      status: 'approved',
      decisionNote: 'Verified with the kitchen',
    });
    expect(approved.json().decidedAt).toBeTruthy();

    const twice = await ops.app.inject({
      method: 'POST',
      url: `/api/v1/operations/refunds/${refundId}/decision`,
      headers: headers(manager.accessToken),
      payload: { decision: 'reject' },
    });
    expect(twice.statusCode).toBe(409);
  });

  it('keeps money-moving permissions away from staff', async () => {
    const staff = await inviteMember(ops.app, ops.owner, ops.organizationId, {
      email: 'kitchen-staff@example.test',
      roleCode: 'staff',
    });

    const approve = await ops.app.inject({
      method: 'POST',
      url: `/api/v1/operations/refunds/${refundId}/decision`,
      headers: headers(staff.accessToken),
      payload: { decision: 'approve' },
    });
    expect(approve.statusCode).toBe(403);

    const rejectOrder = await ops.app.inject({
      method: 'POST',
      url: `/api/v1/orders/${orderId}/reject`,
      headers: headers(staff.accessToken),
      payload: { reason: 'Out of stock' },
    });
    expect(rejectOrder.statusCode).toBe(403);

    // …but staff do run the kitchen.
    const board = await ops.app.inject({
      method: 'GET',
      url: `/api/v1/operations/kitchen/board?branchId=${ops.branchId}`,
      headers: headers(staff.accessToken),
    });
    expect(board.statusCode).toBe(200);
  });

  it('rejects an order with a reason the guest can read, and refunds it on request', async () => {
    const fresh = await place('hot');
    const rejected = await ops.app.inject({
      method: 'POST',
      url: `/api/v1/orders/${fresh.id}/reject`,
      headers: headers(ops.owner.accessToken),
      payload: { reason: 'The grill is out of gas', requestRefund: true },
    });
    expect(rejected.statusCode).toBe(200);
    expect(rejected.json().status).toBe('cancelled');
    expect(rejected.json().rejectionReason).toBe('The grill is out of gas');

    const detail = await ops.app.inject({
      method: 'GET',
      url: `/api/v1/operations/orders/${fresh.id}/detail`,
      headers: headers(ops.owner.accessToken),
    });
    expect(detail.json().refunds[0]).toMatchObject({
      status: 'requested',
      amount: rejected.json().total,
    });

    // A rejected order cannot be accepted afterwards, and rejection does not tick anything off.
    const accept = await ops.app.inject({
      method: 'POST',
      url: `/api/v1/orders/${fresh.id}/accept`,
      headers: headers(ops.owner.accessToken),
      payload: {},
    });
    expect(accept.statusCode).toBe(409);
  });

  it('rushes an order and moves it to the top of the kitchen queue', async () => {
    const rushed = await place('hot');
    const accepted = await ops.app.inject({
      method: 'POST',
      url: `/api/v1/orders/${rushed.id}/accept`,
      headers: headers(ops.owner.accessToken),
      payload: {},
    });
    expect(accepted.statusCode).toBe(200);

    const priority = await ops.app.inject({
      method: 'POST',
      url: `/api/v1/orders/${rushed.id}/priority`,
      headers: headers(ops.owner.accessToken),
      payload: { priority: 2, reason: 'Guest has a train to catch' },
    });
    expect(priority.statusCode).toBe(200);
    expect(priority.json().priority).toBe(2);

    const board = await ops.app.inject({
      method: 'GET',
      url: `/api/v1/operations/kitchen/board?branchId=${ops.branchId}`,
      headers: headers(ops.owner.accessToken),
    });
    const tickets = board.json().tickets as { orderId: string; priority: number }[];
    expect(tickets[0]?.priority).toBe(2);
    expect(tickets[0]?.orderId).toBe(rushed.id);
  });

  it('summarises the branch and lists what needs a human', async () => {
    // One order nobody has picked up yet — that is exactly what the attention queue is for.
    const waiting = await place('hot');

    const board = await ops.app.inject({
      method: 'GET',
      url: `/api/v1/operations/branch/${ops.branchId}/board`,
      headers: headers(ops.owner.accessToken),
    });
    expect(board.statusCode).toBe(200);
    const body = board.json();

    expect(body.summary.currency).toBeTruthy();
    expect(body.summary.awaitingAcceptance).toBeGreaterThanOrEqual(1);
    expect(
      body.orders.some((order: { id: string; status: string }) => order.id === waiting.id),
    ).toBe(true);
    expect(body.summary.inProgress).toBeGreaterThanOrEqual(1);
    expect(body.orders.every((order: { status: string }) => order.status !== 'completed')).toBe(
      true,
    );
    expect(
      body.attention.some((item: { kind: string }) => item.kind === 'awaiting_acceptance'),
    ).toBe(true);
    expect(body.attention.some((item: { kind: string }) => item.kind === 'refund_requested')).toBe(
      true,
    );
  });

  it('answers the history question with the orders and what they came to', async () => {
    const history = await ops.app.inject({
      method: 'GET',
      url: `/api/v1/operations/branch/${ops.branchId}/history?limit=50`,
      headers: headers(ops.owner.accessToken),
    });
    expect(history.statusCode).toBe(200);
    const body = history.json();
    expect(body.data.length).toBeGreaterThanOrEqual(3);
    expect(body.summary.count).toBe(body.data.length);
    expect(body.summary.cancelled).toBeGreaterThanOrEqual(1);
  });

  it('shows live tables and will not release one while food is still being cooked', async () => {
    const tables = await ops.app.inject({
      method: 'GET',
      url: `/api/v1/operations/branch/${ops.branchId}/tables`,
      headers: headers(ops.owner.accessToken),
    });
    expect(tables.statusCode).toBe(200);
    const table = tables
      .json()
      .data.find((row: { tableId: string }) => row.tableId === ops.tableId);
    expect(table).toMatchObject({ name: 'Table 4', status: 'occupied' });
    expect(table.sessionId).toMatch(/^[0-9a-f-]{36}$/);
    expect(Number(table.runningTotal)).toBeGreaterThan(0);

    const blocked = await ops.app.inject({
      method: 'POST',
      url: `/api/v1/operations/sessions/${table.sessionId}/close`,
      headers: headers(ops.owner.accessToken),
      payload: {},
    });
    expect(blocked.statusCode).toBe(409);
  });

  it('closes a settled table: served orders complete, the table frees up', async () => {
    // Serve and complete everything still open at this table, then close the session.
    const board = await ops.app.inject({
      method: 'GET',
      url: `/api/v1/operations/branch/${ops.branchId}/board`,
      headers: headers(ops.owner.accessToken),
    });
    for (const order of board.json().orders as { id: string; status: string }[]) {
      if (order.status === 'placed') {
        await ops.app.inject({
          method: 'POST',
          url: `/api/v1/orders/${order.id}/reject`,
          headers: headers(ops.owner.accessToken),
          payload: { reason: 'Closing time' },
        });
        continue;
      }
      if (['confirmed', 'preparing'].includes(order.status)) {
        for (const ticket of (
          await ops.app.inject({
            method: 'GET',
            url: `/api/v1/operations/kitchen/board?branchId=${ops.branchId}&includeReady=true`,
            headers: headers(ops.owner.accessToken),
          })
        ).json().tickets as { id: string; orderId: string }[]) {
          if (ticket.orderId !== order.id) continue;
          await ops.app.inject({
            method: 'POST',
            url: `/api/v1/operations/tickets/${ticket.id}/ready`,
            headers: headers(ops.owner.accessToken),
            payload: {},
          });
        }
      }
      await ops.app.inject({
        method: 'POST',
        url: `/api/v1/orders/${order.id}/status`,
        headers: headers(ops.owner.accessToken),
        payload: { status: 'served' },
      });
    }

    const tables = await ops.app.inject({
      method: 'GET',
      url: `/api/v1/operations/branch/${ops.branchId}/tables`,
      headers: headers(ops.owner.accessToken),
    });
    const sessionId = tables
      .json()
      .data.find((row: { tableId: string }) => row.tableId === ops.tableId).sessionId;

    const closed = await ops.app.inject({
      method: 'POST',
      url: `/api/v1/operations/sessions/${sessionId}/close`,
      headers: headers(ops.owner.accessToken),
      payload: { reason: 'Bill settled' },
    });
    expect(closed.statusCode).toBe(200);

    const after = closed
      .json()
      .data.find((row: { tableId: string }) => row.tableId === ops.tableId);
    expect(after).toMatchObject({ status: 'available', sessionId: null, activeOrders: 0 });

    // Serving is not completing: closing the session is what finishes the visit.
    const detail = await ops.app.inject({
      method: 'GET',
      url: `/api/v1/operations/orders/${orderId}/detail`,
      headers: headers(ops.owner.accessToken),
    });
    expect(detail.json().status).toBe('completed');
  });

  it('keeps one tenant’s kitchen invisible to another', async () => {
    const other = await buildOps('Other Ops');
    try {
      const peek = await other.app.inject({
        method: 'GET',
        url: `/api/v1/operations/orders/${orderId}/detail`,
        headers: headers(other.owner.accessToken),
      });
      expect(peek.statusCode).toBe(404);

      const board = await other.app.inject({
        method: 'GET',
        url: `/api/v1/operations/kitchen/board?branchId=${ops.branchId}`,
        headers: headers(other.owner.accessToken),
      });
      expect(board.statusCode).toBe(404);
    } finally {
      await other.close();
    }
  });
});

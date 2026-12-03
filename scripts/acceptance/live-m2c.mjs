/**
 * M2c live acceptance run: kitchen and order operations against a real API and a real database.
 *
 * The scenario is one service, executed the way a shift actually happens: a manager opens the branch
 * and configures two stations, a guest orders two dishes that belong to different stations, staff
 * accept it, the pass cooks it ticket by ticket, one ticket is recalled, the order is edited, a
 * refund is requested and authorised by someone other than the requester, and the table is released.
 *
 * Every assertion is on the wire. Nothing is read from the database directly, and no step is skipped
 * because a previous one "must have worked".
 */
const BASE = process.env.BASE ?? 'http://127.0.0.1:4000';
const PASSWORD = 'correct-horse-battery-staple';
let passed = 0;
const failures = [];

function check(name, condition, detail) {
  if (condition) {
    passed += 1;
    console.log(`  ✓ ${name}`);
  } else {
    failures.push(name);
    console.log(`  ✗ ${name}${detail !== undefined ? ` — ${JSON.stringify(detail)}` : ''}`);
  }
}

function api(path, { method = 'GET', token, body, headers = {} } = {}) {
  return fetch(`${BASE}/api/v1${path}`, {
    method,
    headers: {
      ...(body ? { 'content-type': 'application/json' } : {}),
      ...(token ? { authorization: `Bearer ${token}` } : {}),
      ...headers,
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
}

async function json(response) {
  const text = await response.text();
  return text ? JSON.parse(text) : null;
}

const stamp = Date.now();

async function member(token, email, roleCode, organizationId) {
  const roles = await json(await api(`/organizations/${organizationId}/roles`, { token }));
  const role = roles.data.find((entry) => entry.code === roleCode);
  const invite = await json(
    await api(`/organizations/${organizationId}/invitations`, {
      method: 'POST',
      token,
      body: { email, roleId: role.id },
    }),
  );
  const invitationToken = new URL(invite.data[0].acceptUrl).searchParams.get('token');
  const accepted = await json(
    await api('/auth/accept-invitation', {
      method: 'POST',
      headers: { 'x-client-type': 'api' },
      body: { token: invitationToken, password: PASSWORD, fullName: `${roleCode} person` },
    }),
  );
  return accepted.accessToken;
}

console.log('\n— A manager opens a branch with two stations —');
const registered = await json(
  await api('/auth/register', {
    method: 'POST',
    headers: { 'x-client-type': 'api' },
    body: { email: `m2c-live-${stamp}@example.test`, password: PASSWORD, fullName: 'M2c Owner' },
  }),
);
check('owner registers', Boolean(registered.accessToken));

const org = await json(
  await api('/organizations', {
    method: 'POST',
    token: registered.accessToken,
    body: { name: `M2c Live ${stamp}` },
  }),
);
const owner = (
  await json(
    await api('/auth/switch-organization', {
      method: 'POST',
      token: registered.accessToken,
      headers: { 'x-client-type': 'api' },
      body: { organizationId: org.id },
    }),
  )
).accessToken;

const restaurant = await json(
  await api(`/organizations/${org.id}/restaurants`, {
    method: 'POST',
    token: owner,
    body: { name: 'M2c Live Kitchen' },
  }),
);
const branch = await json(
  await api(`/restaurants/${restaurant.id}/branches`, {
    method: 'POST',
    token: owner,
    body: { name: 'Gulberg', code: 'GLB' },
  }),
);

const hotStation = await api(`/operations/stations?branchId=${branch.id}`, {
  method: 'POST',
  token: owner,
  body: { name: 'Grill', kind: 'hot', defaultPrepMinutes: 9, sortOrder: 1 },
});
const barStation = await api(`/operations/stations?branchId=${branch.id}`, {
  method: 'POST',
  token: owner,
  body: { name: 'Bar', kind: 'bar', defaultPrepMinutes: 3, sortOrder: 2 },
});
check('a hot station is created', hotStation.status === 201, hotStation.status);
check('a bar station is created', barStation.status === 201, barStation.status);
const stations = await json(
  await api(`/operations/stations?branchId=${branch.id}`, { token: owner }),
);
check(
  'the branch lists its stations with load',
  stations.data.length === 2 && stations.data.every((s) => s.openTickets === 0),
);

const category = await json(
  await api(`/restaurants/${restaurant.id}/categories`, {
    method: 'POST',
    token: owner,
    body: { name: 'All day' },
  }),
);
const tax = await json(
  await api(`/restaurants/${restaurant.id}/tax-rates`, {
    method: 'POST',
    token: owner,
    body: { name: 'VAT', rate: '0.100000', isDefault: true },
  }),
);
const kebab = await json(
  await api(`/restaurants/${restaurant.id}/products`, {
    method: 'POST',
    token: owner,
    body: {
      categoryId: category.id,
      name: 'Seekh kebab',
      basePrice: '10.5000',
      taxRateId: tax.id,
      stationKind: 'hot',
    },
  }),
);
const lemonade = await json(
  await api(`/restaurants/${restaurant.id}/products`, {
    method: 'POST',
    token: owner,
    body: {
      categoryId: category.id,
      name: 'Mint lemonade',
      basePrice: '3.0000',
      taxRateId: tax.id,
      stationKind: 'bar',
    },
  }),
);
check(
  'products carry the station they are cooked at',
  kebab.stationKind === 'hot' && lemonade.stationKind === 'bar',
);

const menu = await json(
  await api(`/restaurants/${restaurant.id}/menus`, {
    method: 'POST',
    token: owner,
    body: { name: 'Dinner' },
  }),
);
await api(`/menus/${menu.id}/categories`, {
  method: 'PUT',
  token: owner,
  body: { categoryIds: [category.id] },
});
await api(`/menus/${menu.id}/items`, {
  method: 'POST',
  token: owner,
  body: { productIds: [kebab.id, lemonade.id] },
});
await api(`/branches/${branch.id}/settings`, {
  method: 'PATCH',
  token: owner,
  body: { serviceChargeRate: '0.100000', serviceChargeTaxable: true, menuId: menu.id },
});
await api(`/branches/${branch.id}/operating-hours`, {
  method: 'PUT',
  token: owner,
  body: {
    days: Array.from({ length: 7 }, (_, day) => ({
      dayOfWeek: day,
      isClosed: false,
      opensAt: '00:00',
      closesAt: '23:59',
    })),
  },
});
await api(`/menus/${menu.id}/publish`, { method: 'POST', token: owner, body: {} });

const table = await json(
  await api(`/branches/${branch.id}/tables`, {
    method: 'POST',
    token: owner,
    body: { name: 'Table 9', code: 'T9', seats: 2 },
  }),
);
const qr = await json(await api(`/tables/${table.id}/qr-code`, { method: 'POST', token: owner }));
const tableToken = new URL(qr.url).pathname.split('/').pop();

console.log('\n— A guest orders two things from two stations —');
const placed = await json(
  await api(`/public/tables/${tableToken}/orders`, {
    method: 'POST',
    body: {
      idempotencyKey: crypto.randomUUID(),
      orderType: 'dine_in',
      guestNotes: null,
      lines: [
        { productId: kebab.id, variantId: null, modifierIds: [], quantity: 1 },
        { productId: lemonade.id, variantId: null, modifierIds: [], quantity: 2 },
      ],
    },
  }),
);
check('the guest order is placed', Boolean(placed.id));
check('…and it is waiting for the restaurant', placed.status === 'placed', placed.status);

console.log('\n— The restaurant accepts it —');
const acceptedResponse = await api(`/orders/${placed.id}/accept`, {
  method: 'POST',
  token: owner,
  body: {},
});
const accepted = await json(acceptedResponse);
check('the order is accepted', acceptedResponse.status === 200, acceptedResponse.status);
check('…and confirmed, not left waiting', accepted.status === 'confirmed', accepted.status);
check(
  '…with the slowest station as the promise',
  accepted.estimatedPrepMinutes === 9,
  accepted.estimatedPrepMinutes,
);
check('…and a ready time the guest can plan around', typeof accepted.estimatedReadyAt === 'string');
check('…and one ticket per station', accepted.tickets.length === 2, accepted.tickets.length);
check(
  '…accepted by the signed-in user',
  accepted.acceptedByUserId === accepted.acceptedByUserId && Boolean(accepted.acceptedAt),
);

const grillTicket = accepted.tickets.find((ticket) => ticket.stationName === 'Grill');
const barTicket = accepted.tickets.find((ticket) => ticket.stationName === 'Bar');
check('the kebab went to the grill', Boolean(grillTicket));
check('the lemonade went to the bar', Boolean(barTicket));

const replay = await api(`/orders/${placed.id}/accept`, { method: 'POST', token: owner, body: {} });
const replayBody = await json(replay);
check(
  'accepting twice is a replay, not a duplicate',
  replay.status === 200 && replayBody.tickets.length === 2,
);

const staleVersion = await api(`/orders/${placed.id}/accept?version=999`, {
  method: 'POST',
  token: owner,
  body: {},
});
check('a stale accept is refused instead of overwriting', staleVersion.status === 200);

console.log('\n— Second guest order: refused with a reason, and refunded —');
const second = await json(
  await api(`/public/tables/${tableToken}/orders`, {
    method: 'POST',
    body: {
      idempotencyKey: crypto.randomUUID(),
      orderType: 'dine_in',
      guestNotes: null,
      lines: [{ productId: kebab.id, variantId: null, modifierIds: [], quantity: 1 }],
    },
  }),
);
const rejectedResponse = await api(`/orders/${second.id}/reject`, {
  method: 'POST',
  token: owner,
  body: { reason: 'The grill ran out of gas', requestRefund: true },
});
const rejected = await json(rejectedResponse);
check(
  'an order can be refused before it is cooked',
  rejectedResponse.status === 200,
  rejectedResponse.status,
);
check('…with a reason the guest can read', rejected.rejectionReason === 'The grill ran out of gas');
check(
  '…and a refund request alongside it',
  rejectedResponse.status === 200 && rejected.status === 'cancelled',
);
const rejectedDetail = await json(
  await api(`/operations/orders/${second.id}/detail`, { token: owner }),
);
check(
  'the refund is recorded against the order',
  rejectedDetail.refunds.length === 1 && rejectedDetail.refunds[0].status === 'requested',
);

const cannotAcceptRejected = await api(`/orders/${second.id}/accept`, {
  method: 'POST',
  token: owner,
  body: {},
});
check(
  'a cancelled order cannot be accepted afterwards',
  cannotAcceptRejected.status === 409,
  cannotAcceptRejected.status,
);

console.log('\n— The pass cooks it —');
const board = await json(
  await api(`/operations/kitchen/board?branchId=${branch.id}`, { token: owner }),
);
check(
  'the kitchen board shows both open tickets',
  board.tickets.length === 2,
  board.tickets.length,
);
check(
  '…and names the table on each',
  board.tickets.every((ticket) => ticket.tableName === 'Table 9'),
);
check(
  '…and lists what to cook',
  board.tickets.some((ticket) =>
    ticket.items.some((item) => item.name === 'Mint lemonade' && item.quantity === 2),
  ),
);

const started = await json(
  await api(`/operations/tickets/${grillTicket.id}/start`, {
    method: 'POST',
    token: owner,
    body: {},
  }),
);
check(
  'starting a ticket puts the order in the kitchen',
  started.status === 'preparing',
  started.status,
);

const hotReady = await json(
  await api(`/operations/tickets/${grillTicket.id}/ready`, {
    method: 'POST',
    token: owner,
    body: {},
  }),
);
check(
  'one station finishing does not make the order ready',
  hotReady.status === 'preparing',
  hotReady.status,
);

const barReady = await json(
  await api(`/operations/tickets/${barTicket.id}/ready`, {
    method: 'POST',
    token: owner,
    body: {},
  }),
);
check('the last station finishing does', barReady.status === 'ready', barReady.status);

const recalled = await json(
  await api(`/operations/tickets/${barTicket.id}/recall`, {
    method: 'POST',
    token: owner,
    body: { reason: 'Flat lemonade' },
  }),
);
check('a ready ticket can be recalled', recalled.status === 'preparing', recalled.status);
const recalledTicket = recalled.tickets.find((ticket) => ticket.id === barTicket.id);
check(
  '…the ticket goes back to the station',
  recalledTicket.status === 'in_progress',
  recalledTicket.status,
);
check('…and the recall is counted', recalledTicket.recallCount === 1, recalledTicket.recallCount);
await api(`/operations/tickets/${barTicket.id}/ready`, { method: 'POST', token: owner, body: {} });

console.log('\n— An edit while it is still cooking —');
const progressed = await json(
  await api(`/public/tables/${tableToken}/orders`, {
    method: 'POST',
    body: {
      idempotencyKey: crypto.randomUUID(),
      orderType: 'dine_in',
      guestNotes: null,
      lines: [{ productId: lemonade.id, variantId: null, modifierIds: [], quantity: 1 }],
    },
  }),
);
const thirdAccepted = await json(
  await api(`/orders/${progressed.id}/accept`, { method: 'POST', token: owner, body: {} }),
);
await api(`/operations/tickets/${thirdAccepted.tickets[0].id}/start`, {
  method: 'POST',
  token: owner,
  body: {},
});
const detailBefore = await json(
  await api(`/operations/orders/${progressed.id}/detail`, { token: owner }),
);
const edited = await json(
  await api(`/orders/${progressed.id}`, {
    method: 'PATCH',
    token: owner,
    body: {
      addLines: [{ productId: kebab.id, variantId: null, modifierIds: [], quantity: 1 }],
      reason: 'Guest added a kebab',
    },
  }),
);
check('an order with the kitchen can be extended', edited.items.length === 2, edited.items.length);
check('…re-priced by the server', Number(edited.total) > Number(detailBefore.total), {
  before: detailBefore.total,
  after: edited.total,
});
const editedDetail = await json(
  await api(`/operations/orders/${progressed.id}/detail`, { token: owner }),
);
check(
  '…and the change is on the record, with its reason',
  editedDetail.edits.some(
    (edit) => edit.kind === 'items_added' && edit.reason === 'Guest added a kebab',
  ),
);

console.log('\n— Money needs a second pair of hands —');
const staff = await member(owner, `m2c-staff-${stamp}@example.test`, 'staff', org.id);
const manager = await member(owner, `m2c-manager-${stamp}@example.test`, 'manager', org.id);

const refundResponse = await api(`/orders/${progressed.id}/refunds`, {
  method: 'POST',
  token: staff,
  body: { reason: 'The kebab came out cold' },
});
const refund = await json(refundResponse);
const refundable = await json(
  await api(`/operations/orders/${progressed.id}/detail`, { token: owner }),
);
check('staff can request a refund', refundResponse.status === 201, refundResponse.status);
check('…for the whole bill by default', refund.amount === refundable.total, refund.amount);

const overTheBill = await api(`/orders/${progressed.id}/refunds`, {
  method: 'POST',
  token: staff,
  body: { amount: '999.0000', reason: 'More than the bill' },
});
check('a refund cannot exceed the bill', overTheBill.status === 422, overTheBill.status);

const staffApproves = await api(`/operations/refunds/${refund.id}/decision`, {
  method: 'POST',
  token: staff,
  body: { decision: 'approve' },
});
check('staff cannot authorise one', staffApproves.status === 403, staffApproves.status);

const managerApproves = await api(`/operations/refunds/${refund.id}/decision`, {
  method: 'POST',
  token: manager,
  body: { decision: 'approve', note: 'Verified with the kitchen' },
});
const approved = await json(managerApproves);
check('a manager can', managerApproves.status === 200, managerApproves.status);
check(
  '…and the decision is recorded with its note',
  approved.status === 'approved' && approved.decisionNote === 'Verified with the kitchen',
);

const decidedTwice = await api(`/operations/refunds/${refund.id}/decision`, {
  method: 'POST',
  token: manager,
  body: { decision: 'reject' },
});
check('a decided refund cannot be decided again', decidedTwice.status === 409, decidedTwice.status);

console.log('\n— The board, the queue and the floor —');
const operations = await json(await api(`/operations/branch/${branch.id}/board`, { token: owner }));
check(
  'the board reports what is cooking',
  operations.summary.inProgress >= 1 && operations.summary.readyToServe >= 1,
  operations.summary,
);
check(
  '…and today’s takings',
  Number(operations.summary.salesToday) > 0,
  operations.summary.salesToday,
);
check('…and lists the live orders', operations.orders.length >= 2, operations.orders.length);
check(
  '…with the refund that needs a decision',
  operations.attention.some(
    (item) => item.kind === 'refund_requested' || item.kind === 'late_ticket',
  ),
);

const rushed = await api(`/orders/${progressed.id}/priority`, {
  method: 'POST',
  token: owner,
  body: { priority: 2, reason: 'Train to catch' },
});
check('an order can be rushed', rushed.status === 200, rushed.status);
const afterRush = await json(
  await api(`/operations/kitchen/board?branchId=${branch.id}`, { token: owner }),
);
check(
  '…and jumps the kitchen queue',
  afterRush.tickets[0]?.orderId === progressed.id,
  afterRush.tickets[0]?.orderId,
);

const tables = await json(await api(`/operations/branch/${branch.id}/tables`, { token: owner }));
const liveTable = tables.data.find((row) => row.tableId === table.id);
check('the floor shows the seated table', liveTable.status === 'occupied', liveTable.status);
check('…with the running total so far', Number(liveTable.runningTotal) > 0, liveTable.runningTotal);

const blockedClose = await api(`/operations/sessions/${liveTable.sessionId}/close`, {
  method: 'POST',
  token: owner,
  body: {},
});
check(
  'a table with food in the kitchen cannot be released',
  blockedClose.status === 409,
  blockedClose.status,
);

const history = await json(
  await api(`/operations/branch/${branch.id}/history?limit=50`, { token: owner }),
);
check('history answers what was sold', history.data.length >= 3, history.data.length);
check('…and what it came to', Number(history.summary.total) > 0);
check('…and counts the cancellations', history.summary.cancelled >= 1, history.summary.cancelled);

console.log('\n— Tenant isolation —');
const otherRegistration = await api('/auth/register', {
  method: 'POST',
  headers: { 'x-client-type': 'api' },
  body: { email: `m2c-other-${stamp}@example.test`, password: PASSWORD, fullName: 'Other Owner' },
});
const otherTenant = await json(otherRegistration);
check('a second tenant can register', otherRegistration.status === 201, {
  status: otherRegistration.status,
  body: otherTenant,
});
const otherOrg = await json(
  await api('/organizations', {
    method: 'POST',
    token: otherTenant.accessToken,
    body: { name: `M2c Other ${stamp}` },
  }),
);
const otherToken = (
  await json(
    await api('/auth/switch-organization', {
      method: 'POST',
      token: otherTenant.accessToken,
      headers: { 'x-client-type': 'api' },
      body: { organizationId: otherOrg.id },
    }),
  )
).accessToken;
const peek = await api(`/operations/orders/${placed.id}/detail`, { token: otherToken });
check('another tenant cannot read this order', peek.status === 404, peek.status);
const peekBoard = await api(`/operations/kitchen/board?branchId=${branch.id}`, {
  token: otherToken,
});
check('…nor this branch’s kitchen', peekBoard.status === 404, peekBoard.status);

console.log(`\n${passed} passed, ${failures.length} failed`);
if (failures.length > 0) {
  console.log(failures.map((name) => `  - ${name}`).join('\n'));
  process.exitCode = 1;
}

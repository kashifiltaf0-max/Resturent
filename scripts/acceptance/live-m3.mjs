/**
 * M3 live acceptance run against a real API process and a real database.
 *
 * The scenario is the milestone's acceptance criterion, executed the way a guest and a manager would:
 * a manager sets a restaurant up, prints a table code, a guest scans it, orders, and watches the
 * status change while staff move the ticket. Every assertion is on the wire.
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
    console.log(`  ✗ ${name}${detail ? ` — ${detail}` : ''}`);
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
const email = `m3-live-${stamp}@example.test`;

console.log('\n— Manager sets the restaurant up —');
const registered = await api('/auth/register', {
  method: 'POST',
  headers: { 'x-client-type': 'api' },
  body: { email, password: PASSWORD, fullName: 'M3 Live Owner' },
});
const registration = await json(registered);
check('owner registers', registered.status === 201, registered.status);

const org = await json(
  await api('/organizations', {
    method: 'POST',
    token: registration.accessToken,
    body: { name: `M3 Live ${stamp}` },
  }),
);
let token = registration.accessToken;
const switched = await json(
  await api('/auth/switch-organization', {
    method: 'POST',
    token,
    headers: { 'x-client-type': 'api' },
    body: { organizationId: org.id },
  }),
);
token = switched.accessToken;
check('owner signs into the organization', Boolean(switched.accessToken));

const restaurant = await json(
  await api(`/organizations/${org.id}/restaurants`, {
    method: 'POST',
    token,
    body: { name: 'M3 Live Kitchen' },
  }),
);
const branch = await json(
  await api(`/restaurants/${restaurant.id}/branches`, {
    method: 'POST',
    token,
    body: { name: 'Gulberg', code: 'GLB' },
  }),
);
check('restaurant and branch exist', Boolean(restaurant.id && branch.id));

const category = await json(
  await api(`/restaurants/${restaurant.id}/categories`, {
    method: 'POST',
    token,
    body: { name: 'From the grill' },
  }),
);

const tax = await json(
  await api(`/restaurants/${restaurant.id}/tax-rates`, {
    method: 'POST',
    token,
    body: { name: 'VAT', rate: '0.160000', isDefault: true },
  }),
);
const group = await json(
  await api(`/restaurants/${restaurant.id}/modifier-groups`, {
    method: 'POST',
    token,
    body: { name: 'Choice of bread', minSelect: 1, maxSelect: 1, isRequired: true },
  }),
);
const naan = await json(
  await api(`/modifier-groups/${group.id}/modifiers`, {
    method: 'POST',
    token,
    body: { name: 'Garlic naan', priceDelta: '2.5000' },
  }),
);
const product = await json(
  await api(`/restaurants/${restaurant.id}/products`, {
    method: 'POST',
    token,
    body: {
      categoryId: category.id,
      name: 'Chicken karahi',
      description: 'Half kilo, cooked to order',
      basePrice: '10.5000',
      taxRateId: tax.id,
      variants: [
        { name: 'Half', price: '10.5000', isDefault: true },
        { name: 'Full', price: '18.0000' },
      ],
      modifierGroupIds: [group.id],
    },
  }),
);
const full = product.variants.find((variant) => variant.name === 'Full');
check('product with a variant and a required group is created', Boolean(product.id && full?.id));

const menu = await json(
  await api(`/restaurants/${restaurant.id}/menus`, {
    method: 'POST',
    token,
    body: { name: 'Dinner' },
  }),
);
await api(`/menus/${menu.id}/categories`, {
  method: 'PUT',
  token,
  body: { categoryIds: [category.id] },
});
await api(`/menus/${menu.id}/items`, {
  method: 'POST',
  token,
  body: { productIds: [product.id] },
});
await api(`/branches/${branch.id}/settings`, {
  method: 'PATCH',
  token,
  body: { serviceChargeRate: '0.100000', serviceChargeTaxable: true, menuId: menu.id },
});
await api(`/branches/${branch.id}/operating-hours`, {
  method: 'PUT',
  token,
  body: {
    days: Array.from({ length: 7 }, (_, day) => ({
      dayOfWeek: day,
      isClosed: false,
      opensAt: '00:00',
      closesAt: '23:59',
    })),
  },
});
const published = await api(`/menus/${menu.id}/publish`, { method: 'POST', token, body: {} });
check('menu publishes', published.ok, published.status);

const table = await json(
  await api(`/branches/${branch.id}/tables`, {
    method: 'POST',
    token,
    body: { name: 'Table 4', code: 'T4', seats: 4 },
  }),
);
const qr = await json(await api(`/tables/${table.id}/qr-code`, { method: 'POST', token }));
const tableToken = new URL(qr.url).pathname.split('/').pop();
check('table code is generated', typeof tableToken === 'string' && tableToken.length > 10);

console.log('\n— Guest scans the code —');
const sessionResponse = await api(`/public/tables/${tableToken}/session`, {
  method: 'POST',
  body: {},
});
const session = await json(sessionResponse);
check('the code resolves to the table', sessionResponse.status === 200, sessionResponse.status);
check('…and names the restaurant', session.restaurant.id === restaurant.id);
check('…and the branch', session.branch.id === branch.id);
check('…and the table', session.table.name === 'Table 4');
check('…and opens one dining session', typeof session.sessionId === 'string');
check('the branch reports itself open', session.branch.isOpenNow === true);

const again = await json(
  await api(`/public/tables/${tableToken}/session`, { method: 'POST', body: {} }),
);
check('scanning twice joins the same session', again.sessionId === session.sessionId);

const publicMenu = await json(await api(`/public/tables/${tableToken}/menu`));
check(
  'the guest menu is published and priced',
  publicMenu.categories[0]?.items[0]?.price === '10.5000',
);
check(
  'the guest menu shows the required group',
  publicMenu.categories[0].items[0].modifierGroups[0].isRequired === true,
);

console.log('\n— Guest prices and places the order —');
const basket = {
  lines: [{ productId: product.id, variantId: full.id, modifierIds: [naan.id], quantity: 2 }],
};
const quoteResponse = await api(`/public/tables/${tableToken}/quote`, {
  method: 'POST',
  body: basket,
});
const quote = await json(quoteResponse);
check('quote succeeds', quoteResponse.status === 200, quoteResponse.status);
check(
  'variant replaces the base price',
  quote.lines[0].unitPrice === '20.5000',
  quote.lines[0]?.unitPrice,
);
check('subtotal = 2 × 20.50', quote.subtotal === '41.0000', quote.subtotal);
check('service charge is 10%', quote.serviceCharge === '4.1000', quote.serviceCharge);
check('tax is 16% of 45.10', quote.tax === '7.2160', quote.tax);
check('total is 52.3160', quote.total === '52.3160', quote.total);

const missingChoices = await api(`/public/tables/${tableToken}/quote`, {
  method: 'POST',
  body: { lines: [{ productId: product.id, variantId: full.id, quantity: 1 }] },
});
check('a required group cannot be skipped', missingChoices.status === 422, missingChoices.status);

const idempotencyKey = crypto.randomUUID();
const orderResponse = await api(`/public/tables/${tableToken}/orders`, {
  method: 'POST',
  body: { idempotencyKey, orderType: 'dine_in', guestNotes: 'One extra napkin', ...basket },
});
const order = await json(orderResponse);
check('the order is created', orderResponse.status === 201, orderResponse.status);
check('the order total is the quoted total', order.total === '52.3160', order.total);
check('the guest is given a tracking token', typeof order.trackingToken === 'string');
check(
  'the guest payload has no tenant ids',
  !('organizationId' in order) && !('branchId' in order),
);

const replayResponse = await api(`/public/tables/${tableToken}/orders`, {
  method: 'POST',
  body: { idempotencyKey, orderType: 'dine_in', guestNotes: 'One extra napkin', ...basket },
});
const replay = await json(replayResponse);
check('a retried submit replays the same order', replay.id === order.id);
check('…and says so', replayResponse.headers.get('x-idempotent-replay') === 'true');
check('…without re-issuing the tracking token', replay.trackingToken === undefined);

const tableOrders = await json(await api(`/public/tables/${tableToken}/orders`));
check(
  'the order appears once in the table history',
  tableOrders.data.filter((entry) => entry.id === order.id).length === 1,
);

console.log('\n— The guest watches the order move —');
const controller = new AbortController();
const stream = await fetch(`${BASE}/api/v1/public/orders/${order.trackingToken}/stream`, {
  signal: controller.signal,
});
check(
  'the stream opens with event-stream',
  stream.headers.get('content-type')?.includes('text/event-stream'),
);
check('the stream disables proxy buffering', stream.headers.get('x-accel-buffering') === 'no');

const frames = [];
const reader = stream.body.getReader();
const decoder = new TextDecoder();
let buffer = '';
const deadline = Date.now() + 20_000;

async function pump() {
  while (Date.now() < deadline) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    let index;
    while ((index = buffer.indexOf('\n\n')) !== -1) {
      const chunk = buffer.slice(0, index);
      buffer = buffer.slice(index + 2);
      const event = /^event: (.+)$/m.exec(chunk)?.[1];
      const data = /^data: (.+)$/m.exec(chunk)?.[1];
      if (event && data) frames.push({ event, data: JSON.parse(data) });
      if (frames.some((frame) => frame.event === 'status') && frames.length >= 2) return;
    }
  }
}

const pumping = pump();
await new Promise((resolve) => setTimeout(resolve, 500));
check(
  'the snapshot arrives on connect',
  frames[0]?.event === 'snapshot' && frames[0].data.order.id === order.id,
);

const confirmed = await api(`/orders/${order.id}/status`, {
  method: 'POST',
  token,
  body: { status: 'confirmed' },
});
check('staff confirm the order', confirmed.status === 200, confirmed.status);
check('staff board carries the session', (await json(confirmed)).sessionId === session.sessionId);

await Promise.race([pumping, new Promise((resolve) => setTimeout(resolve, 12_000))]);
controller.abort();
const statusFrame = frames.find((frame) => frame.event === 'status');
check(
  'the status change is pushed to the guest',
  statusFrame?.data.order.status === 'confirmed',
  JSON.stringify(frames.map((frame) => frame.event)),
);

console.log('\n— Staff finish the order and the guest reviews it —');
for (const status of ['preparing', 'ready', 'served']) {
  const moved = await api(`/orders/${order.id}/status`, {
    method: 'POST',
    token,
    body: { status },
  });
  check(`staff move the order to ${status}`, moved.status === 200, moved.status);
}
const tracked = await json(await api(`/public/orders/${order.trackingToken}`));
check('the tracked order is served', tracked.status === 'served');
check('the guest is invited to review', tracked.canReview === true);

const review = await api(`/public/tables/${tableToken}/orders/${order.id}/review`, {
  method: 'POST',
  body: { rating: 5, foodRating: 5, serviceRating: 4, comment: 'Came out fast and hot.' },
});
check('the guest can review a served order', review.status === 201, review.status);

const secondReview = await api(`/public/orders/${order.trackingToken}/review`, {
  method: 'POST',
  body: { rating: 1 },
});
check(
  'a second review on the same order is refused',
  secondReview.status === 409,
  secondReview.status,
);

console.log('\n— Fail-closed behaviour —');
const cancelledOrder = await json(
  await api(`/public/tables/${tableToken}/orders`, {
    method: 'POST',
    body: { idempotencyKey: crypto.randomUUID(), ...basket },
  }),
);
const staffInvite = await api(`/organizations/${org.id}/roles`, { token });
const roles = await json(staffInvite);
const staffRole = roles.data.find((role) => role.code === 'staff');
const invitation = await json(
  await api(`/organizations/${org.id}/invitations`, {
    method: 'POST',
    token,
    body: { email: `m3-staff-${stamp}@example.test`, roleId: staffRole.id },
  }),
);
const acceptToken = new URL(invitation.data[0].acceptUrl).searchParams.get('token');
const staffSession = await json(
  await api('/auth/accept-invitation', {
    method: 'POST',
    headers: { 'x-client-type': 'api' },
    body: { token: acceptToken, password: PASSWORD, fullName: 'M3 Staff' },
  }),
);
const staffCancel = await api(`/orders/${cancelledOrder.id}/status`, {
  method: 'POST',
  token: staffSession.accessToken,
  body: { status: 'cancelled', reason: 'guest left' },
});
check('staff cannot cancel an order', staffCancel.status === 403, staffCancel.status);

const ownerCancelNoReason = await api(`/orders/${cancelledOrder.id}/status`, {
  method: 'POST',
  token,
  body: { status: 'cancelled' },
});
check(
  'a cancellation needs a reason',
  ownerCancelNoReason.status === 422,
  ownerCancelNoReason.status,
);

const rotated = await json(await api(`/tables/${table.id}/qr-code`, { method: 'POST', token }));
const freshToken = new URL(rotated.url).pathname.split('/').pop();
const stale = await api(`/public/tables/${tableToken}/session`, { method: 'POST', body: {} });
check('a retired table code stops working', stale.status === 404, stale.status);
const fresh = await api(`/public/tables/${freshToken}/session`, { method: 'POST', body: {} });
check('the new code works', fresh.status === 200, fresh.status);

const unknownTracking = await api(`/public/orders/${'z'.repeat(43)}`);
check('an unknown tracking token is a 404', unknownTracking.status === 404, unknownTracking.status);

console.log('\n— The restaurant sees the same orders —');
const board = await json(await api(`/orders?branchId=${branch.id}`, { token }));
check('the branch board lists the orders', board.data.length >= 2, board.data.length);
check('the board shows a readable table name', board.data[0].table.name === 'Table 4');
const summary = await json(await api(`/orders/${branch.id}/summary`, { token }));
check('the summary counts open orders', typeof summary.open === 'number');
const reviewsList = await json(await api(`/reviews?branchId=${branch.id}`, { token }));
check('the review reaches the restaurant', reviewsList.data.length === 1, reviewsList.summary);
check('…with the order it belongs to', reviewsList.data[0].orderNumber === order.orderNumber);

console.log(`\n${passed} checks passed, ${failures.length} failed`);
if (failures.length) {
  console.log('Failed:', failures.join(' | '));
  process.exit(1);
}

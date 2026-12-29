/**
 * Seeds one demo restaurant through the public API, so the guest app can be opened and clicked
 * through without setting anything up by hand.
 *
 * Run against a live API (`pnpm dev:api`):  node scripts/acceptance/seed-demo.mjs
 * It prints the guest URL for the table QR code and the management sign-in.
 */
const BASE = process.env.BASE ?? 'http://127.0.0.1:4000';
const GUEST = process.env.GUEST_URL ?? 'http://localhost:3000';
const ADMIN = process.env.ADMIN_URL ?? 'http://localhost:3001';
const PASSWORD = 'correct-horse-battery-staple';
const stamp = Date.now();

async function api(path, { method = 'GET', token, body, headers = {} } = {}) {
  const response = await fetch(`${BASE}/api/v1${path}`, {
    method,
    headers: {
      ...(body ? { 'content-type': 'application/json' } : {}),
      ...(token ? { authorization: `Bearer ${token}` } : {}),
      ...headers,
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  const text = await response.text();
  const payload = text ? JSON.parse(text) : null;
  if (!response.ok) throw new Error(`${method} ${path} → ${response.status} ${text}`);
  return payload;
}

const email = `demo-${stamp}@serve-mind.test`;
const registered = await api('/auth/register', {
  method: 'POST',
  headers: { 'x-client-type': 'api' },
  body: { email, password: PASSWORD, fullName: 'Demo Manager' },
});
const org = await api('/organizations', {
  method: 'POST',
  token: registered.accessToken,
  body: { name: `Ember Group ${stamp}` },
});
const session = await api('/auth/switch-organization', {
  method: 'POST',
  token: registered.accessToken,
  headers: { 'x-client-type': 'api' },
  body: { organizationId: org.id },
});
const token = session.accessToken;

const restaurant = await api(`/organizations/${org.id}/restaurants`, {
  method: 'POST',
  token,
  body: { name: 'Ember Kitchen', cuisine: 'Grill' },
});
const branch = await api(`/restaurants/${restaurant.id}/branches`, {
  method: 'POST',
  token,
  body: { name: 'Gulberg', code: 'GLB' },
});

const tax = await api(`/restaurants/${restaurant.id}/tax-rates`, {
  method: 'POST',
  token,
  body: { name: 'VAT', rate: '0.160000', isDefault: true },
});

const grill = await api(`/restaurants/${restaurant.id}/categories`, {
  method: 'POST',
  token,
  body: { name: 'From the grill' },
});
const sides = await api(`/restaurants/${restaurant.id}/categories`, {
  method: 'POST',
  token,
  body: { name: 'Sides & breads' },
});
const drinks = await api(`/restaurants/${restaurant.id}/categories`, {
  method: 'POST',
  token,
  body: { name: 'Drinks' },
});

const bread = await api(`/restaurants/${restaurant.id}/modifier-groups`, {
  method: 'POST',
  token,
  body: { name: 'Choice of bread', minSelect: 1, maxSelect: 1, isRequired: true },
});
const garlicNaan = await api(`/modifier-groups/${bread.id}/modifiers`, {
  method: 'POST',
  token,
  body: { name: 'Garlic naan', priceDelta: '2.5000' },
});
await api(`/modifier-groups/${bread.id}/modifiers`, {
  method: 'POST',
  token,
  body: { name: 'Tandoori roti', priceDelta: '0.0000' },
});

const spice = await api(`/restaurants/${restaurant.id}/modifier-groups`, {
  method: 'POST',
  token,
  body: { name: 'How spicy?', minSelect: 0, maxSelect: 1, isRequired: false },
});
await api(`/modifier-groups/${spice.id}/modifiers`, {
  method: 'POST',
  token,
  body: { name: 'Mild', priceDelta: '0.0000' },
});
await api(`/modifier-groups/${spice.id}/modifiers`, {
  method: 'POST',
  token,
  body: { name: 'Extra hot', priceDelta: '0.0000' },
});

const dish = (payload) =>
  api(`/restaurants/${restaurant.id}/products`, {
    method: 'POST',
    token,
    body: {
      taxRateId: tax.id,
      ...payload,
    },
  });

const karahi = await dish({
  categoryId: grill.id,
  stationKind: 'hot',
  name: 'Chicken karahi',
  description: 'Half kilo, cooked to order in a wok with tomatoes and green chilli.',
  basePrice: '10.5000',
  variants: [
    { name: 'Half', price: '10.5000', isDefault: true },
    { name: 'Full', price: '18.0000' },
  ],
  modifierGroupIds: [bread.id, spice.id],
});
const kebab = await dish({
  categoryId: grill.id,
  stationKind: 'hot',
  name: 'Seekh kebab',
  description: 'Six pieces, mint chutney.',
  basePrice: '8.0000',
  modifierGroupIds: [spice.id],
});
const biryani = await dish({
  categoryId: grill.id,
  stationKind: 'hot',
  name: 'Chicken biryani',
  description: 'Long grain rice, saffron, raita on the side.',
  basePrice: '9.5000',
});
const raita = await dish({
  categoryId: sides.id,
  name: 'Cucumber raita',
  description: 'Yoghurt, cucumber, roasted cumin.',
  basePrice: '2.0000',
});
const naanPlain = await dish({
  categoryId: sides.id,
  stationKind: 'hot',
  name: 'Naan',
  description: 'Straight from the tandoor.',
  basePrice: '1.5000',
});
const chai = await dish({
  categoryId: drinks.id,
  stationKind: 'bar',
  name: 'Karak chai',
  description: 'Cardamom, milk, strong.',
  basePrice: '1.8000',
});
const lassi = await dish({
  categoryId: drinks.id,
  stationKind: 'bar',
  name: 'Sweet lassi',
  description: 'Chilled, thick, sweet.',
  basePrice: '2.5000',
});

const menu = await api(`/restaurants/${restaurant.id}/menus`, {
  method: 'POST',
  token,
  body: { name: 'All day' },
});
await api(`/menus/${menu.id}/categories`, {
  method: 'PUT',
  token,
  body: { categoryIds: [grill.id, sides.id, drinks.id] },
});
await api(`/menus/${menu.id}/items`, {
  method: 'POST',
  token,
  body: {
    productIds: [karahi.id, kebab.id, biryani.id, raita.id, naanPlain.id, chai.id, lassi.id],
  },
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
await api(`/menus/${menu.id}/publish`, { method: 'POST', token, body: {} });

const area = await api(`/branches/${branch.id}/seating-areas`, {
  method: 'POST',
  token,
  body: { name: 'Main hall' },
});
const tables = [];
for (const [name, code] of [
  ['Table 1', 'T1'],
  ['Table 2', 'T2'],
]) {
  const table = await api(`/branches/${branch.id}/tables`, {
    method: 'POST',
    token,
    body: { name, code, seats: 4, seatingAreaId: area.id },
  });
  const qr = await api(`/tables/${table.id}/qr-code`, { method: 'POST', token });
  const tableToken = new URL(qr.url).pathname.split('/').pop();
  tables.push({ name, url: `${GUEST}/t/${tableToken}` });
}

/**
 * A shift already in progress, so the operations screens have something true to show.
 *
 * Three orders, deliberately in three states: one nobody has picked up (the incoming queue), one being
 * cooked (the kitchen board and the tables screen) and one waiting at the pass (the "ready to serve"
 * count and the table's food-ready flag). A refund request is left undecided so the exceptions screen
 * has a decision to make.
 */
const grillStation = await api(`/operations/stations?branchId=${branch.id}`, {
  method: 'POST',
  token,
  body: { name: 'Grill', kind: 'hot', defaultPrepMinutes: 12, sortOrder: 1 },
});
await api(`/operations/stations?branchId=${branch.id}`, {
  method: 'POST',
  token,
  body: { name: 'Bar', kind: 'bar', defaultPrepMinutes: 4, sortOrder: 2 },
});
void grillStation;

const order = async (tableToken, lines) =>
  api(`/public/tables/${tableToken}/orders`, {
    method: 'POST',
    body: {
      idempotencyKey: crypto.randomUUID(),
      orderType: 'dine_in',
      guestNotes: null,
      lines,
    },
  });

const tableToken = (name) =>
  new URL(tables.find((entry) => entry.name === name).url).pathname.split('/').pop();

const starter = await order(tableToken('Table 1'), [
  { productId: kebab.id, variantId: null, modifierIds: [], quantity: 1 },
  { productId: lassi.id, variantId: null, modifierIds: [], quantity: 2 },
]);

const cooking = await order(tableToken('Table 2'), [
  { productId: karahi.id, variantId: null, modifierIds: [garlicNaan.id], quantity: 1 },
  { productId: naanPlain.id, variantId: null, modifierIds: [], quantity: 2 },
]);
const accepted = await api(`/orders/${cooking.id}/accept`, {
  method: 'POST',
  token,
  body: { estimateMinutes: 14 },
});
for (const ticket of accepted.tickets) {
  await api(`/operations/tickets/${ticket.id}/start`, { method: 'POST', token, body: {} });
}

const atThePass = await order(tableToken('Table 1'), [
  { productId: biryani.id, variantId: null, modifierIds: [], quantity: 1 },
]);
const readyOrder = await api(`/orders/${atThePass.id}/accept`, {
  method: 'POST',
  token,
  body: { estimateMinutes: 10 },
});
for (const ticket of readyOrder.tickets) {
  await api(`/operations/tickets/${ticket.id}/ready`, { method: 'POST', token, body: {} });
}

await api(`/orders/${cooking.id}/refunds`, {
  method: 'POST',
  token,
  body: { amount: '4.0000', reason: 'Guest says the naan arrived cold' },
});
await api(`/orders/${atThePass.id}/priority`, {
  method: 'POST',
  token,
  body: { priority: 1, reason: 'Guest is in a hurry' },
});

/* -------------------------------------------------------------------------------------------------
 * The till. A demo that can only show food arriving misses half the product: the shift, the bill, the
 * cash payment with change, the card payment on the simulated adapter, the receipt and the ledger.
 * ----------------------------------------------------------------------------------------------- */
const shift = await api(`/pos/branch/${branch.id}/shifts`, {
  method: 'POST',
  token,
  body: { openingFloat: '150.0000', note: 'Dinner service' },
});
void shift;

// Table 1 has two orders (a starter already served, a biryani at the pass). Bill the table, take part
// of it in cash with change, and leave the rest outstanding so the till has something to collect.
const tableSession = await api(`/operations/branch/${branch.id}/tables`, { token });
const liveTable = tableSession.data.find((entry) => entry.name === 'Table 1');

if (starter?.id) {
  const billResponse = await api(`/bills?branchId=${branch.id}`, {
    method: 'POST',
    token,
    body: {
      diningSessionId: liveTable?.sessionId ?? null,
      orderIds: [starter.id, atThePass.id],
      notes: 'Demo bill for the till screens',
    },
  });
  let demoBill = billResponse;

  const half = (Number(demoBill.grandTotal) / 2).toFixed(4);
  const cash = await api(`/bills/${demoBill.id}/payments/cash`, {
    method: 'POST',
    token,
    body: { amount: half, tenderedAmount: (Number(half) + 10).toFixed(4), note: 'Part payment' },
  });
  demoBill = cash.bill;

  // A fully settled counter sale, so the ledger, the receipts and the closing report are not empty.
  const counterOrder = await order(tableToken('Table 2'), [
    { productId: kebab.id, variantId: null, modifierIds: [], quantity: 2 },
  ]);
  await api(`/orders/${counterOrder.id}/accept`, { method: 'POST', token, body: {} });
  const counterBill = await api(`/bills?branchId=${branch.id}`, {
    method: 'POST',
    token,
    body: { orderIds: [counterOrder.id] },
  });
  const started = await api(`/bills/${counterBill.id}/payments`, {
    method: 'POST',
    token,
    body: {
      amount: counterBill.grandTotal,
      methodCode: 'card_terminal',
      idempotencyKey: `demo-${Date.now()}`,
    },
  });
  const pending = started;
  await api(`/payments/${pending.payment.id}/confirm`, {
    method: 'POST',
    token,
    body: { outcome: 'succeeded' },
  });
}
console.log('\nDemo tenant ready.\n');
console.log(`Management:  ${ADMIN}/sign-in`);
console.log(`  email     ${email}`);
console.log(`  password  ${PASSWORD}`);
console.log(`  orders    ${ADMIN}/app/orders`);
console.log(`  operations ${ADMIN}/app/operations`);
console.log(`  kitchen   ${ADMIN}/app/kitchen`);
console.log(`  till      ${ADMIN}/app/pos`);
console.log(`  ledger    ${ADMIN}/app/pos/transactions`);
console.log(`  closing   ${ADMIN}/app/pos/closing`);
for (const table of tables) console.log(`Guest ${table.name}: ${table.url}`);
console.log('');

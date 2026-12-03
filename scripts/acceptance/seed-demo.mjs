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
await api(`/modifier-groups/${bread.id}/modifiers`, {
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
  name: 'Seekh kebab',
  description: 'Six pieces, mint chutney.',
  basePrice: '8.0000',
  modifierGroupIds: [spice.id],
});
const biryani = await dish({
  categoryId: grill.id,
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
  name: 'Naan',
  description: 'Straight from the tandoor.',
  basePrice: '1.5000',
});
const chai = await dish({
  categoryId: drinks.id,
  name: 'Karak chai',
  description: 'Cardamom, milk, strong.',
  basePrice: '1.8000',
});
const lassi = await dish({
  categoryId: drinks.id,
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

console.log('\nDemo tenant ready.\n');
console.log(`Management:  ${ADMIN}/sign-in`);
console.log(`  email     ${email}`);
console.log(`  password  ${PASSWORD}`);
console.log(`  orders    ${ADMIN}/app/orders`);
for (const table of tables) console.log(`Guest ${table.name}: ${table.url}`);
console.log('');

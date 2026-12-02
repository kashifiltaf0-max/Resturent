import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { buildTestApp } from './helpers';
import { createBranch, createRestaurant, inviteMember, registerUser, seedTenant } from './fixtures';

/**
 * M2 — menu publishing and pricing.
 *
 * The rules these tests protect, in order of consequence:
 *  - a menu cannot be published if a guest could not order from it;
 *  - the price a guest is charged is computed by the server, not by the client;
 *  - a published version does not change when someone edits the underlying product;
 *  - one tenant's menu, and one branch's overrides, are invisible to everyone else.
 */

interface Kitchen {
  app: FastifyInstance;
  owner: { accessToken: string };
  organizationId: string;
  restaurantId: string;
  branchId: string;
  categoryId: string;
  productId: string;
  menuId: string;
  taxRateId: string;
  close: () => Promise<void>;
}

async function buildKitchen(): Promise<Kitchen> {
  const { app, close } = await buildTestApp();
  const tenant = await seedTenant(app, 'Menu Kitchen');

  const owner = tenant.owner;
  const auth = { authorization: `Bearer ${owner.accessToken}` };

  const categoryResponse = await app.inject({
    method: 'POST',
    url: `/api/v1/restaurants/${tenant.restaurantId}/categories`,
    headers: auth,
    payload: { name: 'Starters' },
  });
  expect(categoryResponse.statusCode).toBe(201);
  const categoryId = categoryResponse.json().id;

  const taxResponse = await app.inject({
    method: 'POST',
    url: `/api/v1/restaurants/${tenant.restaurantId}/tax-rates`,
    headers: auth,
    payload: { name: 'VAT', rate: '0.160000', isDefault: true },
  });
  expect(taxResponse.statusCode).toBe(201);
  const taxRateId = taxResponse.json().id;

  // An 8.00 dish with a required choice of size, plus a paid extra.
  const groupResponse = await app.inject({
    method: 'POST',
    url: `/api/v1/restaurants/${tenant.restaurantId}/modifier-groups`,
    headers: auth,
    payload: { name: 'Extras', minSelect: 0, maxSelect: 2 },
  });
  expect(groupResponse.statusCode).toBe(201);
  const groupId = groupResponse.json().id;

  for (const [name, priceDelta] of [
    ['Extra halloumi', '2.5000'],
    ['No onions', '0.0000'],
  ] as const) {
    const option = await app.inject({
      method: 'POST',
      url: `/api/v1/modifier-groups/${groupId}/modifiers`,
      headers: auth,
      payload: { name, priceDelta },
    });
    expect(option.statusCode).toBe(201);
  }

  const productResponse = await app.inject({
    method: 'POST',
    url: `/api/v1/restaurants/${tenant.restaurantId}/products`,
    headers: auth,
    payload: {
      categoryId,
      name: 'Halloumi wrap',
      description: 'Grilled halloumi, flatbread, chilli honey',
      basePrice: '8.0000',
      taxRateId,
      variants: [
        { name: 'Regular', price: '8.0000', isDefault: true },
        { name: 'Large', price: '10.5000' },
      ],
      modifierGroupIds: [groupId],
    },
  });
  expect(productResponse.statusCode).toBe(201);
  const productId = productResponse.json().id;

  const menuResponse = await app.inject({
    method: 'POST',
    url: `/api/v1/restaurants/${tenant.restaurantId}/menus`,
    headers: auth,
    payload: { name: 'All day' },
  });
  expect(menuResponse.statusCode).toBe(201);
  const menuId = menuResponse.json().id;

  const sections = await app.inject({
    method: 'PUT',
    url: `/api/v1/menus/${menuId}/categories`,
    headers: auth,
    payload: { categoryIds: [categoryId] },
  });
  expect(sections.statusCode).toBe(200);

  const items = await app.inject({
    method: 'POST',
    url: `/api/v1/menus/${menuId}/items`,
    headers: auth,
    payload: { productIds: [productId] },
  });
  expect(items.statusCode).toBe(200);

  // 10% service charge so the pricing assertions exercise both components.
  const settings = await app.inject({
    method: 'PATCH',
    url: `/api/v1/branches/${tenant.branchA}/settings`,
    headers: auth,
    payload: { serviceChargeRate: '0.100000', serviceChargeTaxable: true, menuId },
  });
  expect(settings.statusCode).toBe(200);

  return {
    app,
    owner,
    organizationId: tenant.organizationId,
    restaurantId: tenant.restaurantId,
    branchId: tenant.branchA,
    categoryId,
    productId,
    menuId,
    taxRateId,
    close,
  };
}

describe('menu publishing and pricing', () => {
  let kitchen: Kitchen;

  beforeAll(async () => {
    kitchen = await buildKitchen();
  });

  afterAll(async () => {
    await kitchen.close();
  });

  const auth = () => ({ authorization: `Bearer ${kitchen.owner.accessToken}` });

  it('refuses to publish a menu with nothing on it', async () => {
    const response = await kitchen.app.inject({
      method: 'POST',
      url: `/api/v1/restaurants/${kitchen.restaurantId}/menus`,
      headers: auth(),
      payload: { name: 'Empty menu' },
    });
    const emptyMenuId = response.json().id;

    const publish = await kitchen.app.inject({
      method: 'POST',
      url: `/api/v1/menus/${emptyMenuId}/publish`,
      headers: auth(),
      payload: {},
    });

    expect(publish.statusCode).toBe(422);
    expect(publish.json().error.code).toBe('VALIDATION_FAILED');
    expect(publish.json().error.details[0].message).toContain('at least one category');
  });

  it('refuses to publish an item with no price', async () => {
    const product = await kitchen.app.inject({
      method: 'POST',
      url: `/api/v1/restaurants/${kitchen.restaurantId}/products`,
      headers: auth(),
      payload: { categoryId: kitchen.categoryId, name: 'Mystery soup', basePrice: '0' },
    });
    expect(product.statusCode).toBe(201);

    const menu = await kitchen.app.inject({
      method: 'POST',
      url: `/api/v1/restaurants/${kitchen.restaurantId}/menus`,
      headers: auth(),
      payload: { name: 'Unpriced' },
    });
    const menuId = menu.json().id;

    await kitchen.app.inject({
      method: 'PUT',
      url: `/api/v1/menus/${menuId}/categories`,
      headers: auth(),
      payload: { categoryIds: [kitchen.categoryId] },
    });
    await kitchen.app.inject({
      method: 'POST',
      url: `/api/v1/menus/${menuId}/items`,
      headers: auth(),
      payload: { productIds: [product.json().id] },
    });

    const publish = await kitchen.app.inject({
      method: 'POST',
      url: `/api/v1/menus/${menuId}/publish`,
      headers: auth(),
      payload: {},
    });
    expect(publish.statusCode).toBe(422);
    expect(JSON.stringify(publish.json().error.details)).toContain('has no price');
  });

  it('publishes a working menu and serves it to a guest scanning the table', async () => {
    const publish = await kitchen.app.inject({
      method: 'POST',
      url: `/api/v1/menus/${kitchen.menuId}/publish`,
      headers: auth(),
      payload: { note: 'Lunch launch' },
    });

    expect(publish.statusCode).toBe(201);
    const body = publish.json();
    expect(body.version).toBe(1);
    expect(body.itemCount).toBe(1);
    expect(body.categoryCount).toBe(1);

    const floor = await kitchen.app.inject({
      method: 'GET',
      url: `/api/v1/branches/${kitchen.branchId}/floor`,
      headers: auth(),
    });
    expect(floor.statusCode).toBe(200);

    const table = await kitchen.app.inject({
      method: 'POST',
      url: `/api/v1/branches/${kitchen.branchId}/tables`,
      headers: auth(),
      payload: { name: 'Table 1', code: 'T1', seats: 4 },
    });
    expect(table.statusCode).toBe(201);

    const qr = await kitchen.app.inject({
      method: 'POST',
      url: `/api/v1/tables/${table.json().id}/qr-code`,
      headers: auth(),
    });
    expect(qr.statusCode).toBe(201);
    expect(qr.json().svg).toContain('<svg');
    const token = new URL(qr.json().url).pathname.split('/').pop()!;

    // No session: this is exactly what a diner's phone does.
    const scan = await kitchen.app.inject({
      method: 'GET',
      url: `/api/v1/public/tables/${token}`,
    });
    expect(scan.statusCode).toBe(200);
    expect(scan.json().table.code).toBe('T1');

    const menu = await kitchen.app.inject({
      method: 'GET',
      url: `/api/v1/public/tables/${token}/menu`,
    });
    expect(menu.statusCode).toBe(200);

    const served = menu.json();
    expect(served.menu.version).toBe(1);
    expect(served.table.code).toBe('T1');
    expect(served.categories).toHaveLength(1);
    expect(served.categories[0].items[0].name).toBe('Halloumi wrap');
    expect(served.categories[0].items[0].price).toBe('8.0000');
    expect(served.categories[0].items[0].variants).toHaveLength(2);
    expect(served.categories[0].items[0].modifierGroups[0].modifiers).toHaveLength(2);
  });

  it('prices a basket on the server: subtotal, service charge, tax and total', async () => {
    const productDetail = await kitchen.app.inject({
      method: 'GET',
      url: `/api/v1/products/${kitchen.productId}`,
      headers: auth(),
    });
    const large = productDetail
      .json()
      .variants.find((variant: { name: string }) => variant.name === 'Large');
    const extra = productDetail
      .json()
      .modifierGroups[0].modifiers.find(
        (modifier: { name: string }) => modifier.name === 'Extra halloumi',
      );

    const preview = await kitchen.app.inject({
      method: 'POST',
      url: `/api/v1/menus/${kitchen.menuId}/price-preview`,
      headers: auth(),
      payload: {
        branchId: kitchen.branchId,
        lines: [
          {
            productId: kitchen.productId,
            variantId: large.id,
            modifierIds: [extra.id],
            quantity: 2,
          },
        ],
      },
    });

    expect(preview.statusCode).toBe(200);
    const totals = preview.json();

    // 10.50 + 2.50 = 13.00 per unit, two units = 26.00.
    expect(totals.lines[0].unitPrice).toBe('13.0000');
    expect(totals.subtotal).toBe('26.0000');
    // 10% service charge on 26.00.
    expect(totals.serviceCharge).toBe('2.6000');
    // 16% VAT on 28.60.
    expect(totals.tax).toBe('4.5760');
    expect(totals.total).toBe('33.1760');
    expect(totals.taxRateName).toBe('VAT');
  });

  it('rejects a basket containing a product that is not on the menu', async () => {
    const other = await kitchen.app.inject({
      method: 'POST',
      url: `/api/v1/restaurants/${kitchen.restaurantId}/products`,
      headers: auth(),
      payload: { categoryId: kitchen.categoryId, name: 'Off-menu special', basePrice: '5.0000' },
    });

    const preview = await kitchen.app.inject({
      method: 'POST',
      url: `/api/v1/menus/${kitchen.menuId}/price-preview`,
      headers: auth(),
      payload: { lines: [{ productId: other.json().id, quantity: 1 }] },
    });

    expect(preview.statusCode).toBe(422);
    expect(preview.json().error.details[0].message).toContain('not on this menu');
  });

  it('honours a branch that marks an item as sold out', async () => {
    const sale = await kitchen.app.inject({
      method: 'PUT',
      url: `/api/v1/branches/${kitchen.branchId}/product-overrides/${kitchen.productId}`,
      headers: auth(),
      payload: { isAvailable: false },
    });
    expect(sale.statusCode).toBe(200);

    const preview = await kitchen.app.inject({
      method: 'POST',
      url: `/api/v1/menus/${kitchen.menuId}/price-preview`,
      headers: auth(),
      payload: {
        branchId: kitchen.branchId,
        lines: [{ productId: kitchen.productId, quantity: 1 }],
      },
    });
    expect(preview.statusCode).toBe(409);

    const qr = await kitchen.app.inject({
      method: 'POST',
      url: `/api/v1/tables/${
        (
          await kitchen.app.inject({
            method: 'GET',
            url: `/api/v1/branches/${kitchen.branchId}/floor`,
            headers: auth(),
          })
        ).json().tables[0].id
      }/qr-code`,
      headers: auth(),
    });
    const token = new URL(qr.json().url).pathname.split('/').pop()!;
    const menu = await kitchen.app.inject({
      method: 'GET',
      url: `/api/v1/public/tables/${token}/menu`,
    });
    expect(menu.statusCode).toBe(200);
    expect(menu.json().categories[0].items[0].isAvailable).toBe(false);

    // Put it back on sale for the remaining tests.
    await kitchen.app.inject({
      method: 'DELETE',
      url: `/api/v1/branches/${kitchen.branchId}/product-overrides/${kitchen.productId}`,
      headers: auth(),
    });
  });

  it('applies a branch price override to the guest menu', async () => {
    await kitchen.app.inject({
      method: 'PUT',
      url: `/api/v1/branches/${kitchen.branchId}/product-overrides/${kitchen.productId}`,
      headers: auth(),
      payload: { price: '9.5000' },
    });

    const publish = await kitchen.app.inject({
      method: 'POST',
      url: `/api/v1/menus/${kitchen.menuId}/publish`,
      headers: auth(),
      payload: {},
    });
    expect(publish.statusCode).toBe(201);
    expect(publish.json().version).toBe(2);

    const floor = await kitchen.app.inject({
      method: 'GET',
      url: `/api/v1/branches/${kitchen.branchId}/floor`,
      headers: auth(),
    });
    const qr = await kitchen.app.inject({
      method: 'POST',
      url: `/api/v1/tables/${floor.json().tables[0].id}/qr-code`,
      headers: auth(),
    });
    const token = new URL(qr.json().url).pathname.split('/').pop()!;

    const menu = await kitchen.app.inject({
      method: 'GET',
      url: `/api/v1/public/tables/${token}/menu`,
    });
    expect(menu.json().categories[0].items[0].price).toBe('9.5000');
  });

  it('keeps the published version frozen when the product price changes', async () => {
    const versions = await kitchen.app.inject({
      method: 'GET',
      url: `/api/v1/menus/${kitchen.menuId}/versions`,
      headers: auth(),
    });
    expect(versions.statusCode).toBe(200);
    const versionOne = versions.json().data.find((row: { version: number }) => row.version === 1);

    const detail = await kitchen.app.inject({
      method: 'GET',
      url: `/api/v1/menus/${kitchen.menuId}/versions/${versionOne.id}`,
      headers: auth(),
    });
    expect(detail.statusCode).toBe(200);

    const change = await kitchen.app.inject({
      method: 'PATCH',
      url: `/api/v1/products/${kitchen.productId}`,
      headers: auth(),
      payload: { basePrice: '11.0000' },
    });
    expect(change.statusCode).toBe(200);

    const after = await kitchen.app.inject({
      method: 'GET',
      url: `/api/v1/menus/${kitchen.menuId}/versions/${versionOne.id}`,
      headers: auth(),
    });
    // 8.00 at publish time; the edit must not rewrite history.
    expect(after.json().snapshot.categories[0].items[0].price).toBe('8.0000');

    const stamp = after.json();
    expect(stamp.version).toBe(1);
  });

  it('keeps the branch timezone with its settings, and refuses an unknown zone', async () => {
    const settings = await kitchen.app.inject({
      method: 'GET',
      url: `/api/v1/branches/${kitchen.branchId}/settings`,
      headers: auth(),
    });
    expect(settings.statusCode).toBe(200);
    const inherited = settings.json().timezone as string;
    expect(typeof inherited).toBe('string');

    const moved = await kitchen.app.inject({
      method: 'PATCH',
      url: `/api/v1/branches/${kitchen.branchId}/settings`,
      headers: auth(),
      payload: { timezone: 'Asia/Karachi' },
    });
    expect(moved.statusCode).toBe(200);
    expect(moved.json().timezone).toBe('Asia/Karachi');

    // The hours endpoint is the one that evaluates the zone, so it must agree.
    const hours = await kitchen.app.inject({
      method: 'GET',
      url: `/api/v1/branches/${kitchen.branchId}/operating-hours`,
      headers: auth(),
    });
    expect(hours.json().timezone).toBe('Asia/Karachi');

    const bogus = await kitchen.app.inject({
      method: 'PATCH',
      url: `/api/v1/branches/${kitchen.branchId}/settings`,
      headers: auth(),
      payload: { timezone: 'Mars/Olympus_Mons' },
    });
    expect(bogus.statusCode).toBe(422);
  });

  it('reports the price history of a product, newest first', async () => {
    const history = await kitchen.app.inject({
      method: 'GET',
      url: `/api/v1/products/${kitchen.productId}/price-history`,
      headers: auth(),
    });
    expect(history.statusCode).toBe(200);

    const rows = history.json().data as { oldPrice: string | null; newPrice: string }[];
    // Creation (8.0000) plus the change made by the immutability test above (11.0000).
    expect(rows.length).toBeGreaterThanOrEqual(2);
    expect(rows[0]?.newPrice).toBe('11.0000');
    expect(rows[0]?.oldPrice).toBe('8.0000');
    expect(rows.at(-1)?.oldPrice).toBeNull();
  });

  it('refuses to publish for a member whose role cannot publish', async () => {
    const staff = await inviteMember(kitchen.app, kitchen.owner as never, kitchen.organizationId, {
      email: 'menu-staff@example.test',
      roleCode: 'staff',
    });

    const response = await kitchen.app.inject({
      method: 'POST',
      url: `/api/v1/menus/${kitchen.menuId}/publish`,
      headers: { authorization: `Bearer ${staff.accessToken}` },
      payload: {},
    });
    expect(response.statusCode).toBe(403);
  });

  it('keeps another tenant out of the menu entirely', async () => {
    const { app } = kitchen;
    const outsiderEmail = `outsider-${Date.now()}@example.test`;
    const outsider = await registerUser(app, outsiderEmail, 'Outsider');
    const org = await app.inject({
      method: 'POST',
      url: '/api/v1/organizations',
      headers: { authorization: `Bearer ${outsider.accessToken}` },
      payload: { name: 'Intruder Group' },
    });
    const outsiderOrgId = org.json().id;
    const switchResponse = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/switch-organization',
      headers: { authorization: `Bearer ${outsider.accessToken}`, 'x-client-type': 'api' },
      payload: { organizationId: outsiderOrgId },
    });
    const outsiderAuth = {
      authorization: `Bearer ${switchResponse.json().accessToken as string}`,
    };

    const menu = await app.inject({
      method: 'GET',
      url: `/api/v1/menus/${kitchen.menuId}`,
      headers: outsiderAuth,
    });
    expect(menu.statusCode).toBe(404);

    const categories = await app.inject({
      method: 'GET',
      url: `/api/v1/restaurants/${kitchen.restaurantId}/categories`,
      headers: outsiderAuth,
    });
    expect(categories.statusCode).toBe(404);

    const publish = await app.inject({
      method: 'POST',
      url: `/api/v1/menus/${kitchen.menuId}/publish`,
      headers: outsiderAuth,
      payload: {},
    });
    expect(publish.statusCode).toBe(404);
  });

  it('replaces a QR code and invalidates the previous token', async () => {
    const floor = await kitchen.app.inject({
      method: 'GET',
      url: `/api/v1/branches/${kitchen.branchId}/floor`,
      headers: auth(),
    });
    const tableId = floor.json().tables[0].id;

    const first = await kitchen.app.inject({
      method: 'POST',
      url: `/api/v1/tables/${tableId}/qr-code`,
      headers: auth(),
    });
    const firstToken = new URL(first.json().url).pathname.split('/').pop()!;

    const second = await kitchen.app.inject({
      method: 'POST',
      url: `/api/v1/tables/${tableId}/qr-code`,
      headers: auth(),
    });
    expect(second.statusCode).toBe(201);

    const old = await kitchen.app.inject({
      method: 'GET',
      url: `/api/v1/public/tables/${firstToken}`,
    });
    expect(old.statusCode).toBe(404);

    const active = await kitchen.app.inject({
      method: 'GET',
      url: `/api/v1/branches/${kitchen.branchId}/qr-codes`,
      headers: auth(),
    });
    expect(active.json().data).toHaveLength(1);
  });

  it('stores a week of opening hours and refuses a closing time before the opening one', async () => {
    const days = Array.from({ length: 7 }, (_, dayOfWeek) => ({
      dayOfWeek,
      isClosed: dayOfWeek === 0,
      opensAt: dayOfWeek === 0 ? null : '09:00',
      closesAt: dayOfWeek === 0 ? null : '22:00',
    }));

    const saved = await kitchen.app.inject({
      method: 'PUT',
      url: `/api/v1/branches/${kitchen.branchId}/operating-hours`,
      headers: auth(),
      payload: { days },
    });
    expect(saved.statusCode).toBe(200);
    expect(saved.json().days).toHaveLength(7);
    expect(saved.json().days[0].isClosed).toBe(true);

    const invalid = await kitchen.app.inject({
      method: 'PUT',
      url: `/api/v1/branches/${kitchen.branchId}/operating-hours`,
      headers: auth(),
      payload: {
        days: days.map((day, index) =>
          index === 1 ? { ...day, opensAt: '22:00', closesAt: '09:00' } : day,
        ),
      },
    });
    expect(invalid.statusCode).toBe(422);
  });

  it('creates a second branch with its own prices and leaves the first alone', async () => {
    const second = await createBranch(
      kitchen.app,
      kitchen.owner as never,
      kitchen.restaurantId,
      'ANNEX',
      'Annex',
    );

    const override = await kitchen.app.inject({
      method: 'PUT',
      url: `/api/v1/branches/${second.branchId}/product-overrides/${kitchen.productId}`,
      headers: auth(),
      payload: { price: '12.0000' },
    });
    expect(override.statusCode).toBe(200);

    const annex = await kitchen.app.inject({
      method: 'GET',
      url: `/api/v1/branches/${second.branchId}/product-overrides`,
      headers: auth(),
    });
    const row = annex
      .json()
      .data.find((entry: { productId: string }) => entry.productId === kitchen.productId);
    expect(row.price).toBe('12.0000');

    const main = await kitchen.app.inject({
      method: 'GET',
      url: `/api/v1/branches/${kitchen.branchId}/product-overrides`,
      headers: auth(),
    });
    const mainRow = main
      .json()
      .data.find((entry: { productId: string }) => entry.productId === kitchen.productId);
    expect(mainRow.price).toBe('9.5000');
  });

  it('rejects an unauthenticated write', async () => {
    const response = await kitchen.app.inject({
      method: 'POST',
      url: `/api/v1/restaurants/${kitchen.restaurantId}/categories`,
      payload: { name: 'Sneaky' },
    });
    expect(response.statusCode).toBe(401);
  });

  it('creates a restaurant profile that the public menu can render', async () => {
    const created = await createRestaurant(
      kitchen.app,
      kitchen.owner as never,
      kitchen.organizationId,
      'Ember Bakery',
    );

    const profile = await kitchen.app.inject({
      method: 'PATCH',
      url: `/api/v1/restaurants/${created.restaurantId}/profile`,
      headers: auth(),
      payload: {
        cuisine: 'Bakery',
        description: 'Sourdough and pastries',
        phone: '+92 51 000 0000',
        email: 'hello@example.test',
      },
    });
    expect(profile.statusCode).toBe(200);
    expect(profile.json().cuisine).toBe('Bakery');
    expect(profile.json().branchCount).toBe(0);
  });
});

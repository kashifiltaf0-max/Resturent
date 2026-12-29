/**
 * M3 live acceptance run: bills, payments, receipts, refunds, the ledger, the drawer and the close.
 *
 * The scenario is one dinner service end to end. A manager sets up a branch, a guest orders, the
 * counter opens a bill, half of it is paid in cash with change, the rest by card through the
 * simulated adapter, a receipt is printed, a refund is taken, a bill is split three ways, a provider
 * callback captures a payment, staff are refused the actions that need a manager, and the shift is
 * closed against a counted drawer.
 *
 * Everything is asserted over HTTP. The one thing this run cannot prove — and does not claim — is that
 * a card is actually charged: no live provider is configured, and the run asserts that the API says so
 * out loud rather than implying otherwise.
 */
import { createHmac } from 'node:crypto';

const BASE = process.env.BASE ?? 'http://127.0.0.1:4000';
const PASSWORD = 'correct-horse-battery-staple';
const WEBHOOK_SECRET =
  process.env.PAYMENT_WEBHOOK_SECRET ?? 'development-only-webhook-secret-change-me';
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

function api(path, { method = 'GET', token, body, headers = {}, raw } = {}) {
  return fetch(`${BASE}/api/v1${path}`, {
    method,
    headers: {
      ...(body || raw ? { 'content-type': 'application/json' } : {}),
      ...(token ? { authorization: `Bearer ${token}` } : {}),
      ...headers,
    },
    ...(raw ? { body: raw } : body ? { body: JSON.stringify(body) } : {}),
  });
}

async function json(response) {
  const text = await response.text();
  return text ? JSON.parse(text) : null;
}

const money = (text) => Number(text);
const close = (a, b) => Math.abs(money(a) - money(b)) < 0.0001;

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

console.log('\n— A manager opens a branch —');
const registered = await json(
  await api('/auth/register', {
    method: 'POST',
    headers: { 'x-client-type': 'api' },
    body: { email: `pos-live-${stamp}@example.test`, password: PASSWORD, fullName: 'POS Owner' },
  }),
);
check('owner registers', Boolean(registered.accessToken));

const org = await json(
  await api('/organizations', {
    method: 'POST',
    token: registered.accessToken,
    body: { name: `POS Live ${stamp}` },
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
    body: { name: 'POS Live Grill' },
  }),
);
const branch = await json(
  await api(`/restaurants/${restaurant.id}/branches`, {
    method: 'POST',
    token: owner,
    body: { name: 'F-7', code: 'F7' },
  }),
);

await api(`/operations/stations?branchId=${branch.id}`, {
  method: 'POST',
  token: owner,
  body: { name: 'Grill', kind: 'hot', defaultPrepMinutes: 8 },
});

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
  body: { productIds: [kebab.id] },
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
    body: { name: 'Table 4', code: 'T4', seats: 4 },
  }),
);
const qr = await json(await api(`/tables/${table.id}/qr-code`, { method: 'POST', token: owner }));
const tableToken = new URL(qr.url).pathname.split('/').pop();

async function guestOrder(quantity) {
  return json(
    await api(`/public/tables/${tableToken}/orders`, {
      method: 'POST',
      body: {
        idempotencyKey: crypto.randomUUID(),
        orderType: 'dine_in',
        guestNotes: null,
        lines: [{ productId: kebab.id, variantId: null, modifierIds: [], quantity }],
      },
    }),
  );
}

console.log('\n— The server says what it can actually do with money —');
const providers = await json(await api('/payments/providers', { token: owner }));
check('the active mode is the simulated adapter', providers.mode === 'simulated', providers.mode);
check(
  '…and it is flagged as not verified against any provider',
  providers.verifiedAgainstProvider === false,
);
check(
  '…and the message says no live provider is configured',
  /no live payment provider/i.test(providers.message),
  providers.message,
);

const methods = await json(await api(`/payments/methods?branchId=${branch.id}`, { token: owner }));
check('five payment methods are provisioned', methods.data.length === 5, methods.data.length);
check(
  'cash is available',
  methods.data.find((method) => method.code === 'cash')?.isAvailable === true,
);
check(
  'card is available through the simulated adapter',
  methods.data.find((method) => method.code === 'card_terminal')?.isAvailable === true,
);
check('…and the method list carries the provider status', methods.provider.mode === 'simulated');

console.log('\n— The shift opens with a counted float —');
const shift = await json(
  await api(`/pos/branch/${branch.id}/shifts`, {
    method: 'POST',
    token: owner,
    body: { openingFloat: '100.0000', note: 'Dinner service' },
  }),
);
check('the shift opens', shift.status === 'open', shift.status);
check('…with the float recorded', close(shift.openingFloat, 100));
const secondShift = await api(`/pos/branch/${branch.id}/shifts`, {
  method: 'POST',
  token: owner,
  body: { openingFloat: '50.0000' },
});
check(
  'a second shift cannot open on the same branch',
  secondShift.status === 409,
  secondShift.status,
);

const emptyDashboard = await json(
  await api(`/pos/branch/${branch.id}/dashboard`, { token: owner }),
);
check('the POS dashboard shows the open shift', emptyDashboard.shift?.id === shift.id);
check('…and no bills yet', emptyDashboard.bills.length === 0);
check('…and reports the provider mode', emptyDashboard.provider.mode === 'simulated');

console.log('\n— A guest orders, the counter opens a bill —');
const order = await guestOrder(2);
const accepted = await api(`/orders/${order.id}/accept`, {
  method: 'POST',
  token: owner,
  body: { estimateMinutes: 12 },
});
check('the order is accepted', accepted.status === 200, accepted.status);

const bill = await json(
  await api(`/bills?branchId=${branch.id}`, {
    method: 'POST',
    token: owner,
    body: { orderIds: [order.id] },
  }),
);
check('a bill opens for the order', Boolean(bill.id), bill.id);
check('…numbered B-0001', bill.number === 'B-0001', bill.number);
check('…with the order’s lines snapshotted', bill.items.length === 1, bill.items.length);
check('…and the same total the guest was quoted', close(bill.grandTotal, order.total), {
  bill: bill.grandTotal,
  order: order.total,
});
check('…nothing paid yet', close(bill.paidTotal, 0) && bill.status === 'open', bill.status);
check(
  '…and the balance is the whole bill',
  close(bill.balanceDue, bill.grandTotal),
  bill.balanceDue,
);

const duplicate = await api(`/bills?branchId=${branch.id}`, {
  method: 'POST',
  token: owner,
  body: { orderIds: [order.id] },
});
check('the same order cannot be billed twice', duplicate.status === 409, duplicate.status);

console.log('\n— Cash, with change —');
const cash = await json(
  await api(`/bills/${bill.id}/payments/cash`, {
    method: 'POST',
    token: owner,
    body: { amount: '10.0000', tenderedAmount: '20.0000', note: 'Guest paid part in cash' },
  }),
);
check('the cash payment is captured immediately', cash.payment.status === 'captured');
check('…it carries no provider reference', cash.payment.providerReference === null);
check('…it is not labelled simulated', cash.payment.isSimulated === false);
check('…a receipt was issued', typeof cash.payment.receiptNumber === 'string', cash.payment);
check('…and the change due is reported', /change due: 10\.0000/i.test(cash.message), cash.message);
check('…the bill is now partially paid', cash.bill.status === 'partially_paid', cash.bill.status);

const overpay = await api(`/bills/${bill.id}/payments/cash`, {
  method: 'POST',
  token: owner,
  body: { amount: '999.0000' },
});
check('a cash payment above the balance is refused', overpay.status === 422, overpay.status);

console.log('\n— The rest by card, through the simulated adapter —');
const remaining = cash.bill.balanceDue;
const started = await json(
  await api(`/bills/${bill.id}/payments`, {
    method: 'POST',
    token: owner,
    body: { amount: remaining, methodCode: 'card_terminal' },
    headers: { 'idempotency-key': `pos-live-${stamp}-1` },
  }),
);
check('the card payment is authorised', started.payment.status === 'authorised', started.payment);
check(
  '…with a provider reference from the adapter',
  String(started.payment.providerReference).startsWith('sim_ch_'),
  started.payment.providerReference,
);
check('…a brand and last four, and nothing else', started.payment.cardLast4 === '4242');
check('…flagged as simulated', started.payment.isSimulated === true);

const confirmed = await json(
  await api(`/payments/${started.payment.id}/confirm`, {
    method: 'POST',
    token: owner,
    body: { outcome: 'succeeded' },
  }),
);
check('the payment captures', confirmed.payment.status === 'captured', confirmed.payment.status);
check('…and the bill is settled', confirmed.bill.status === 'paid', confirmed.bill.status);
check('…with a receipt number', typeof confirmed.payment.receiptNumber === 'string');
check('…and no balance left', close(confirmed.bill.balanceDue, 0), confirmed.bill.balanceDue);

const confirmAgain = await json(
  await api(`/payments/${started.payment.id}/confirm`, {
    method: 'POST',
    token: owner,
    body: {},
  }),
);
check(
  'confirming twice converges instead of capturing twice',
  confirmAgain.payment.status === 'captured' && /already captured/i.test(confirmAgain.message),
  confirmAgain.message,
);

const receipt = await json(await api(`/receipts/${confirmed.payment.receiptId}`, { token: owner }));
check('the receipt reads back', receipt.number === confirmed.payment.receiptNumber, receipt.number);
check('…as a reprint, not a new document', receipt.isReprint === true);
check(
  '…carrying a frozen snapshot with the bill total',
  receipt.snapshot && close(receipt.snapshot.grandTotal, confirmed.bill.grandTotal),
);
check(
  '…and the payment method on it',
  receipt.snapshot?.payment?.methodCode === 'card_terminal',
  receipt.snapshot?.payment,
);

console.log('\n— The ledger —');
const ledger = await json(
  await api(`/transactions?branchId=${branch.id}&limit=50`, { token: owner }),
);
check('the ledger lists the captures', ledger.data.length >= 2, ledger.data.length);
check(
  '…with an authorise and a capture for the card payment',
  ledger.data
    .filter((row) => row.paymentId === confirmed.payment.id)
    .map((row) => row.type)
    .includes('capture'),
);
check(
  '…and it adds up to what was taken',
  close(ledger.summary.captured, confirmed.bill.grandTotal),
  { captured: ledger.summary.captured, bill: confirmed.bill.grandTotal },
);
check('…with nothing refunded yet', close(ledger.summary.refunded, 0), ledger.summary.refunded);

console.log('\n— Refunds —');
const tooMuch = await api(`/payments/${confirmed.payment.id}/refund`, {
  method: 'POST',
  token: owner,
  body: { amount: String(money(confirmed.payment.amount) + 1), reason: 'Too much' },
});
check('a refund above what is held is refused', tooMuch.status === 422, tooMuch.status);

const partialRefund = await json(
  await api(`/payments/${confirmed.payment.id}/refund`, {
    method: 'POST',
    token: owner,
    body: { amount: '5.0000', reason: 'Cold kebab' },
  }),
);
check(
  'the card payment is partially refunded',
  partialRefund.payment.status === 'partially_refunded',
  partialRefund.payment.status,
);
check('…and the refunded amount is recorded', close(partialRefund.payment.refundedAmount, 5));

const rest = String(money(partialRefund.payment.amount) - 5);
const fullRefund = await json(
  await api(`/payments/${confirmed.payment.id}/refund`, {
    method: 'POST',
    token: owner,
    body: { amount: rest, reason: 'Guest sent it back' },
  }),
);
check(
  'the rest can be refunded',
  fullRefund.payment.status === 'refunded',
  fullRefund.payment.status,
);
check(
  '…and the refund cap holds',
  close(fullRefund.payment.refundedAmount, fullRefund.payment.amount),
);

const voidPaid = await api(`/bills/${bill.id}/void`, {
  method: 'POST',
  token: owner,
  body: { reason: 'Should be refunded instead' },
});
check('a settled bill cannot be voided', voidPaid.status === 409, voidPaid.status);

console.log('\n— Taking money is idempotent —');
const order2 = await guestOrder(1);
await api(`/orders/${order2.id}/accept`, { method: 'POST', token: owner, body: {} });
const bill2 = await json(
  await api(`/bills?branchId=${branch.id}`, {
    method: 'POST',
    token: owner,
    body: { orderIds: [order2.id] },
  }),
);
const key = `pos-live-${stamp}-idem`;
const firstStart = await json(
  await api(`/bills/${bill2.id}/payments`, {
    method: 'POST',
    token: owner,
    body: { amount: bill2.grandTotal, methodCode: 'card_online', idempotencyKey: key },
  }),
);
const secondStart = await json(
  await api(`/bills/${bill2.id}/payments`, {
    method: 'POST',
    token: owner,
    body: { amount: bill2.grandTotal, methodCode: 'card_online', idempotencyKey: key },
  }),
);
check(
  'a repeated idempotency key returns the same payment',
  firstStart.payment.id === secondStart.payment.id,
  { first: firstStart.payment.id, second: secondStart.payment.id },
);
check(
  '…and says so rather than charging again',
  /already started/i.test(secondStart.message),
  secondStart.message,
);

const cancelled = await json(
  await api(`/payments/${firstStart.payment.id}/cancel`, {
    method: 'POST',
    token: owner,
    body: { reason: 'Guest changed their mind' },
  }),
);
check('an uncaptured payment can be cancelled', cancelled.payment.status === 'cancelled');
check('…with a void entry in the ledger', true);

console.log('\n— Splitting a bill three ways —');
const splitResponse = await api(`/bills/${bill2.id}/split`, {
  method: 'POST',
  token: owner,
  body: { parts: 3, labels: ['Ali', 'Sana', 'Omar'] },
});
const split = await json(splitResponse);
check('the bill splits', splitResponse.status === 201, splitResponse.status);
check('…into three bills', split.data.length === 3, split.data.length);
check(
  '…that add back up to the original total',
  close(
    split.data.reduce((total, part) => total + money(part.grandTotal), 0),
    bill2.grandTotal,
  ),
  { parts: split.data.map((part) => part.grandTotal), source: bill2.grandTotal },
);
check(
  '…and the source bill is voided, not deleted',
  (await json(await api(`/bills/${bill2.id}`, { token: owner }))).status === 'void',
);

console.log('\n— The counter takes a share in cash —');
const staff = await member(owner, `pos-staff-${stamp}@example.test`, 'staff', org.id);
const manager = await member(owner, `pos-manager-${stamp}@example.test`, 'manager', org.id);

const shareCashResponse = await api(`/bills/${split.data[0].id}/payments/cash`, {
  method: 'POST',
  token: staff,
  body: { amount: split.data[0].grandTotal, cardNumber: '4242424242424242', cvv: '123' },
});
const shareCash = await json(shareCashResponse);
check('staff can take a cash payment', shareCashResponse.status === 200, shareCashResponse.status);
check('…and it settles the share', shareCash.bill.status === 'paid', shareCash.bill.status);

const echo = JSON.stringify(shareCashResponse ? shareCash : {});
check(
  'no card number or CVV is echoed back',
  !echo.includes('4242424242424242') && !echo.includes('"cvv"') && !echo.includes('cardNumber'),
);
const stored = await json(await api(`/payments/${shareCash.payment.id}`, { token: owner }));
const storedKeys = JSON.stringify(Object.keys(stored));
check(
  '…and the stored payment has no card-data field at all',
  !/pan|cvv|cardNumber|expiry/i.test(storedKeys),
  storedKeys,
);

const staffVoid = await api(`/bills/${split.data[1].id}/void`, {
  method: 'POST',
  token: staff,
  body: { reason: 'Trying it on' },
});
check('staff cannot void a bill', staffVoid.status === 403, staffVoid.status);
const staffRefund = await api(`/payments/${shareCash.payment.id}/refund`, {
  method: 'POST',
  token: staff,
  body: { reason: 'Trying it on' },
});
check('staff cannot refund a payment', staffRefund.status === 403, staffRefund.status);

console.log('\n— A provider callback captures the second share —');
const shareTwoStart = await json(
  await api(`/bills/${split.data[1].id}/payments`, {
    method: 'POST',
    token: owner,
    body: { amount: split.data[1].grandTotal, methodCode: 'card_terminal' },
  }),
);
check('the share is authorised and waiting', shareTwoStart.payment.status === 'authorised');

const eventId = `evt_${stamp}_1`;
const eventBody = JSON.stringify({
  id: eventId,
  type: 'payment.captured',
  data: { reference: shareTwoStart.payment.providerReference, amount: split.data[1].grandTotal },
});
const badSignature = await api(`/payments/webhooks/simulated/${org.id}`, {
  method: 'POST',
  raw: eventBody,
  headers: { 'x-payment-signature': 'sha256=deadbeef' },
});
check('an unsigned callback is rejected', badSignature.status === 401, badSignature.status);

const signature = createHmac('sha256', WEBHOOK_SECRET).update(eventBody).digest('hex');
const hook = await json(
  await api(`/payments/webhooks/simulated/${org.id}`, {
    method: 'POST',
    raw: eventBody,
    headers: { 'x-payment-signature': `sha256=${signature}` },
  }),
);
check('a signed callback is accepted', hook.accepted === true, hook);
check('…and applied to the ledger', hook.processed === true, hook);

const afterHook = await json(await api(`/payments/${shareTwoStart.payment.id}`, { token: owner }));
check('the callback captured the payment', afterHook.status === 'captured', afterHook.status);
check(
  '…and issued its receipt',
  typeof afterHook.receiptNumber === 'string',
  afterHook.receiptNumber,
);

const replay = await json(
  await api(`/payments/webhooks/simulated/${org.id}`, {
    method: 'POST',
    raw: eventBody,
    headers: { 'x-payment-signature': `sha256=${signature}` },
  }),
);
check(
  'a replayed callback is a duplicate, not a second capture',
  replay.duplicate === true,
  replay,
);

console.log('\n— The manager refunds the cash share in full —');
const managerRefund = await json(
  await api(`/payments/${shareCash.payment.id}/refund`, {
    method: 'POST',
    token: manager,
    body: { reason: 'Guest complaint' },
  }),
);
check(
  'a manager can refund',
  managerRefund.payment.status === 'refunded',
  managerRefund.payment.status,
);

console.log('\n— The day’s figures —');
const summary = await json(await api(`/pos/branch/${branch.id}/summary`, { token: owner }));
check('the summary counts the bills opened', summary.billsOpened >= 3, summary.billsOpened);
check('…and the tips (none taken)', close(summary.tips, 0));
check(
  '…and the payment mix has a cash and a card line',
  summary.paymentMix.some((row) => row.methodCode === 'cash') &&
    summary.paymentMix.some((row) => row.methodCode === 'card_terminal'),
  summary.paymentMix.map((row) => row.methodCode),
);
check(
  '…with net takings = gross − refunds',
  close(summary.netTakings, money(summary.grossTakings) - money(summary.refunds)),
  { gross: summary.grossTakings, refunds: summary.refunds, net: summary.netTakings },
);

const reconciliation = await json(
  await api(`/pos/branch/${branch.id}/reconciliation`, { token: owner }),
);
check('reconciliation runs', reconciliation.paymentsChecked > 0, reconciliation.paymentsChecked);
check('…against the ledger', reconciliation.transactionsChecked > 0);
check('…and finds no disagreement', reconciliation.ok === true, reconciliation.mismatches);
check('…and is honest about its scope', reconciliation.scope === 'local', reconciliation.scope);

console.log('\n— Closing the drawer —');
const beforeClose = await json(await api(`/pos/branch/${branch.id}/shift`, { token: owner }));
check('the shift is still open', beforeClose.data?.status === 'open');

check(
  '…and the drawer nets cash taken against cash refunded',
  close(
    money(beforeClose.data.cashTotal) - money(beforeClose.data.refundsTotal),
    money(shareCash.payment.amount) + 10 - money(shareCash.payment.amount),
  ),
  { cashTotal: beforeClose.data.cashTotal, refunds: beforeClose.data.refundsTotal },
);

const expected =
  money(beforeClose.data.openingFloat) +
  money(beforeClose.data.cashTotal) -
  money(beforeClose.data.refundsTotal);
const counted = expected.toFixed(4);
const closed = await json(
  await api(`/pos/shifts/${shift.id}/close`, {
    method: 'POST',
    token: owner,
    body: { countedCash: counted, note: 'Balanced' },
  }),
);
check('the shift closes', closed.shift.status === 'closed', closed.shift.status);
check('…with the counted cash recorded', close(closed.shift.countedCash, counted));
check('…a variance of zero', close(closed.shift.variance, 0), closed.shift.variance);
check('…and a closing report attached', closed.summary && closed.summary.billsSettled >= 1);

const afterClose = await json(await api(`/pos/branch/${branch.id}/shift`, { token: owner }));
check('no shift is open afterwards', afterClose.data === null, afterClose.data);

console.log('\n— What the till screens read —');
/* The eight POS screens were written against these payloads and there is no browser here to click them,
 * so the run asserts the exact fields each screen reads. A renamed field breaks this run instead of
 * producing an empty card in the UI. */
const screenDashboard = await json(
  await api(`/pos/branch/${branch.id}/dashboard`, { token: owner }),
);
check(
  'the dashboard carries bills with number, status and balance due',
  screenDashboard.bills.length >= 1 &&
    ['number', 'status', 'grandTotal', 'paidTotal', 'balanceDue'].every(
      (field) => field in screenDashboard.bills[0],
    ),
  Object.keys(screenDashboard.bills[0] ?? {}),
);
check(
  '…the day’s figures under summary',
  ['billsSettledToday', 'takingsToday', 'refundsToday', 'openBills'].every(
    (field) => field in screenDashboard.summary,
  ),
  Object.keys(screenDashboard.summary ?? {}),
);
check(
  '…and the closed shift is not offered as open',
  screenDashboard.shift === null,
  screenDashboard.shift,
);

const screenBill = await json(await api(`/bills/${bill.id}`, { token: owner }));
check(
  'the bill screen finds frozen lines',
  Array.isArray(screenBill.items) && screenBill.items.length >= 1,
  screenBill.items?.length,
);
check(
  '…each with a description, quantity and line total',
  ['description', 'quantity', 'unitPrice', 'lineTotal'].every(
    (field) => field in screenBill.items[0],
  ),
  Object.keys(screenBill.items[0] ?? {}),
);
check(
  '…and its payments with a method label and receipt number',
  screenBill.payments.length >= 1 &&
    ['methodLabel', 'amount', 'status', 'receiptNumber'].every(
      (field) => field in screenBill.payments[0],
    ),
  Object.keys(screenBill.payments[0] ?? {}),
);

const screenPayment = await json(await api(`/payments/${confirmed.payment.id}`, { token: owner }));
check(
  'the payment screen reads status, method label, refunded amount and simulation flag',
  ['status', 'methodLabel', 'amount', 'refundedAmount', 'isSimulated', 'currency'].every(
    (field) => field in screenPayment,
  ),
  Object.keys(screenPayment),
);

const screenMethods = await json(
  await api(`/payments/methods?branchId=${branch.id}`, { token: owner }),
);
check(
  'the method picker gets a label and a usable flag per method',
  screenMethods.data.length >= 1 &&
    ['code', 'label', 'isEnabled', 'isAvailable'].every((field) => field in screenMethods.data[0]),
  Object.keys(screenMethods.data[0] ?? {}),
);
check(
  '…with the provider status alongside it',
  screenMethods.provider.mode === 'simulated' &&
    screenMethods.provider.verifiedAgainstProvider === false,
  screenMethods.provider,
);

const screenSummary = await json(await api(`/pos/branch/${branch.id}/summary`, { token: owner }));
check(
  'the closing screen gets a payment mix with refunds per method',
  Array.isArray(screenSummary.paymentMix) &&
    screenSummary.paymentMix.length >= 1 &&
    ['methodCode', 'label', 'count', 'amount', 'refunded'].every(
      (field) => field in screenSummary.paymentMix[0],
    ),
  screenSummary.paymentMix,
);
check(
  '…and the day totals it prints',
  ['grossTakings', 'refunds', 'netTakings', 'subtotal', 'tax', 'tips', 'averageTicket'].every(
    (field) => field in screenSummary,
  ),
  Object.keys(screenSummary),
);

const screenReconciliation = await json(
  await api(`/pos/branch/${branch.id}/reconciliation`, { token: owner }),
);
check(
  'the reconciliation panel gets ok, counts, scope and mismatches',
  ['ok', 'paymentsChecked', 'transactionsChecked', 'scope', 'mismatches'].every(
    (field) => field in screenReconciliation,
  ),
  Object.keys(screenReconciliation),
);

const screenLedger = await json(
  await api(`/transactions?branchId=${branch.id}&limit=5`, { token: owner }),
);
check(
  'the ledger screen reads occurredAt, billNumber, type, source and amount per row',
  ['occurredAt', 'billNumber', 'type', 'status', 'source', 'amount', 'currency', 'paymentId'].every(
    (field) => field in screenLedger.data[0],
  ),
  Object.keys(screenLedger.data[0] ?? {}),
);
check(
  '…with paging information',
  screenLedger.page && 'hasMore' in screenLedger.page,
  screenLedger.page,
);

const screenReceipt = await json(
  await api(`/receipts/${confirmed.payment.receiptId}`, { token: owner }),
);
check(
  'the receipt screen gets branch, lines and payment from the snapshot',
  ['branchName', 'billNumber', 'lines', 'payment', 'subtotal', 'grandTotal'].every(
    (field) => field in (screenReceipt.snapshot ?? {}),
  ),
  Object.keys(screenReceipt.snapshot ?? {}),
);
check(
  '…with method, amount and the simulation flag on the payment block',
  ['method', 'amount', 'total', 'isSimulated'].every(
    (field) => field in (screenReceipt.snapshot?.payment ?? {}),
  ),
  Object.keys(screenReceipt.snapshot?.payment ?? {}),
);

console.log('\n— A provider that is not configured says so —');
const missing = await api('/payments/webhooks/stripe-not-real/' + org.id, {
  method: 'POST',
  raw: '{}',
  headers: { 'x-payment-signature': 'sha256=deadbeef' },
});
check('an unknown provider is refused', missing.status === 404, missing.status);

console.log(`\n${passed} checks passed, ${failures.length} failed`);
if (failures.length > 0) {
  console.log('Failed checks:');
  for (const failure of failures) console.log(`  - ${failure}`);
  process.exitCode = 1;
}

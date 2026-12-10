import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'shop-'));
process.env.STATE_FILE = path.join(dir, 'state.json');
process.env.SQUARE_ACCESS_TOKEN = 'test-token';
process.env.BRIDGE_SECRET = 'bridge-secret';
process.env.PUSH_ADMIN_TOKEN = 'admin-secret';
process.env.PUBLIC_URL = 'https://api.test';

const square = await import('./square.mjs');
const notifyMod = await import('./notify.mjs');
const db = await import('./state.mjs');
const { server, bridgeSignatureOk } = await import('./index.mjs');

// --- A fake Square -------------------------------------------------------------------------
const ATL = 'LATL', CLT = 'LCLT';
const variation = (id, name, amount, track = true) => ({ id, type: 'ITEM_VARIATION', item_variation_data: { name, price_money: { amount, currency: 'USD' }, track_inventory: track, sellable: true } });
const CATALOG = [
  { type: 'CATEGORY', id: 'C2', category_data: { name: 'Two Piece' } },
  { type: 'CATEGORY', id: 'CT', category_data: { name: 'Neck Tie' } },
  { type: 'IMAGE', id: 'IMG1', image_data: { url: 'https://img.test/suit.jpg' } },
  { type: 'ITEM', id: 'SUIT', present_at_all_locations: true, item_data: { name: 'Navy Two Piece', ecom_visibility: 'VISIBLE', product_type: 'REGULAR', categories: [{ id: 'C2' }], image_ids: ['IMG1'], description_plaintext: 'Wool suit.', variations: [variation('V40', '40us - 50eu', 59500), variation('V42', '42us - 52eu,', 59500)] } },
  { type: 'ITEM', id: 'TIE', present_at_all_locations: true, item_data: { name: 'Silk Tie', ecom_visibility: 'VISIBLE', categories: [{ id: 'CT' }], variations: [variation('VT', 'Regular', 4500, false)] } },
  { type: 'ITEM', id: 'HIDDEN', item_data: { name: 'Staff only', ecom_visibility: 'HIDDEN', variations: [variation('VH', 'Regular', 100)] } },
  { type: 'ITEM', id: 'FITTING', item_data: { name: 'Fitting', ecom_visibility: 'VISIBLE', product_type: 'APPOINTMENTS_SERVICE', variations: [variation('VF', 'Regular', 100)] } },
];
const calls = [];
const ORDERS = {};
square.useFetch(async (url, opts) => {
  const body = opts.body ? JSON.parse(opts.body) : null;
  calls.push({ url, body });
  const p = new URL(url).pathname;
  const reply = (data, status = 200) => ({ ok: status < 300, status, json: async () => data });
  if (p === '/v2/locations') return reply({ locations: [
    { id: ATL, name: 'Atlanta GA', status: 'ACTIVE', type: 'PHYSICAL', address: { address_line_1: '1 Peach St', locality: 'Atlanta', administrative_district_level_1: 'GA' } },
    { id: CLT, name: 'Charlotte NC', status: 'ACTIVE', type: 'PHYSICAL' },
    { id: 'LOLD', name: 'Closed', status: 'INACTIVE', type: 'PHYSICAL' },
  ] });
  if (p === '/v2/catalog/list') return reply({ objects: CATALOG });
  if (p === '/v2/inventory/counts/batch-retrieve') return reply({ counts: [
    { catalog_object_id: 'V40', location_id: CLT, quantity: '2', state: 'IN_STOCK' },
    { catalog_object_id: 'V42', location_id: ATL, quantity: '0', state: 'IN_STOCK' },
  ] });
  if (p === '/v2/online-checkout/payment-links') {
    const id = `ORDER${Object.keys(ORDERS).length + 1}`;
    ORDERS[id] = { id, state: 'DRAFT', total_money: { amount: 59500 }, line_items: [{ name: 'Navy Two Piece' }] };
    return reply({ payment_link: { id: `LINK-${id}`, url: `https://square.link/u/${id}`, order_id: id } });
  }
  if (p === '/v2/orders/batch-retrieve') return reply({ orders: body.order_ids.map((id) => ORDERS[id]).filter(Boolean) });
  return reply({ errors: [{ code: 'NOT_FOUND' }] }, 404);
});

const pushed = [];
notifyMod.usePush(async (messages) => {
  pushed.push(...messages);
  return { sent: messages.length, failed: 0 };
});

// --- Helpers ---------------------------------------------------------------------------------
await new Promise((r) => server.listen(0, r));
const base = `http://127.0.0.1:${server.address().port}`;
const call = async (method, p, body, headers = {}) => {
  const res = await fetch(base + p, { method, headers: { 'content-type': 'application/json', ...headers }, body: body ? JSON.stringify(body) : undefined });
  return { status: res.status, body: await res.json().catch(() => null) };
};
const sign = (raw) => crypto.createHmac('sha256', 'bridge-secret').update(raw).digest('base64');
const event = async (e) => {
  const raw = JSON.stringify(e);
  const res = await fetch(base + '/v1/square/events', { method: 'POST', headers: { 'content-type': 'application/json', 'x-nyoni-signature': sign(raw) }, body: raw });
  return res.json();
};
const PHONE = 'a1b2c3d4-e5f6-4789-a012-b3c4d5e6f701';
const TOKEN = 'ExponentPushToken[abcdefghijklmnop]';

test.after(() => server.close());

test('jacket sizes are read from the ways the catalog writes them', () => {
  assert.equal(square.jacketSizeOf('40us - 50eu'), 40);
  assert.equal(square.jacketSizeOf('44us/54eu'), 44);
  assert.equal(square.jacketSizeOf('38us/48eu - Navy'), 38);
  assert.equal(square.jacketSizeOf('Regular'), null);
});

test('the catalog lists only online-visible products, with stock per open store', async () => {
  const { status, body } = await call('GET', '/v1/shop/catalog');
  assert.equal(status, 200);
  assert.deepEqual(body.locations.map((l) => l.name), ['Atlanta GA', 'Charlotte NC']);
  assert.equal(body.locations[0].address, '1 Peach St, Atlanta, GA');
  assert.deepEqual(body.items.map((i) => i.name).sort(), ['Navy Two Piece', 'Silk Tie']);
  assert.deepEqual(body.categories.map((c) => c.name), ['Two Piece', 'Neck Tie']);
  const suit = body.items.find((i) => i.id === 'SUIT');
  assert.deepEqual(suit.images, ['https://img.test/suit.jpg']);
  const v40 = suit.variations.find((v) => v.id === 'V40');
  const v42 = suit.variations.find((v) => v.id === 'V42');
  assert.deepEqual(v40.stock, { [CLT]: 2 });
  assert.equal(v40.jacketSize, 40);
  assert.equal(v42.name, '42us - 52eu');
  assert.equal(v42.available, false);
  assert.equal(body.items.find((i) => i.id === 'TIE').variations[0].available, true, 'untracked items can always be ordered');
});

test('checkout checks the store and stock, turns tipping off, and remembers whose order it is', async () => {
  assert.equal((await call('POST', '/v1/shop/checkout', { installId: PHONE, variationId: 'V40', locationId: ATL })).body.reason, 'out_of_stock');
  assert.equal((await call('POST', '/v1/shop/checkout', { installId: PHONE, variationId: 'V40', locationId: 'LOLD' })).body.reason, 'bad_store');
  assert.equal((await call('POST', '/v1/shop/checkout', { installId: PHONE, variationId: 'NOPE', locationId: CLT })).status, 404);
  assert.equal((await call('POST', '/v1/shop/checkout', { installId: 'short', variationId: 'V40', locationId: CLT })).status, 400);

  const { status, body } = await call('POST', '/v1/shop/checkout', { installId: PHONE, variationId: 'V40', locationId: CLT, quantity: 1 });
  assert.equal(status, 200);
  assert.equal(body.url, 'https://square.link/u/ORDER1');
  const req = calls.filter((c) => c.url.endsWith('/payment-links')).at(-1).body;
  assert.equal(req.order.location_id, CLT);
  assert.deepEqual(req.order.line_items, [{ catalog_object_id: 'V40', quantity: '1' }]);
  assert.equal(req.checkout_options.allow_tipping, false);
  assert.equal(req.checkout_options.ask_for_shipping_address, false);
  assert.equal(req.checkout_options.redirect_url, 'https://api.test/v1/shop/thanks');
  assert.match(req.payment_note, /Pickup at Charlotte NC/);
  // Pickup: the store's own sales tax, set on the order; Square's item taxes are not added too.
  assert.deepEqual(req.order.pricing_options, { auto_apply_taxes: false });
  assert.deepEqual(req.order.taxes, [{ uid: 'sales-tax', name: 'Sales tax (7.25%)', percentage: '7.25', scope: 'ORDER' }]);
  assert.equal(req.order.service_charges, undefined, 'no shipping on pickup');
  assert.equal(db.getOrder('ORDER1').installId, PHONE);

  const noState = await call('POST', '/v1/shop/checkout', { installId: PHONE, variationId: 'V40', delivery: true });
  assert.deepEqual([noState.status, noState.body.reason], [400, 'need_state']);
  const ship = await call('POST', '/v1/shop/checkout', { installId: PHONE, variationId: 'V40', delivery: true, shipTo: { state: 'NC', zip: '28202' } });
  assert.equal(ship.status, 200);
  const shipReq = calls.filter((c) => c.url.endsWith('/payment-links')).at(-1).body;
  assert.equal(shipReq.checkout_options.ask_for_shipping_address, true);
  // Shipping to NC: the near-zone fee, taxed along with the suit at NC's rate.
  assert.deepEqual(shipReq.order.service_charges, [{ uid: 'shipping', name: 'Shipping', amount_money: { amount: 2500, currency: 'USD' }, calculation_phase: 'SUBTOTAL_PHASE', taxable: true }]);
  assert.equal(shipReq.order.taxes[0].percentage, '7');
  const tx = await call('POST', '/v1/shop/checkout', { installId: PHONE, variationId: 'V40', delivery: true, shipTo: { state: 'TX' } });
  const txReq = calls.filter((c) => c.url.endsWith('/payment-links')).at(-1).body;
  assert.equal(tx.status, 200);
  assert.equal(txReq.order.taxes, undefined, 'no tax collected in Texas');
  assert.equal(txReq.order.service_charges[0].amount_money.amount, 3500);
  assert.equal(txReq.order.service_charges[0].taxable, false);
  assert.equal(shipReq.order.location_id, CLT, 'ships from the store that has it');
});

test('a phone registers for notifications with its choices', async () => {
  assert.equal((await call('POST', '/v1/devices', { installId: PHONE, token: 'not-a-token', platform: 'ios', prefs: {} })).status, 400);
  const ok = await call('POST', '/v1/devices', { installId: PHONE, token: TOKEN, platform: 'ios', prefs: { orders: true, offers: false, reminders: true, sneaky: true }, timezone: 'America/New_York' });
  assert.equal(ok.status, 200);
  assert.deepEqual(db.getDevice(PHONE).prefs, { reminders: true, orders: true, offers: false });
});

test('order updates go to the phone that ordered, once each', async () => {
  pushed.length = 0;
  const paid = { event_id: 'e1', type: 'payment.updated', data: { object: { payment: { id: 'P1', order_id: 'ORDER1', status: 'COMPLETED', customer_id: 'CUST1' } } } };
  assert.equal((await event(paid)).result, 'paid');
  assert.equal((await event(paid)).result, 'duplicate', 'Square retries are ignored');
  assert.equal((await event({ ...paid, event_id: 'e1b' })).result, 'already', 'the same update is not sent twice');
  assert.equal(pushed.length, 1);
  assert.equal(pushed[0].to, TOKEN);
  assert.equal(pushed[0].title, 'Order confirmed');
  assert.match(pushed[0].body, /collect at Charlotte NC/);
  assert.deepEqual(pushed[0].data, { url: '/orders', orderId: 'ORDER1' });

  await event({ event_id: 'e2', type: 'order.fulfillment.updated', data: { object: { order_fulfillment_updated: { order_id: 'ORDER1', fulfillment_update: [{ old_state: 'RESERVED', new_state: 'PREPARED' }] } } } });
  assert.equal(pushed.at(-1).title, 'Ready for pickup');
  assert.equal((await event({ event_id: 'e3', type: 'payment.updated', data: { object: { payment: { order_id: 'SOMEONE_ELSE', status: 'COMPLETED' } } } })).result, 'not_ours');
});

test('invoices reach phones linked to that Square customer by an earlier purchase', async () => {
  pushed.length = 0;
  await event({ event_id: 'i1', type: 'invoice.published', data: { object: { invoice: { invoice_number: '000123', public_url: 'https://squareup.com/pay-invoice/x', primary_recipient: { customer_id: 'CUST1' } } } } });
  assert.equal(pushed.length, 1);
  assert.match(pushed[0].body, /#000123/);
  assert.deepEqual(pushed[0].data, { link: 'https://squareup.com/pay-invoice/x' });
  assert.equal((await event({ event_id: 'i2', type: 'invoice.published', data: { object: { invoice: { primary_recipient: { customer_id: 'STRANGER' } } } } })).result, 'not_ours');
});

test('order updates respect a phone that turned them off', async () => {
  await call('POST', '/v1/devices', { installId: PHONE, token: TOKEN, platform: 'ios', prefs: { orders: false } });
  pushed.length = 0;
  await event({ event_id: 'e9', type: 'order.updated', data: { object: { order_updated: { order_id: 'ORDER1', state: 'CANCELED' } } } });
  assert.equal(pushed.length, 0);
});

test('forwarded events must carry the bridge signature', async () => {
  const res = await fetch(base + '/v1/square/events', { method: 'POST', headers: { 'x-nyoni-signature': 'wrong' }, body: '{}' });
  assert.equal(res.status, 401);
  assert.equal(bridgeSignatureOk('{"a":1}', sign('{"a":1}')), true);
  assert.equal(bridgeSignatureOk('{"a":2}', sign('{"a":1}')), false);
});

test('announcements go only to phones that opted in to offers, with the admin token', async () => {
  const OTHER = 'ffffffff-e5f6-4789-a012-b3c4d5e6f701';
  await call('POST', '/v1/devices', { installId: OTHER, token: 'ExponentPushToken[zzzzzzzzzzzzzzzz]', platform: 'android', prefs: { offers: true } });
  assert.equal((await call('POST', '/v1/push/broadcast', { title: 'Hi', body: 'Sale' })).status, 401);
  const dry = await call('POST', '/v1/push/broadcast', { title: 'New in', body: 'Linen suits are here', dryRun: true }, { authorization: 'Bearer admin-secret' });
  assert.equal(dry.body.wouldSend, 1);
  pushed.length = 0;
  const sent = await call('POST', '/v1/push/broadcast', { title: 'New in', body: 'Linen suits are here', url: '/shop' }, { authorization: 'Bearer admin-secret' });
  assert.equal(sent.body.sent, 1);
  assert.equal(pushed[0].to, 'ExponentPushToken[zzzzzzzzzzzzzzzz]');
  assert.equal(pushed[0].data.url, '/shop');
  assert.match(pushed[0].data.campaignId, /^[0-9a-f-]{36}$/, 'each announcement is a campaign, so opens can be counted');
});

test('My orders shows live status and hides abandoned checkouts', async () => {
  ORDERS.ORDER1.state = 'OPEN';
  ORDERS.ORDER1.fulfillments = [{ type: 'PICKUP', state: 'PREPARED' }];
  const { body } = await call('GET', '/v1/shop/orders', null, { 'x-install-id': PHONE });
  const o = body.orders.find((x) => x.id === 'ORDER1');
  assert.equal(o.status.label, 'Ready for pickup');
  assert.equal(o.store, 'Charlotte NC');
  assert.equal(o.checkoutUrl, null);
  const draft = body.orders.find((x) => x.id === 'ORDER2');
  assert.ok(draft.checkoutUrl, 'a fresh unpaid checkout can be resumed');
});

test('deleting a phone removes it and its orders', async () => {
  assert.equal((await call('DELETE', '/v1/devices', null, { 'x-install-id': PHONE })).status, 200);
  assert.equal(db.getDevice(PHONE), null);
  assert.equal(db.ordersFor(PHONE).length, 0);
  db.flush();
  assert.equal(JSON.parse(fs.readFileSync(process.env.STATE_FILE, 'utf8')).devices[PHONE], undefined);
});

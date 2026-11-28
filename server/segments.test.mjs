import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'seg-'));
Object.assign(process.env, { STATE_FILE: path.join(dir, 'state.json'), SQUARE_ACCESS_TOKEN: 'sq', BRIDGE_SECRET: 'bridge', PUSH_ADMIN_TOKEN: 'admin' });

const square = await import('./square.mjs');
const notifyMod = await import('./notify.mjs');
const seg = await import('./segments.mjs');
const db = await import('./state.mjs');
const { server } = await import('./index.mjs');

// A shop where one size is sold out until we restock it.
let restocked = false;
const squareFetch = async (url, opts) => {
  const p = new URL(url).pathname;
  const reply = (data) => ({ ok: true, status: 200, json: async () => data });
  if (p === '/v2/locations') return reply({ locations: [{ id: 'ATL', name: 'Atlanta GA', status: 'ACTIVE', type: 'PHYSICAL' }, { id: 'CLT', name: 'Charlotte NC', status: 'ACTIVE', type: 'PHYSICAL' }] });
  if (p === '/v2/catalog/list') return reply({ objects: [
    { type: 'CATEGORY', id: 'C', category_data: { name: 'Two Piece' } },
    { type: 'ITEM', id: 'SUIT', present_at_all_locations: true, item_data: { name: 'Navy Suit', ecom_visibility: 'VISIBLE', categories: [{ id: 'C' }], variations: [{ id: 'V40', item_variation_data: { name: '40us - 50eu', price_money: { amount: 50000, currency: 'USD' }, track_inventory: true } }] } },
  ] });
  if (p === '/v2/inventory/counts/batch-retrieve') return reply({ counts: restocked ? [{ catalog_object_id: 'V40', location_id: 'CLT', quantity: '3' }] : [] });
  return { ok: false, status: 404, json: async () => ({}) };
};
square.useFetch(squareFetch);
const pushed = [];
notifyMod.usePush(async (m) => (pushed.push(...m), { sent: m.length, failed: 0 }));

await new Promise((r) => server.listen(0, r));
const base = `http://127.0.0.1:${server.address().port}`;
const call = async (method, p, body, headers = {}) => {
  const res = await fetch(base + p, { method, headers: { 'content-type': 'application/json', ...headers }, body: body ? JSON.stringify(body) : undefined });
  return { status: res.status, body: await res.json().catch(() => null) };
};
const admin = { authorization: 'Bearer admin' };
test.after(() => server.close());

const id = (n) => `${String(n).padStart(8, '0')}-0000-4000-8000-000000000000`;
const phone = (n, { size = null, store = null, offers = true, platform = 'ios', scanned = true } = {}) =>
  call('POST', '/v1/devices', { installId: id(n), token: `ExponentPushToken[device-${n}-xxxxxxxx]`, platform, prefs: { offers, orders: true }, traits: { jacketSize: size, store, scanned } });

test('phones register what segments can use', async () => {
  await phone(1, { size: 40, store: 'ATL' });
  await phone(2, { size: 42, store: 'CLT', platform: 'android' });
  await phone(3, { size: 40, store: 'CLT', offers: false });
  await phone(4, { size: null, scanned: false });
  assert.deepEqual(db.getDevice(id(1)).traits, { jacketSize: 40, store: 'ATL', scanned: true });
  assert.ok(db.getDevice(id(1)).lastSeenAt);
  await call('POST', '/v1/devices', { installId: id(9), token: null, platform: 'ios', prefs: {}, traits: { jacketSize: 999, store: 'x'.repeat(99) } });
  assert.deepEqual(db.getDevice(id(9)).traits, { jacketSize: null, store: null, scanned: false }, 'nonsense is dropped');
});

test('segments filter by size, store, platform and scan, and never include people who did not opt in', () => {
  const ids = (f) => seg.audience(f).map((d) => d.id).sort();
  assert.deepEqual(ids({}), [id(1), id(2), id(4)], 'phone 3 has offers off');
  assert.deepEqual(ids({ jacketSizes: [40] }), [id(1)]);
  assert.deepEqual(ids({ stores: ['CLT'] }), [id(2)]);
  assert.deepEqual(ids({ platforms: ['android'] }), [id(2)]);
  assert.deepEqual(ids({ scanned: 'no' }), [id(4)]);
  assert.deepEqual(ids({ jacketSizes: [40, 42], stores: ['ATL', 'CLT'] }), [id(1), id(2)]);
});

test('segments use purchases and activity', () => {
  db.addOrder('PAID1', { installId: id(4), category: 'Two Piece', locationId: 'CLT', notified: ['paid'], createdAt: new Date(Date.now() - 100 * 864e5).toISOString() });
  db.addOrder('DRAFT1', { installId: id(1), category: 'Neck Tie', locationId: 'ATL' }); // never paid
  const ids = (f) => seg.audience(f).map((d) => d.id).sort();
  assert.deepEqual(ids({ purchased: 'yes' }), [id(4)]);
  assert.deepEqual(ids({ bought: ['Two Piece'] }), [id(4)]);
  assert.deepEqual(ids({ notBought: ['Two Piece'] }), [id(1), id(2)]);
  assert.deepEqual(ids({ stores: ['CLT'] }), [id(2), id(4)], 'a store matches by preference or where they bought');
  assert.deepEqual(ids({ noPurchaseForDays: 90, purchased: 'yes' }), [id(4)]);
  assert.deepEqual(ids({ noPurchaseForDays: 120, purchased: 'yes' }), []);
  assert.deepEqual(ids({ activeWithinDays: 1 }), [id(1), id(2), id(4)]);
  assert.deepEqual(ids({ inactiveForDays: 30 }), []);
});

test('the staff endpoints need the admin token', async () => {
  for (const [m, p] of [['GET', '/v1/admin/overview'], ['POST', '/v1/admin/audience'], ['POST', '/v1/admin/send'], ['POST', '/v1/admin/segments']]) {
    assert.equal((await call(m, p, m === 'POST' ? {} : null)).status, 401, p);
  }
  const page = await fetch(base + '/admin');
  assert.equal(page.status, 200);
  assert.match(await page.text(), /Nyoni Couture announcements/);
});

test('staff see the audience, save segments, send, and see opens', async () => {
  const ov = await call('GET', '/v1/admin/overview', null, admin);
  assert.deepEqual(ov.body.overview, { phones: 5, withNotifications: 4, optedInToOffers: 3, signedIn: 0 });
  assert.deepEqual(ov.body.options.jacketSizes, [40, 42]);
  assert.deepEqual(ov.body.options.stores.map((s) => s.name), ['Atlanta GA', 'Charlotte NC']);

  const aud = await call('POST', '/v1/admin/audience', { filter: { jacketSizes: [40, 42] } }, admin);
  assert.equal(aud.body.total, 2);
  assert.deepEqual(aud.body.platform, { ios: 1, android: 1 });

  const saved = await call('POST', '/v1/admin/segments', { name: '40 and 42', filter: { jacketSizes: [40, 42], junk: true } }, admin);
  assert.deepEqual(saved.body.segment.filter.jacketSizes, [40, 42]);
  assert.equal('junk' in saved.body.segment.filter, false);

  pushed.length = 0;
  assert.equal((await call('POST', '/v1/admin/send', { title: '', body: 'x' }, admin)).status, 400);
  assert.equal((await call('POST', '/v1/admin/send', { title: 'x', body: 'y', url: 'https://evil.example' }, admin)).body.ok, true, 'outside links are dropped, not followed');
  assert.equal(pushed.at(-1).data.url, undefined);
  pushed.length = 0;
  const sent = await call('POST', '/v1/admin/send', { title: 'Linen in 40 and 42', body: 'In store now', url: '/(tabs)/shop', filter: { jacketSizes: [40, 42] }, segmentName: '40 and 42' }, admin);
  assert.equal(sent.body.sent, 2);
  assert.deepEqual(pushed.map((m) => m.to).sort(), ['ExponentPushToken[device-1-xxxxxxxx]', 'ExponentPushToken[device-2-xxxxxxxx]']);
  const campaignId = pushed[0].data.campaignId;
  assert.equal(pushed[0].data.url, '/(tabs)/shop');

  await call('POST', '/v1/push/opened', { installId: id(1), campaignId });
  await call('POST', '/v1/push/opened', { installId: id(1), campaignId }); // counted once
  const after = await call('GET', '/v1/admin/overview', null, admin);
  const c = after.body.campaigns.find((x) => x.id === campaignId);
  assert.equal(c.opens, 1);
  assert.equal(c.sent, 2);
  assert.equal(c.segmentName, '40 and 42');
});

test('website orders notify the signed-in customer once per status', async () => {
  db.saveAccount('acct-1', { email: 'kofi@example.com', wpCustomerId: 55, squareCustomerIds: [] });
  db.linkDeviceToAccount(id(2), 'acct-1');
  const send = async (e) => {
    const raw = JSON.stringify(e);
    const sig = crypto.createHmac('sha256', 'bridge').update(raw).digest('base64');
    return (await fetch(base + '/v1/woo/events', { method: 'POST', headers: { 'x-nyoni-signature': sig }, body: raw })).json();
  };
  pushed.length = 0;
  assert.equal((await send({ type: 'woo.order', order_id: 900, number: '900', status: 'processing', customer_id: 55 })).result, 'woo:processing');
  assert.equal((await send({ type: 'woo.order', order_id: 900, number: '900', status: 'processing', customer_id: 55 })).result, 'already');
  assert.equal((await send({ type: 'woo.order', order_id: 901, number: '901', status: 'completed', email: 'Kofi@Example.com' })).result, 'woo:completed', 'matched by email for guest checkouts');
  assert.equal((await send({ type: 'woo.order', order_id: 902, status: 'processing', customer_id: 999 })).result, 'not_ours');
  assert.deepEqual(pushed.map((m) => m.title), ['Order confirmed', 'Order complete']);
  assert.equal(pushed[0].to, 'ExponentPushToken[device-2-xxxxxxxx]');
  const bad = await fetch(base + '/v1/woo/events', { method: 'POST', headers: { 'x-nyoni-signature': 'nope' }, body: '{}' });
  assert.equal(bad.status, 401);
});

test('back-in-stock: people who asked hear when their size returns, once', async () => {
  assert.equal((await call('POST', '/v1/shop/watch', { installId: id(1), variationId: 'V40' })).status, 200);
  assert.equal((await call('POST', '/v1/shop/watch', { installId: id(1), variationId: 'NOPE' })).status, 404);
  assert.deepEqual((await call('GET', '/v1/shop/watches', null, { 'x-install-id': id(1) })).body.variationIds, ['V40']);
  pushed.length = 0;
  assert.deepEqual(await notifyMod.checkBackInStock(await square.shop()), [], 'still sold out');
  restocked = true;
  square.useFetch(squareFetch); // clears the stock cache, as the 2-minute refresh would
  assert.deepEqual(await notifyMod.checkBackInStock(await square.shop()), ['V40']);
  assert.equal(pushed.length, 1);
  assert.equal(pushed[0].title, 'Back in stock');
  assert.match(pushed[0].body, /Navy Suit in 40us - 50eu is back at Charlotte NC/);
  assert.deepEqual(pushed[0].data, { url: '/product/SUIT' });
  assert.deepEqual(await notifyMod.checkBackInStock(await square.shop()), [], 'told once, then the alert is gone');
  assert.deepEqual((await call('GET', '/v1/shop/watches', null, { 'x-install-id': id(1) })).body.variationIds, []);
});

test('deleting a phone removes its stock alerts and campaign opens', async () => {
  await call('POST', '/v1/shop/watch', { installId: id(2), variationId: 'V40' });
  await call('DELETE', '/v1/devices', null, { 'x-install-id': id(2) });
  assert.equal(db.watchesFor(id(2)).length, 0);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'auth-'));
Object.assign(process.env, {
  STATE_FILE: path.join(dir, 'state.json'),
  SQUARE_ACCESS_TOKEN: 'sq-test',
  BRIDGE_SECRET: 'bridge-secret',
  WOO_KEY: 'ck_test',
  WOO_SECRET: 'cs_test',
  WOO_URL: 'https://shop.test',
  APPLE_AUDIENCES: 'com.nyonicouture.fit',
});

const woo = await import('./woo.mjs');
const wpmail = await import('./wpmail.mjs');
const apple = await import('./apple.mjs');
const square = await import('./square.mjs');
const notifyMod = await import('./notify.mjs');
const db = await import('./state.mjs');
const { server } = await import('./index.mjs');

// --- Fake WooCommerce ---------------------------------------------------------------------------
const customers = { 7: { id: 7, email: 'returning@example.com', first_name: 'Ada', role: 'customer', meta_data: [] }, 9: { id: 9, email: 'staff@example.com', role: 'shop_manager', meta_data: [] } };
let nextId = 100;
const wooCalls = [];
woo.useFetch(async (url, opts) => {
  const u = new URL(url);
  const body = opts.body ? JSON.parse(opts.body) : null;
  wooCalls.push({ method: opts.method, path: u.pathname, body });
  assert.equal(opts.headers.authorization, 'Basic ' + Buffer.from('ck_test:cs_test').toString('base64'));
  const reply = (data, status = 200) => ({ ok: status < 300, status, json: async () => data });
  const m = /\/wp-json\/wc\/v3\/customers(?:\/(\d+))?$/.exec(u.pathname);
  if (!m) return reply({ code: 'nope' }, 404);
  const id = m[1] && Number(m[1]);
  if (opts.method === 'GET' && !id) return reply(Object.values(customers).filter((c) => c.email === u.searchParams.get('email')));
  if (opts.method === 'POST') {
    const c = { id: nextId++, email: body.email, first_name: body.first_name, role: 'customer', meta_data: body.meta_data };
    customers[c.id] = c;
    return reply(c, 201);
  }
  if (!customers[id]) return reply({ code: 'woocommerce_rest_invalid_id' }, 404);
  if (opts.method === 'GET') return reply(customers[id]);
  if (opts.method === 'PUT') {
    for (const meta of body.meta_data) {
      customers[id].meta_data = customers[id].meta_data.filter((x) => x.key !== meta.key).concat(meta);
    }
    return reply(customers[id]);
  }
  if (opts.method === 'DELETE') {
    delete customers[id];
    return reply({ id });
  }
  return reply({}, 400);
});

// --- Fake WordPress mailer: captures the code and checks the bridge signature -----------------
const mail = [];
wpmail.useFetch(async (url, opts) => {
  assert.equal(url, 'https://shop.test/wp-json/nyoni/v1/app-mail');
  const want = crypto.createHmac('sha256', 'bridge-secret').update(opts.body).digest('base64');
  assert.equal(opts.headers['x-nyoni-signature'], want);
  mail.push(JSON.parse(opts.body));
  return { ok: true, status: 200, json: async () => ({ ok: true }) };
});

// --- Fake Square: customer search, checkout ----------------------------------------------------
const squareCalls = [];
square.useFetch(async (url, opts) => {
  const p = new URL(url).pathname;
  const body = opts.body ? JSON.parse(opts.body) : null;
  squareCalls.push({ p, body });
  const reply = (data) => ({ ok: true, status: 200, json: async () => data });
  if (p === '/v2/customers/search') return reply({ customers: body.query.filter.email_address.exact === 'returning@example.com' ? [{ id: 'SQ-ADA' }] : [] });
  if (p === '/v2/locations') return reply({ locations: [{ id: 'L1', name: 'Atlanta GA', status: 'ACTIVE', type: 'PHYSICAL' }] });
  if (p === '/v2/catalog/list') return reply({ objects: [{ type: 'ITEM', id: 'I', present_at_all_locations: true, item_data: { name: 'Tie', ecom_visibility: 'VISIBLE', variations: [{ id: 'V', item_variation_data: { name: 'Regular', price_money: { amount: 4500, currency: 'USD' }, track_inventory: false } }] } }] });
  if (p === '/v2/inventory/counts/batch-retrieve') return reply({ counts: [] });
  if (p === '/v2/online-checkout/payment-links') return reply({ payment_link: { id: 'PL', url: 'https://square.link/u/x', order_id: `O${squareCalls.length}` } });
  if (p === '/v2/orders/batch-retrieve') return reply({ orders: [] });
  return { ok: false, status: 404, json: async () => ({}) };
});

const pushed = [];
notifyMod.usePush(async (m) => (pushed.push(...m), { sent: m.length, failed: 0 }));

// --- Apple: our own signing key standing in for Apple's ---------------------------------------
const { privateKey, publicKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
const jwk = { ...publicKey.export({ format: 'jwk' }), kid: 'test-kid', alg: 'RS256', use: 'sig' };
apple.useFetch(async () => ({ ok: true, json: async () => ({ keys: [jwk] }) }));
const appleToken = (claims, key = privateKey) => {
  const h = Buffer.from(JSON.stringify({ alg: 'RS256', kid: 'test-kid' })).toString('base64url');
  const p = Buffer.from(JSON.stringify({ iss: 'https://appleid.apple.com', aud: 'com.nyonicouture.fit', exp: Math.floor(Date.now() / 1000) + 600, ...claims })).toString('base64url');
  return `${h}.${p}.${crypto.sign('RSA-SHA256', Buffer.from(`${h}.${p}`), key).toString('base64url')}`;
};

// --- Helpers -------------------------------------------------------------------------------------
await new Promise((r) => server.listen(0, r));
const base = `http://127.0.0.1:${server.address().port}`;
const call = async (method, p, body, headers = {}) => {
  const res = await fetch(base + p, { method, headers: { 'content-type': 'application/json', ...headers }, body: body ? JSON.stringify(body) : undefined });
  return { status: res.status, body: await res.json().catch(() => null) };
};
const PHONE_A = 'aaaaaaaa-1111-4222-8333-444444444444';
const PHONE_B = 'bbbbbbbb-1111-4222-8333-444444444444';
const signInByEmail = async (email, phone) => {
  await call('POST', '/v1/auth/email/start', { email });
  const code = mail.filter((m) => m.to === email).at(-1).code;
  return call('POST', '/v1/auth/email/verify', { email, code, installId: phone });
};
const bearer = (t) => ({ authorization: `Bearer ${t}` });
test.after(() => server.close());

test('a sign-in code is emailed through WordPress, and only valid addresses get one', async () => {
  assert.equal((await call('POST', '/v1/auth/email/start', { email: 'not an email' })).status, 400);
  const r = await call('POST', '/v1/auth/email/start', { email: 'New.Person@Example.com' });
  assert.equal(r.status, 200);
  assert.equal(mail.at(-1).to, 'new.person@example.com');
  assert.match(mail.at(-1).code, /^\d{6}$/);
});

test('wrong codes are refused, and five wrong tries burn the code', async () => {
  const email = 'guess@example.com';
  await call('POST', '/v1/auth/email/start', { email });
  const real = mail.at(-1).code;
  const wrong = real === '000000' ? '111111' : '000000';
  assert.equal((await call('POST', '/v1/auth/email/verify', { email, code: wrong })).body.reason, 'wrong_code');
  for (let i = 0; i < 4; i++) await call('POST', '/v1/auth/email/verify', { email, code: wrong });
  assert.equal((await call('POST', '/v1/auth/email/verify', { email, code: real })).body.reason, 'too_many_attempts');
  assert.equal((await call('POST', '/v1/auth/email/verify', { email, code: real })).body.reason, 'expired');
});

test('a new email creates a WordPress customer and signs in', async () => {
  await call('POST', '/v1/devices', { installId: PHONE_A, token: 'ExponentPushToken[phone-a-token-123]', platform: 'ios', prefs: { orders: true } });
  const before = wooCalls.filter((c) => c.method === 'POST').length;
  const r = await signInByEmail('new.person@example.com', PHONE_A);
  assert.equal(r.status, 200);
  assert.equal(r.body.isNew, true);
  assert.ok(r.body.token.length > 30);
  assert.equal(wooCalls.filter((c) => c.method === 'POST').length, before + 1);
  assert.equal(Object.values(customers).find((c) => c.email === 'new.person@example.com').role, 'customer');
  assert.equal(db.getDevice(PHONE_A).accountId, db.accountByIdentity('email:new.person@example.com').id);

  const again = await signInByEmail('new.person@example.com', PHONE_A);
  assert.equal(again.body.isNew, false);
  assert.equal(wooCalls.filter((c) => c.method === 'POST').length, before + 1, 'no second WordPress account');
});

test('an existing website customer is found, not duplicated, and linked to their Square record', async () => {
  const posts = wooCalls.filter((c) => c.method === 'POST').length;
  const r = await signInByEmail('returning@example.com', PHONE_B);
  assert.equal(r.body.isNew, false);
  assert.equal(r.body.account.firstName, 'Ada');
  assert.equal(wooCalls.filter((c) => c.method === 'POST').length, posts);
  assert.deepEqual(db.accountByIdentity('email:returning@example.com').squareCustomerIds, ['SQ-ADA']);
});

test('measurements and designs are backed up to the WordPress account', async () => {
  const { body } = await signInByEmail('returning@example.com', PHONE_B);
  const profile = { version: 1, updatedAt: 123, units: 'imperial', profile: { heightCm: 180 }, designs: [{ id: 'd1', name: 'Wedding' }] };
  assert.equal((await call('POST', '/v1/account/profile', { profile }, bearer(body.token))).status, 200);
  assert.deepEqual(JSON.parse(customers[7].meta_data.find((m) => m.key === 'nyoni_app_profile').value), profile);
  const me = await call('GET', '/v1/account', null, bearer(body.token));
  assert.deepEqual(me.body.profile, profile);
  const fresh = await signInByEmail('returning@example.com', PHONE_A);
  assert.deepEqual(fresh.body.profile, profile, 'a new phone gets the backup at sign-in');
  assert.equal((await call('POST', '/v1/account/profile', { profile: 'x'.repeat(10) }, bearer(body.token))).status, 400);
  assert.equal((await call('GET', '/v1/account', null, bearer('not-a-real-token-at-all-xxxxx'))).status, 401);
});

test('signed-in checkout fills in the email, and orders follow the account to other phones', async () => {
  const { body } = await signInByEmail('returning@example.com', PHONE_A);
  const r = await call('POST', '/v1/shop/checkout', { installId: PHONE_A, variationId: 'V', locationId: 'L1' }, bearer(body.token));
  assert.equal(r.status, 200);
  const req = squareCalls.filter((c) => c.p === '/v2/online-checkout/payment-links').at(-1).body;
  assert.deepEqual(req.pre_populated_data, { buyer_email: 'returning@example.com' });
  const onB = await call('GET', '/v1/shop/orders', null, { 'x-install-id': PHONE_B, ...bearer((await signInByEmail('returning@example.com', PHONE_B)).body.token) });
  assert.equal(onB.body.orders.length, 1);
  const signedOut = await call('GET', '/v1/shop/orders', null, { 'x-install-id': PHONE_B });
  assert.equal(signedOut.body.orders.length, 0, 'without signing in, a phone sees only its own orders');
});

test('invoices for a Square customer reach phones signed in to the linked account', async () => {
  await call('POST', '/v1/devices', { installId: PHONE_B, token: 'ExponentPushToken[phone-b-token-456]', platform: 'ios', prefs: { orders: true } });
  pushed.length = 0;
  const raw = JSON.stringify({ event_id: 'inv-1', type: 'invoice.published', data: { object: { invoice: { invoice_number: '42', primary_recipient: { customer_id: 'SQ-ADA' } } } } });
  const sig = crypto.createHmac('sha256', 'bridge-secret').update(raw).digest('base64');
  await (await fetch(base + '/v1/square/events', { method: 'POST', headers: { 'x-nyoni-signature': sig }, body: raw })).json();
  assert.deepEqual(pushed.map((m) => m.to).sort(), ['ExponentPushToken[phone-a-token-123]', 'ExponentPushToken[phone-b-token-456]']);
});

test('Sign in with Apple checks the token and remembers the Apple ID', async () => {
  const bad = await call('POST', '/v1/auth/apple', { identityToken: appleToken({ sub: 'apple-1', email: 'apple@example.com', aud: 'com.someone.else' }) });
  assert.equal(bad.body.reason, 'bad_token');
  const other = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 }).privateKey;
  assert.equal((await call('POST', '/v1/auth/apple', { identityToken: appleToken({ sub: 'apple-1', email: 'apple@example.com' }, other) })).body.reason, 'bad_token');
  assert.equal((await call('POST', '/v1/auth/apple', { identityToken: appleToken({ sub: 'apple-1', email: 'apple@example.com', exp: 1 }) })).body.reason, 'bad_token');

  const first = await call('POST', '/v1/auth/apple', { identityToken: appleToken({ sub: 'apple-1', email: 'apple@example.com' }), firstName: 'Kwame' });
  assert.equal(first.status, 200);
  assert.equal(first.body.isNew, true);
  assert.equal(first.body.account.firstName, 'Kwame');
  // Apple leaves the email out after the first time.
  const later = await call('POST', '/v1/auth/apple', { identityToken: appleToken({ sub: 'apple-1' }) });
  assert.equal(later.status, 200);
  assert.equal(later.body.account.email, 'apple@example.com');
  assert.equal((await call('POST', '/v1/auth/apple', { identityToken: appleToken({ sub: 'apple-unknown' }) })).body.reason, 'no_email');
});

test('signing out ends the session', async () => {
  const { body } = await signInByEmail('new.person@example.com', PHONE_A);
  assert.equal((await call('POST', '/v1/auth/sign-out', {}, bearer(body.token))).status, 200);
  assert.equal((await call('GET', '/v1/account', null, bearer(body.token))).status, 401);
});

test('deleting an account removes the WordPress customer and the server records, but never a staff account', async () => {
  const staff = await signInByEmail('staff@example.com', PHONE_B);
  assert.equal(staff.body.account.canDelete, false);
  assert.equal((await call('DELETE', '/v1/account', null, bearer(staff.body.token))).status, 403);
  assert.ok(customers[9], 'staff account untouched');

  const { body } = await signInByEmail('returning@example.com', PHONE_B);
  assert.equal(body.account.canDelete, true);
  assert.equal((await call('DELETE', '/v1/account', null, bearer(body.token))).status, 200);
  assert.equal(customers[7], undefined);
  assert.equal(db.accountByIdentity('email:returning@example.com'), null);
  assert.equal((await call('GET', '/v1/account', null, bearer(body.token))).status, 401);
  assert.equal(db.getDevice(PHONE_B).accountId, undefined);
});

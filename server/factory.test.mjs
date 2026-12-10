import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fac-'));
Object.assign(process.env, { MX_GAP_MS: '0', STATE_FILE: path.join(dir, 'state.json'), MX_APP_ID: 'app', MX_APP_SECRET: 'secret', MX_BASE_URL: 'https://factory.test/v3' });
const factory = await import('./factory.mjs');

const calls = [];
let logins = 0;
let expireNext = false;
let busy = 0;
factory.useFetch(async (url, opts) => {
  const u = new URL(url);
  calls.push({ path: u.pathname, query: Object.fromEntries(u.searchParams), auth: opts.headers?.authorization, body: opts.body ? JSON.parse(opts.body) : null });
  const reply = (d, status = 200) => ({ ok: status < 400, status, json: async () => d });
  if (u.pathname === '/v3/api/Oauth/token') {
    const b = JSON.parse(opts.body);
    if (b.appSecret !== 'secret' || b.appld !== 'app') return reply({ isError: true, code: '-1', message: 'bad' });
    logins++;
    return reply({ token: `Bearer t${logins}`, expired: 1380, isError: false, code: '1', message: 'OK' });
  }
  if (u.pathname === '/v3/api/getBody' && busy-- > 0) return reply({ isError: true, code: '429', message: 'Repeat request' });
  if (expireNext) {
    expireNext = false;
    return reply({}, 401);
  }
  const ok = (d) => reply({ ...d, isError: false, code: '1', message: 'OK' });
  switch (u.pathname) {
    case '/v3/api/getBasicData': return ok({ unitlist: [{ value: 1, label: 'cm' }] });
    case '/v3/api/getProduct': return ok({ productList: [{ value: 3, label: '2 piece suit', partProductList: [{ value: 1, label: 'Jacket' }, { value: 2, label: 'Pants' }] }, { value: 4, label: 'Shirt', partProductList: [] }] });
    case '/v3/api/getStyleNumber': return ok({ list: [{ value: 7, label: 'Formal jacket', productValue: 1, groupValue: 1, styleValue: 1 }, { value: 9, label: 'Formal pants', productValue: 2, groupValue: 1, styleValue: 1 }, { value: 11, label: 'Shirt', productValue: 4, groupValue: 1, styleValue: 1 }, { value: 12, label: 'Ladies jacket', productValue: 1, groupValue: 2, styleValue: 1 }] });
    case '/v3/api/getDesigns': return ok({ list: [] });
    case '/v3/api/getEmbroiderys': return reply({ isError: true, code: '435', message: 'no embroidery' });
    default: return ok({ list: [] });
  }
});

test('logs in once, sends GET values in the address, and renews an expired token', async () => {
  await factory.call('GET', '/api/getMaterial', { styleNumberValue: 7, materialType: 1 });
  const c = calls.at(-1);
  assert.deepEqual(c.query, { styleNumberValue: '7', materialType: '1' });
  assert.equal(c.auth, 'Bearer t1');
  assert.equal(c.body, null);
  await factory.call('GET', '/api/getBasicData');
  assert.equal(logins, 1, 'token reused');
  expireNext = true;
  await factory.call('GET', '/api/getBasicData');
  assert.equal(logins, 2, 'logged in again after a 401');
  await assert.rejects(factory.call('GET', '/api/getEmbroiderys'), /no embroidery/);
  busy = 2;
  await factory.call('GET', '/api/getBody', { styleNumberValue: 7 });
  assert.equal(calls.filter((c) => c.path === '/v3/api/getBody').length, 3, 'waited and retried after "Repeat request"');
});

test('sync copies the catalog for the products we sell, men\'s formal only', async () => {
  calls.length = 0;
  const r = await factory.syncCatalog();
  assert.equal(r.styleCodes, 2, 'jacket and pants of the 2-piece; not the shirt or the ladies jacket');
  const asked = calls.filter((c) => c.path === '/v3/api/getDesigns').map((c) => c.query);
  assert.deepEqual(asked, [{ StyleNumberID: '7', productValue: '1', groupValue: '1', styleValue: '1' }, { StyleNumberID: '9', productValue: '2', groupValue: '1', styleValue: '1' }]);
  assert.deepEqual(r.failed.map((f) => f.name), ['embroidery.7', 'embroidery.9'], 'a failing list is recorded, not fatal');
  assert.equal(factory.readRaw('products').productList.length, 2);
  assert.ok(factory.listRaw().some((f) => f.name === 'materials.7'));
  assert.equal(factory.readRaw('../state'), null, 'no paths outside the folder');
});

test('the fabric shortlist follows factory stock and serves only its own images', async () => {
  const catalog = await import('./catalog.mjs');
  catalog.reset();
  const before = catalog.fabrics();
  assert.equal(before.length, 33);
  assert.equal(before[0].kind, 'Solid');
  assert.equal(before.at(-1).kind, 'Velvet');
  assert.ok(before.every((f) => f.available), 'no sync with these fabrics yet: trust the shortlist');
  // A sync that shows navy solid nearly gone and charcoal solid as a factory-purchase fabric.
  fs.mkdirSync(path.join(dir, 'factory', 'raw'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'factory', 'raw', 'materials.7.json'), JSON.stringify({ fabric: { fabricList: [
    { materialValue: 5189, quantity: 2.1, isPurchasing: false },
    { materialValue: 5216, quantity: 90, isPurchasing: true },
    { materialValue: 5208, quantity: 90, isPurchasing: false },
  ] } }));
  catalog.reset();
  const after = Object.fromEntries(catalog.fabrics().map((f) => [f.id, f.available]));
  assert.deepEqual([after['5189'], after['5216'], after['5208']], [false, false, true]);
  assert.match(catalog.fabricById('5208').photo, /^\/v1\/catalog\/image\?f=photos\/5208\.jpg$/);
  assert.ok(catalog.image('photos/sm/5208.jpg').length > 10000);
  assert.equal(catalog.image('../fabrics.json'), null);
  assert.equal(catalog.image('photos/../../index.mjs'), null);
});

test('option drawings are served, other paths are not', async () => {
  const catalog = await import('./catalog.mjs');
  assert.ok(catalog.image('options/lapel-peak.jpg').length > 1000);
  assert.ok(catalog.image('options/closure-double.jpg').length > 1000);
  const options = JSON.parse(fs.readFileSync(new URL('./catalog/options.json', import.meta.url), 'utf8'));
  for (const f of Object.values(options).flatMap((g) => Object.values(g).map((v) => v.image))) assert.ok(catalog.image(f)?.length > 500, f);
  assert.equal(catalog.image('options/../pricing.json'), null);
  assert.equal(catalog.image('options/LAPEL-peak.jpg'), null);
  assert.ok(catalog.image('label/nyoni.jpg').length > 5000, 'the brand label artwork');
  assert.equal(catalog.image('label/other.jpg'), null);
});

test('buttons, linings and thread colours are served from the trims catalog', async () => {
  const catalog = await import('./catalog.mjs');
  const trims = JSON.parse(fs.readFileSync(new URL('./catalog/trims.json', import.meta.url), 'utf8'));
  assert.equal(trims.buttons.length, 15);
  for (const t of [...trims.buttons, ...trims.linings, ...trims.threads]) assert.ok(catalog.image(t.image)?.length > 500, t.image);
  assert.ok(trims.buttons.every((b) => b.factory.typeValue === 3) && trims.linings.every((l) => l.factory.typeValue === 2));
  assert.equal(catalog.image('trims/buttons/../../fabrics.json'), null);
});

test('factory pictures come through our server, factory addresses only', async () => {
  const catalog = await import('./catalog.mjs');
  assert.equal(await catalog.remoteImage('https://evil.example/x.png'), null);
  assert.equal(await catalog.remoteImage('https://www.mx-mtm.com/../etc/passwd'), null);
  assert.equal(await catalog.remoteImage('https://www.mx-mtm.com/API_Upload/Images/2024/x.svg'), null);
});

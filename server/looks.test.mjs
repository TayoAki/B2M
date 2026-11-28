import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'looks-'));
Object.assign(process.env, { STATE_FILE: path.join(dir, 'state.json'), OPENROUTER_API_KEY: 'k', LOOKS_PER_HOUR: '2' });
const looks = await import('./looks.mjs');
const { server } = await import('./index.mjs');
await new Promise((r) => server.listen(0, r));
const base = `http://127.0.0.1:${server.address().port}`;
test.after(() => server.close());

const asked = [];
const fakeJpeg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 9, 9, 9]);
looks.useFetch(async (url, opts) => {
  asked.push(JSON.parse(opts.body));
  return { ok: true, json: async () => ({ choices: [{ message: { images: [{ image_url: { url: `data:image/jpeg;base64,${fakeJpeg.toString('base64')}` } }] } }] }) };
});

test('each garment allows only sensible looks, house look first', () => {
  const suit = looks.looksFor('suit');
  assert.equal(suit.length, 42);
  assert.equal(suit[0], 'two-notch-flap-novest');
  assert.ok(suit.includes('double-peak-flap-vest'));
  assert.ok(!suit.includes('double-shawl-flap-novest'), 'no double-breasted shawl');
  assert.equal(looks.looksFor('tuxedo').length, 8);
  assert.ok(looks.looksFor('tuxedo').every((k) => k.includes('-jetted-')));
  assert.deepEqual(looks.looksFor('dinner'), ['one-shawl-jetted-novest', 'one-peak-jetted-novest', 'double-peak-jetted-novest']);
  assert.match(looks.editPrompt('suit', 'double-peak-patch-vest'), /double-breasted with six buttons.*peak lapels and patch hip pockets.*matching waistcoat.*exactly 6/);
  assert.match(looks.editPrompt('tuxedo', 'one-shawl-jetted-novest'), /satin facing/);
});

test('the house look is the fabric photo; others are made once, then served from disk', async () => {
  const house = await fetch(`${base}/v1/catalog/look?fabric=5189&look=two-notch-flap-novest`);
  assert.equal(house.status, 200);
  assert.ok((await house.arrayBuffer()).byteLength > 50000);
  assert.equal(asked.length, 0);

  const made = await fetch(`${base}/v1/catalog/look?fabric=5189&look=double-peak-flap-novest`);
  assert.equal(made.status, 200);
  assert.deepEqual(Buffer.from(await made.arrayBuffer()), fakeJpeg);
  assert.equal(asked.length, 1);
  assert.equal(asked[0].messages[0].content[1].type, 'image_url', 'edits the house photo');
  assert.match(asked[0].messages[0].content[1].image_url.url, /^data:image\/jpeg;base64,/);
  await fetch(`${base}/v1/catalog/look?fabric=5189&look=double-peak-flap-novest`);
  assert.equal(asked.length, 1, 'second time comes from disk');

  assert.equal((await fetch(`${base}/v1/catalog/look?fabric=5189&look=double-shawl-flap-novest`)).status, 404, 'not an allowed look');
  assert.equal((await fetch(`${base}/v1/catalog/look?fabric=3871&look=two-notch-flap-novest`)).status, 404, 'velvet has no 2-button notch');
  await fetch(`${base}/v1/catalog/look?fabric=5189&look=one-peak-flap-novest`);
  assert.equal((await fetch(`${base}/v1/catalog/look?fabric=5189&look=three-notch-flap-novest`)).status, 429, 'hourly cap on new photos');
});

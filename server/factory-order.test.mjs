import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

process.env.STATE_FILE = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'ord-')), 'state.json');
const { buildOrder, lengths } = await import('./factory-order.mjs');

const profile = {
  heightCm: 178,
  weightKg: 78,
  fit: 'slim',
  source: 'scan',
  measurements: { chest: 100, waist: 86, hips: 98, shoulders: 46, sleeve: 63, neck: 40, inseam: 80 },
  lengths: { backLength: 77, outseam: 107 },
  posture: { shoulders: 'sloped', stance: 'forward', stomach: 'flat', head: 'forward', seat: 'prominent' },
  observations: ['Shoulders look moderately sloped.'],
};
const design = {
  fabric: { id: '5189', look: 'suit' },
  closure: 'double', lapel: 'peak', pockets: 'jetted', vents: 'side', front: 'single', leg: 'slim', hem: 'cuffed', waistband: 'adjusters',
  vest: true, lining: 'full', buttons: 'dark', monogram: 'KM',
  buttonId: '2616', liningId: '4541', threadId: '9612', lapelWidth: 'wide', ticket: 'flap', sleeveButtons: 'five', cuffs: 'working', kissing: true,
  monogramColor: 1211, monogramFont: 1659, monogramPosition: 1215,
};

test('a design becomes a factory order with every choice by id', () => {
  const { order, problems, notes } = buildOrder({ design, profile, customer: 'Kofi Mensah' });
  assert.deepEqual(problems, []);
  assert.equal(order.clName, 'Kofi Mensah');
  assert.equal(order.orderDetail.productValue, 7, 'three-piece');
  const [jacket, trousers, vest] = order.orderDetail.productDetails;
  assert.deepEqual([jacket.parProductValue, trousers.parProductValue, vest.parProductValue], [1, 2, 5]);
  assert.deepEqual([jacket.styleNumberValue, trousers.styleNumberValue, vest.styleNumberValue], [7, 23, 20]);
  assert.equal(jacket.sizeStyleValue, 3, 'slim fit');
  const sz = (d, id) => d.sizeInfos.find((s) => s.sizeDisplayID === id)?.netSize;
  assert.equal(sz(jacket, 1116), 77, 'back length');
  assert.equal(sz(jacket, 1106), 100, 'chest');
  assert.equal(sz(jacket, 1111), 63);
  assert.equal(sz(jacket, 1112), 63, 'both sleeves');
  assert.equal(sz(trousers, 1152), 107, 'outseam');
  assert.equal(sz(trousers, 1150), 86);
  assert.ok(sz(vest, 1185) > 55 && sz(vest, 1185) < 62, 'waistcoat length from the jacket length');
  assert.deepEqual(jacket.materials, [{ typeValue: 1, materialValue: 5189 }, { typeValue: 2, materialValue: 4541 }, { typeValue: 3, materialValue: 2616 }]);
  const o = (d, id) => d.orderOptions.find((x) => x.id === id);
  assert.equal(o(jacket, 1183).optionID, 2464, 'double-breasted');
  assert.equal(o(jacket, 1184).optionID, 2435, 'peak lapel');
  assert.equal(o(jacket, 1194).optionID > 0, true, 'kissing');
  assert.deepEqual(o(jacket, 1100), { id: 1100, optionID: 1229, cOptionID: 9612 }, 'burgundy buttonhole thread');
  assert.equal(o(trousers, 1251).optionID, 2953, 'single pleat');
  assert.ok(jacket.specialBodyList.some((b) => b.bodyValue === 1289 && b.optionValue === 2302), 'sloping shoulders');
  assert.ok(jacket.specialBodyList.some((b) => b.bodyValue === 10 && b.optionValue === 16), 'forward stance');
  assert.ok(jacket.specialBodyList.some((b) => b.bodyValue === 16), 'forward head');
  assert.deepEqual(trousers.specialBodyList, []);
  assert.deepEqual(jacket.monograms.map((m) => [m.content, m.colorID, m.fontID, m.optionID]), [['KM', 1211, 1659, 1215]]);
  assert.deepEqual(trousers.monograms, []);
  assert.ok(notes.some((n) => /seat/.test(n)) && notes.some((n) => /leg: slim/.test(n)));
  assert.match(jacket.requirement.map((r) => r.requirements).join(' '), /sloped/);
});

test('it refuses what the factory cannot make, and says why', () => {
  assert.match(buildOrder({ design, profile: { ...profile, source: 'estimate' } }).problems.join(), /estimate/);
  assert.match(buildOrder({ design: { ...design, fabric: null }, profile }).problems.join(), /no factory fabric/);
  assert.match(buildOrder({ design, profile: { ...profile, measurements: null } }).problems.join(), /No measurements/);
});

test('lengths fall back to height when the scan did not measure them, and say so', () => {
  const l = lengths({ heightCm: 180, measurements: { inseam: 81 } });
  assert.deepEqual([l.backLength, l.outseam, l.measured], [79.2, 108.9, false]);
  const { notes } = buildOrder({ design: { ...design, vest: false }, profile: { ...profile, lengths: null } });
  assert.ok(notes.some((n) => /estimated from height/.test(n)));
});

test('choices from "All factory options" go into the order by id; unknown ids are dropped', () => {
  const all = JSON.parse(fs.readFileSync(new URL('./catalog/factory-options.json', import.meta.url), 'utf8'));
  const shoulder = all.garments.jacket.groups.flatMap((g) => g.items).find((i) => /^Shoulder$/i.test(i.name));
  const roped = shoulder.choices.find((c) => /roped/i.test(c.name));
  const sidePocket = all.garments.trousers.groups.flatMap((g) => g.items).find((i) => /side pocket/i.test(i.name));
  const slanted = sidePocket.choices.find((c) => /^slanted pocket$/i.test(c.name));
  const { order } = buildOrder({ design: { ...design, extras: { jacket: { [shoulder.id]: roped.id, 99999: 1 }, trousers: { [sidePocket.id]: slanted.id, [sidePocket.id + 1]: 424242 } } }, profile });
  const [jacket, trousers] = order.orderDetail.productDetails;
  assert.equal(jacket.orderOptions.find((o) => o.id === shoulder.id)?.optionID, roped.id);
  assert.equal(trousers.orderOptions.find((o) => o.id === sidePocket.id)?.optionID, slanted.id);
  assert.equal(jacket.orderOptions.some((o) => o.id === 99999), false);
  assert.equal(trousers.orderOptions.some((o) => o.optionID === 424242), false);
});

test('the Nyoni brand label: a written instruction with the artwork until the factory registers it, then by id', () => {
  process.env.PUBLIC_URL = 'https://api.test';
  delete process.env.FACTORY_BRAND_MARK_ID;
  let { order, notes } = buildOrder({ design, profile, customer: 'A' });
  let [jacket, trousers] = order.orderDetail.productDetails;
  assert.equal(jacket.tradeMark, undefined);
  const said = jacket.requirement.map((r) => r.requirements).join(' ');
  assert.match(said, /Nyoni woven label/);
  assert.match(said, /https:\/\/api\.test\/v1\/catalog\/image\?f=label\/nyoni\.jpg/);
  assert.ok(notes.some((n) => /not registered/.test(n)));
  process.env.FACTORY_BRAND_MARK_ID = '5521';
  ({ order, notes } = buildOrder({ design, profile, customer: 'A' }));
  [jacket, trousers] = order.orderDetail.productDetails;
  assert.deepEqual(jacket.tradeMark, [{ id: 1733, markID: 5521 }]);
  assert.equal(trousers.tradeMark, undefined, 'label goes in the jacket');
  assert.ok(!jacket.requirement.some((r) => /woven label/.test(r.requirements)));
  delete process.env.FACTORY_BRAND_MARK_ID;
});

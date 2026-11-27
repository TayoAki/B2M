import test from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs';

process.env.GEOMETRY_URL = 'http://geometry.test';
process.env.TAILOR_CODE = 'tailor-123';
process.env.CALIBRATION_TOKEN = 'secret-token';
process.env.CALIBRATION_FILE = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'cal-')), 'calibration.jsonl');
const { combine, scan } = await import('./scan.mjs');
const cal = await import('./calibration.mjs');

const ai = { chest: 100, waist: 86, hips: 98, shoulders: 46, sleeve: 63, neck: 39, inseam: 80 };
const geo = { chest: 96, waist: 84, hips: 97, shoulders: 45, sleeve: 61, neck: 40, inseam: 78 };
const aiReply = { choices: [{ message: { content: JSON.stringify({ usable: true, measurements: ai, observations: ['x'], confidence: 'medium' }) } }] };
const respond = (status, body) => async () => ({ ok: status < 300, status, json: async () => body });
const input = { front: 'f', side: 's', heightCm: 180, weightKg: 80 };

test('combine follows the per-measurement geometry weights', () => {
  assert.deepEqual(combine(ai, geo, Object.fromEntries(Object.keys(ai).map((k) => [k, 0]))), { measurements: ai, method: 'ai' });
  assert.equal(combine(ai, geo, Object.fromEntries(Object.keys(ai).map((k) => [k, 1]))).method, 'geometry');
  const half = combine(ai, geo, { chest: 0.5 });
  assert.equal(half.measurements.chest, 98);
  assert.equal(half.measurements.waist, 86);
  assert.equal(half.method, 'combined');
  assert.equal(combine(ai, null, { chest: 1 }).method, 'ai');
});

test('scan keeps both readings and shows the AI numbers until calibrated', async () => {
  const r = await scan(input, { fetch: respond(200, aiReply), geometryFetch: respond(200, { ok: true, measurements: geo, raw: geo, calibration: 'default', quality: {} }) });
  assert.equal(r.ok, true);
  assert.equal(r.method, 'ai');
  assert.deepEqual(r.measurements, ai);
  assert.deepEqual(r.raw.geometry.measurements, geo);
});

test('a framing problem found by geometry asks for a retake', async () => {
  const r = await scan(input, { fetch: respond(200, aiReply), geometryFetch: respond(422, { ok: false, reason: 'unusable_photos', issue: 'arms_too_close' }) });
  assert.equal(r.ok, false);
  assert.equal(r.issue, 'arms_too_close');
  assert.match(r.message, /arms out/);
});

test('the scan still works when the geometry service is down', async () => {
  const r = await scan(input, { fetch: respond(200, aiReply), geometryFetch: async () => { throw new Error('down'); } });
  assert.equal(r.ok, true);
  assert.equal(r.raw.geometry, null);
});

const record = { tape: { chest: 101, waist: 88, inseam: 79 }, heightCm: 180, weightKg: 80, fit: 'regular', consent: true, method: 'ai', shown: ai, raw: { ai, geometry: { measurements: geo, uncalibrated: geo, calibration: 'default' }, config: 'v1' }, bestJacket: '40r', bestTrouserWaist: 34 };

test('tailor records are validated and stored without anything extra', () => {
  const r = cal.cleanRecord({ ...record, name: 'should be dropped' });
  assert.equal(r.bestJacket, '40R');
  assert.equal('name' in r, false);
  assert.throws(() => cal.cleanRecord({ ...record, consent: false }));
  assert.throws(() => cal.cleanRecord({ ...record, tape: { chest: 101 } }));
  assert.throws(() => cal.cleanRecord({ ...record, tape: { chest: 900, waist: 88, inseam: 79 } }));
  assert.throws(() => cal.cleanRecord({ ...record, bestJacket: 'huge' }));
  cal.saveRecord(r);
  cal.saveRecord(cal.cleanRecord(record));
  assert.equal(cal.readRecords().trim().split('\n').length, 2);
});

test('tailor code and export token are checked', () => {
  assert.equal(cal.tailorCodeOk('tailor-123'), true);
  assert.equal(cal.tailorCodeOk('wrong'), false);
  assert.equal(cal.exportTokenOk('Bearer secret-token'), true);
  assert.equal(cal.exportTokenOk('secret-token'), false);
});

test('health says whether scans can work', async () => {
  const { scanConfigured } = await import('./scan.mjs');
  const before = process.env.LLM_API_KEY;
  delete process.env.LLM_API_KEY;
  delete process.env.OPENROUTER_API_KEY;
  assert.equal(scanConfigured(), false);
  process.env.OPENROUTER_API_KEY = 'k';
  assert.equal(scanConfigured(), true);
  delete process.env.OPENROUTER_API_KEY;
  if (before) process.env.LLM_API_KEY = before;
});

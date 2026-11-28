import test from 'node:test';
import assert from 'node:assert/strict';
import { makeBackup, mergeBackup } from './backup.ts';

const profile = (updatedAt, chest) => ({ heightCm: 180, weightKg: 80, fit: 'regular', measurements: chest ? { chest } : null, source: 'scan', observations: [], updatedAt, lastScan: { secret: true } });
const design = (id, updatedAt, extra = {}) => ({ id, name: id, updatedAt, ...extra });

test('the backup leaves out photos and raw scan readings', () => {
  const b = makeBackup('metric', profile(5, 100), [design('a', 9, { photo: 'file:///x.png', photoKey: 'k' })]);
  assert.equal('lastScan' in b.profile, false);
  assert.equal('photo' in b.designs[0], false);
  assert.equal(b.updatedAt, 9);
});

test('newer measurements win, from either side', () => {
  const local = { units: 'imperial', profile: profile(10, 100), designs: [] };
  const older = makeBackup('metric', profile(5, 90), []);
  assert.equal(mergeBackup(local, older).profile.measurements.chest, 100);
  assert.equal(mergeBackup(local, older).units, 'imperial');
  const newer = makeBackup('metric', profile(20, 104), []);
  const m = mergeBackup(local, newer);
  assert.equal(m.profile.measurements.chest, 104);
  assert.equal(m.units, 'metric');
  assert.equal(m.profile.lastScan, null, 'a scan record from another phone is not kept');
});

test('a phone with no sizes takes the account backup', () => {
  const empty = { units: 'imperial', profile: profile(null, null), designs: [] };
  assert.equal(mergeBackup(empty, makeBackup('imperial', profile(3, 98), [])).profile.measurements.chest, 98);
});

test('designs from both sides are kept, the newer edit wins, and local photos survive', () => {
  const local = { units: 'imperial', profile: profile(1, 100), designs: [design('a', 5, { name: 'old', photo: 'p', photoKey: 'k' }), design('b', 7)] };
  const remote = makeBackup('imperial', profile(1, 100), [design('a', 8, { name: 'renamed' }), design('c', 2)]);
  const m = mergeBackup(local, remote);
  assert.deepEqual(m.designs.map((d) => d.id), ['a', 'b', 'c']);
  const a = m.designs.find((d) => d.id === 'a');
  assert.equal(a.name, 'renamed');
  assert.equal(a.photo, 'p');
  assert.deepEqual(mergeBackup(local, null), { ...local, saved: [] });
});

test('saved items from both phones are kept', () => {
  const local = { units: 'imperial', profile: profile(5, 100), designs: [], saved: ['A', 'B'] };
  const remote = makeBackup('imperial', profile(1, 100), [], ['B', 'C']);
  assert.deepEqual(mergeBackup(local, remote).saved, ['A', 'B', 'C']);
});

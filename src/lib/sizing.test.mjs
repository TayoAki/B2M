// Run with: npm test  (Node strips the TypeScript types on import)
import test from 'node:test';
import assert from 'node:assert/strict';
import { suitSize, dropAdvice, jacketLengthFor, inToCm } from './sizing.ts';
import { estimateFromBasics, blendScan } from './estimate.ts';

const m = (chest, waist) => ({
  chest: inToCm(chest), waist: inToCm(waist), hips: inToCm(40),
  shoulders: inToCm(18), sleeve: inToCm(25), neck: inToCm(15.5), inseam: inToCm(32),
});

test('jacket size follows chest and height', () => {
  const s = suitSize(m(40, 34), 178, 'regular');
  assert.equal(s.jacketLabel, '40R');
  assert.equal(s.trouserLabel, '34 × 32');
  assert.equal(s.drop, 6);
  assert.equal(s.eu, 50);
  assert.equal(dropAdvice(s).tone, 'good');
});

test('fit preference breaks ties between sizes', () => {
  assert.equal(suitSize(m(41, 34), 178, 'slim').jacketChest, 40);
  assert.equal(suitSize(m(41, 34), 178, 'relaxed').jacketChest, 42);
});

test('athletic and fuller builds are told to buy separates', () => {
  assert.equal(dropAdvice(suitSize(m(44, 34), 180, 'regular')).tone, 'warn');
  assert.equal(dropAdvice(suitSize(m(42, 40), 180, 'regular')).tone, 'warn');
});

test('jacket length bands', () => {
  assert.equal(jacketLengthFor(165), 'S');
  assert.equal(jacketLengthFor(178), 'R');
  assert.equal(jacketLengthFor(188), 'L');
  assert.equal(jacketLengthFor(196), 'XL');
});

test('estimate is plausible and blend stays near it', () => {
  const e = estimateFromBasics(178, 78);
  const s = suitSize(e, 178, 'regular');
  assert.ok(s.jacketChest >= 38 && s.jacketChest <= 42, s.jacketLabel);
  assert.ok(s.trouserWaist >= 32 && s.trouserWaist <= 36);
  const wild = { ...e, chest: 300, waist: 10 };
  const b = blendScan(wild, 178, 78);
  assert.ok(b.chest < e.chest * 1.12 && b.waist > e.waist * 0.88);
});

test('a whole-inch chest is not tipped down by floating point', () => {
  const s = suitSize({ ...m(40, 34), chest: inToCm(41) }, 178, 'regular');
  assert.equal(s.jacketChest, 42);
  assert.equal(suitSize({ ...m(40, 34), chest: inToCm(39) }, 178, 'regular').jacketChest, 40);
});

test('between sizes: near the line, both sizes; clearly inside one, just that one', () => {
  const at = (inches) => suitSize({ ...m(40, 34), chest: inToCm(inches) }, 178, 'regular');
  assert.deepEqual([at(45.2).jacketLabel, at(45.2).jacketAlt], ['46R', '44R']);
  assert.deepEqual([at(44.7).jacketLabel, at(44.7).jacketAlt], ['44R', '46R']);
  assert.equal(at(44).jacketAlt, null);
  assert.deepEqual([at(43.2).jacketLabel, at(43.2).jacketAlt], ['44R', '42R']);
  assert.equal(at(42.1).jacketAlt, null);
});

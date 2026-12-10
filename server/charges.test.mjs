import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { quote, shippingFee } from './charges.mjs';

const table = JSON.parse(fs.readFileSync(new URL('./catalog/charges.json', import.meta.url), 'utf8'));
const SUIT = 129500;

test('pickup: the store’s own tax, no shipping', () => {
  const q = quote(table, SUIT, { type: 'pickup', store: 'Atlanta GA' });
  assert.deepEqual([q.shipping, q.taxRate, q.tax, q.total, q.problem], [0, 8.9, 11526, 141026, null]);
  assert.equal(quote(table, SUIT, { type: 'pickup', store: 'Charlotte NC' }).tax, 9389);
});

test('shipping: fee by zone; tax only where Nyoni collects it, on the suit and the shipping', () => {
  const ga = quote(table, SUIT, { type: 'ship', state: 'ga', zip: '30303' });
  assert.deepEqual([ga.shipping, ga.taxRate, ga.tax, ga.total], [2500, 7.4, Math.round((SUIT + 2500) * 0.074), SUIT + 2500 + Math.round((SUIT + 2500) * 0.074)]);
  const tx = quote(table, SUIT, { type: 'ship', state: 'TX' });
  assert.deepEqual([tx.shipping, tx.tax, tx.total], [3500, 0, SUIT + 3500]);
  assert.match(tx.taxLabel, /none collected/);
  assert.equal(shippingFee(table, 'HI'), 7500);
});

test('it says what is missing', () => {
  assert.match(quote(table, SUIT, null).problem, /pickup or shipping/);
  assert.match(quote(table, SUIT, { type: 'ship', state: 'ZZ' }).problem, /state/);
  assert.match(quote(table, SUIT, { type: 'ship', state: 'GA', zip: '123' }).problem, /ZIP/);
  assert.equal(quote(table, SUIT, { type: 'ship', state: 'GA', zip: '123' }).total, SUIT);
});

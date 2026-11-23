import { test } from 'node:test';
import assert from 'node:assert/strict';
import { formatWeight, isMassUnit, roundTo, StockStatus, toKg } from '../src/index.ts';

test('toKg converts every supported unit', () => {
  assert.equal(toKg(2, 'kg'), 2);
  assert.equal(toKg(500, 'g'), 0.5);
  assert.equal(roundTo(toKg(1, 'lb'), 6), 0.453592);
  assert.equal(roundTo(toKg(16, 'oz'), 6), 0.453592);
});

test('toKg rejects unknown units', () => {
  // @ts-expect-error deliberately wrong unit
  assert.throws(() => toKg(1, 'stone'), RangeError);
});

test('isMassUnit narrows strings', () => {
  assert.equal(isMassUnit('lb'), true);
  assert.equal(isMassUnit('ton'), false);
});

test('formatWeight renders kilograms with two decimals by default', () => {
  assert.equal(formatWeight(12.5), '12.50 kg');
  assert.equal(formatWeight(0.4536, 3), '0.454 kg');
});

test('roundTo rounds to the requested decimals', () => {
  assert.equal(roundTo(1.23456, 2), 1.23);
  assert.equal(roundTo(1.235, 1), 1.2);
});

test('StockStatus values are stable strings', () => {
  assert.deepEqual(Object.values(StockStatus), ['IN_STOCK', 'BACKORDERED']);
});

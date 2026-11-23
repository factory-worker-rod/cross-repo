import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildPriceList, toCsv } from '../src/price-list.ts';

const items = [
  { sku: 'BRKT-200', name: 'Steel bracket, 200 mm', weightKg: 0.68, unitPriceCents: 1450 },
  { sku: 'NUT-M8', name: 'Hex nut M8', weightKg: 0.005, unitPriceCents: 6 },
];

test('buildPriceList sorts by price and labels weight', () => {
  const lines = buildPriceList(items);
  assert.deepEqual(lines.map((l) => l.sku), ['NUT-M8', 'BRKT-200']);
  assert.equal(lines[1].label, 'Steel bracket, 200 mm (0.68 kg)');
  assert.equal(lines[1].price, '14.50');
});

test('toCsv quotes fields that contain commas', () => {
  const csv = toCsv(buildPriceList(items));
  assert.equal(csv.split('\n')[2], 'BRKT-200,"Steel bracket, 200 mm (0.68 kg)",14.50');
});

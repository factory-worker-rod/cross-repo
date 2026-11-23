import { test } from 'node:test';
import assert from 'node:assert/strict';
import { renderStockReport } from '../src/report.ts';

test('renderStockReport adds unit and total weight', () => {
  const csv = renderStockReport([{ sku: 'BRKT-200', qty: 40 }], { 'BRKT-200': 0.68 });
  assert.equal(csv, 'sku,qty,unit_weight,total_kg\nBRKT-200,40,0.680 kg,27.2');
});

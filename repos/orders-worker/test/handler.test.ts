import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { PGlite } from '@electric-sql/pglite';
import { openDb } from '../src/db.ts';
import { processOrder } from '../src/handler.ts';
import { parseOrderMessage } from '../src/message.ts';

async function stockedDb(): Promise<PGlite> {
  const db = await openDb();
  await db.exec(`
    insert into items (sku, name, weight_value, weight_unit, qty_on_hand) values
      ('BOLT-M8', 'Hex bolt M8 x 40', 12, 'g', 100),
      ('BRKT-200', 'Steel bracket 200 mm', 1.5, 'lb', 5);
  `);
  return db;
}

test('processOrder reserves each line and totals weight in kg', async () => {
  const db = await stockedDb();
  const result = await processOrder(db, {
    id: 'ORD-1001',
    lines: [
      { sku: 'BOLT-M8', qty: 10, weight: 12, unit: 'g' },
      { sku: 'BRKT-200', qty: 2, weight: 1.5, unit: 'lb' },
    ],
  });
  assert.equal(result.orderId, 'ORD-1001');
  assert.equal(result.reservationIds.length, 2);
  assert.equal(result.shippingWeightKg, 1.481);
});

test('processOrder rolls back every line when one is short', async () => {
  const db = await stockedDb();
  await assert.rejects(
    processOrder(db, {
      id: 'ORD-1002',
      lines: [
        { sku: 'BOLT-M8', qty: 10, weight: 12, unit: 'g' },
        { sku: 'BRKT-200', qty: 6, weight: 1.5, unit: 'lb' },
      ],
    }),
    /insufficient stock/,
  );
  const { rows } = await db.query<{ n: number }>('select count(*)::integer as n from reservations');
  assert.equal(rows[0].n, 0);
});

test('parseOrderMessage validates lines', () => {
  const order = parseOrderMessage('{"id":"ORD-7","lines":[{"sku":"BOLT-M8","qty":1,"weight":12,"unit":"g"}]}');
  assert.equal(order.lines[0].sku, 'BOLT-M8');
  assert.throws(() => parseOrderMessage('{"id":"ORD-8","lines":[]}'), /at least one line/);
  assert.throws(() => parseOrderMessage('{"id":"ORD-9","lines":[{"sku":"X","qty":1,"weight":1,"unit":"stone"}]}'), /bad weight/);
});

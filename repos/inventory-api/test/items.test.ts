import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openDb } from '../src/db.ts';
import { seedDemoData } from '../src/dev-seed.ts';
import { getItem, getLegacyStock } from '../src/items.ts';
import { InsufficientStockError, reserve } from '../src/reservations.ts';

async function seeded() {
  const db = await openDb();
  await seedDemoData(db);
  return db;
}

test('getItem converts weight to kg and derives status', async () => {
  const db = await seeded();
  const bracket = await getItem(db, 'BRKT-200');
  assert.ok(bracket);
  assert.equal(bracket.weightKg.toFixed(3), '0.680');
  assert.equal(bracket.status, 'IN_STOCK');
  const plate = await getItem(db, 'PLATE-A4');
  assert.equal(plate?.status, 'BACKORDERED');
});

test('getItem returns null for unknown SKUs', async () => {
  const db = await seeded();
  assert.equal(await getItem(db, 'NOPE'), null);
});

test('getLegacyStock returns the pre-v1 shape', async () => {
  const db = await seeded();
  assert.deepEqual(await getLegacyStock(db, 'NUT-M8'), { sku: 'NUT-M8', qty: 800 });
});

test('reserve lowers available stock', async () => {
  const db = await seeded();
  const id = await reserve(db, 'BRKT-200', 15);
  assert.equal(typeof id, 'number');
  const item = await getItem(db, 'BRKT-200');
  assert.equal(item?.available, 25);
  assert.equal(item?.reserved, 15);
});

test('reserve raises InsufficientStockError when stock is short', async () => {
  const db = await seeded();
  await assert.rejects(reserve(db, 'PLATE-A4', 1), InsufficientStockError);
});

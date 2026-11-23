import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PGlite } from '@electric-sql/pglite';
import { apply, listMigrations } from '../src/apply.ts';

async function freshDb(): Promise<PGlite> {
  const db = new PGlite();
  await apply(db);
  await db.exec(`
    insert into items (sku, name, weight_value, weight_unit, qty_on_hand) values
      ('BOLT-M8', 'Hex bolt M8 x 40', 12, 'g', 10),
      ('PLATE-A4', 'Mounting plate', 2.2, 'kg', 0);
  `);
  return db;
}

test('migrations are applied in order', async () => {
  const db = new PGlite();
  assert.deepEqual(await apply(db), listMigrations());
});

test('stock_level reports on hand, reserved and available', async () => {
  const db = await freshDb();
  const { rows } = await db.query('select * from stock_level($1)', ['BOLT-M8']);
  assert.deepEqual(rows, [{ sku: 'BOLT-M8', on_hand: 10, reserved: 0, available: 10 }]);
});

test('reserve_stock reserves and returns an id', async () => {
  const db = await freshDb();
  const { rows } = await db.query<{ id: number }>('select reserve_stock($1, $2) as id', ['BOLT-M8', 4]);
  assert.equal(typeof rows[0].id, 'number');
  const level = await db.query<{ available: number }>('select available from stock_level($1)', ['BOLT-M8']);
  assert.equal(level.rows[0].available, 6);
});

test('reserve_stock refuses to over-reserve', async () => {
  const db = await freshDb();
  await assert.rejects(db.query('select reserve_stock($1, $2)', ['BOLT-M8', 11]), /insufficient stock/);
});

test('reserve_stock rejects unknown SKUs', async () => {
  const db = await freshDb();
  await assert.rejects(db.query('select reserve_stock($1, $2)', ['NOPE', 1]), /unknown sku/);
});

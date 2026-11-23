// Contract test: runs the real inventory-api from its sibling checkout
// (INVENTORY_API_DIR, default ../inventory-api) on a random port.
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { fetchLegacyStock } from '../src/client.ts';
import { quarterEndSnapshot } from '../src/quarterly.ts';

const API_DIR = resolve(process.env.INVENTORY_API_DIR ?? fileURLToPath(new URL('../../inventory-api', import.meta.url)));
const load = (file: string) => import(pathToFileURL(join(API_DIR, file)).href);

let server: Server;
let base: string;

before(async () => {
  const [{ openDb }, { seedDemoData }, { createServer }] = await Promise.all([
    load('src/db.ts'),
    load('src/dev-seed.ts'),
    load('src/server.ts'),
  ]);
  const db = await openDb();
  await seedDemoData(db);
  server = createServer(db);
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

after(() => new Promise<void>((done) => server.close(() => done())));

test('daily report: fetchLegacyStock reads available stock', async () => {
  assert.deepEqual(await fetchLegacyStock(base, 'BOLT-M8'), { sku: 'BOLT-M8', qty: 500 });
});

test('quarter-end: quarterEndSnapshot returns one row per SKU', async () => {
  const rows = await quarterEndSnapshot(base, ['NUT-M8', 'PLATE-A4']);
  assert.deepEqual(rows, [
    { sku: 'NUT-M8', qty: 800 },
    { sku: 'PLATE-A4', qty: 0 },
  ]);
});

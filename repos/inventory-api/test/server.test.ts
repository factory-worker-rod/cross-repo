import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';
import type { Server } from 'node:http';
import { openDb } from '../src/db.ts';
import { seedDemoData } from '../src/dev-seed.ts';
import { createServer } from '../src/server.ts';

let server: Server;
let base: string;

before(async () => {
  const db = await openDb();
  await seedDemoData(db);
  server = createServer(db);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

after(() => new Promise<void>((resolve) => server.close(() => resolve())));

test('GET /v1/items/:sku', async () => {
  const res = await fetch(`${base}/v1/items/BOLT-M8`);
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.equal(body.sku, 'BOLT-M8');
  assert.equal(body.weightKg, 0.012);
});

test('GET /v1/items/:sku/legacy-stock', async () => {
  const res = await fetch(`${base}/v1/items/BOLT-M8/legacy-stock`);
  assert.equal(res.status, 200);
  assert.deepEqual(await res.json(), { sku: 'BOLT-M8', qty: 500 });
});

test('POST /v1/items/:sku/reservations', async () => {
  const res = await fetch(`${base}/v1/items/NUT-M8/reservations`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ qty: 3 }),
  });
  assert.equal(res.status, 201);
  assert.equal(typeof (await res.json()).reservationId, 'number');
});

test('POST reservations returns 409 when stock is short', async () => {
  const res = await fetch(`${base}/v1/items/PLATE-A4/reservations`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ qty: 1 }),
  });
  assert.equal(res.status, 409);
});

test('unknown routes return 404', async () => {
  const res = await fetch(`${base}/v2/things`);
  assert.equal(res.status, 404);
});

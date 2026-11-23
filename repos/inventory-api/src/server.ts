import { createServer as createHttpServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import type { PGlite } from '@electric-sql/pglite';
import { PORT } from './config.ts';
import { getItem, getLegacyStock } from './items.ts';
import { InsufficientStockError, reserve } from './reservations.ts';

// Public routes. See README.md for the contract.
const ITEM = /^\/v1\/items\/([^/]+)$/;
const LEGACY_STOCK = /^\/v1\/items\/([^/]+)\/legacy-stock$/;
const RESERVATIONS = /^\/v1\/items\/([^/]+)\/reservations$/;

function send(res: ServerResponse, status: number, body: unknown): void {
  res.writeHead(status, { 'content-type': 'application/json' });
  res.end(JSON.stringify(body));
}

async function readJson(req: IncomingMessage): Promise<Record<string, unknown>> {
  const chunks: Buffer[] = [];
  for await (const chunk of req) chunks.push(chunk as Buffer);
  return chunks.length ? JSON.parse(Buffer.concat(chunks).toString('utf8')) : {};
}

export function createServer(db: PGlite): Server {
  return createHttpServer(async (req, res) => {
    const path = new URL(req.url ?? '/', 'http://localhost').pathname;
    try {
      if (req.method === 'GET' && path === '/healthz') return send(res, 200, { ok: true });

      let match = path.match(ITEM);
      if (req.method === 'GET' && match) {
        const item = await getItem(db, decodeURIComponent(match[1]));
        return item ? send(res, 200, item) : send(res, 404, { error: 'not found' });
      }

      match = path.match(LEGACY_STOCK);
      if (req.method === 'GET' && match) {
        const stock = await getLegacyStock(db, decodeURIComponent(match[1]));
        return stock ? send(res, 200, stock) : send(res, 404, { error: 'not found' });
      }

      match = path.match(RESERVATIONS);
      if (req.method === 'POST' && match) {
        const body = await readJson(req);
        const qty = Number(body.qty);
        if (!Number.isInteger(qty) || qty <= 0) return send(res, 400, { error: 'qty must be a positive integer' });
        const reservationId = await reserve(db, decodeURIComponent(match[1]), qty);
        return send(res, 201, { reservationId });
      }

      send(res, 404, { error: 'not found' });
    } catch (err) {
      if (err instanceof InsufficientStockError) return send(res, 409, { error: err.message });
      send(res, 500, { error: err instanceof Error ? err.message : String(err) });
    }
  });
}

if (import.meta.main) {
  const { openDb } = await import('./db.ts');
  const { seedDemoData } = await import('./dev-seed.ts');
  const db = await openDb();
  await seedDemoData(db);
  createServer(db).listen(PORT, () => console.log(`inventory-api listening on :${PORT}`));
}

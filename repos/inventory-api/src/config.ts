import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

// inventory-db is its own repo, checked out next to this one in dev and CI.
export const INVENTORY_DB_DIR = resolve(
  process.env.INVENTORY_DB_DIR ?? fileURLToPath(new URL('../../inventory-db', import.meta.url)),
);

export const PORT = Number(process.env.PORT ?? 8080);

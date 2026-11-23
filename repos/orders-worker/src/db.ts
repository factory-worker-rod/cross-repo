import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { PGlite } from '@electric-sql/pglite';
import { INVENTORY_DB_DIR } from './config.ts';

/** In-process Postgres with the inventory-db migrations applied (dev and tests). */
export async function openDb(): Promise<PGlite> {
  const { apply } = await import(pathToFileURL(join(INVENTORY_DB_DIR, 'src/apply.ts')).href);
  const db = new PGlite();
  await apply(db);
  return db;
}

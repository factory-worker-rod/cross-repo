import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

/** Anything that can run a multi-statement SQL string (PGlite, a pg client wrapper). */
export interface SqlExecutor {
  exec(sql: string): Promise<unknown>;
}

export const MIGRATIONS_DIR = fileURLToPath(new URL('../migrations/', import.meta.url));

export function listMigrations(dir: string = MIGRATIONS_DIR): string[] {
  return readdirSync(dir)
    .filter((file) => file.endsWith('.sql'))
    .sort();
}

/** Apply every migration, in file-name order, to an empty database. */
export async function apply(db: SqlExecutor, dir: string = MIGRATIONS_DIR): Promise<string[]> {
  const applied: string[] = [];
  for (const file of listMigrations(dir)) {
    await db.exec(readFileSync(join(dir, file), 'utf8'));
    applied.push(file);
  }
  return applied;
}

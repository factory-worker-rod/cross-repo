import type { PGlite } from '@electric-sql/pglite';

export class InsufficientStockError extends Error {}

/** Reserve stock through the database's reserve_stock function. */
export async function reserve(db: PGlite, sku: string, qty: number): Promise<number> {
  try {
    const { rows } = await db.query<{ id: number }>('select reserve_stock($1, $2) as id', [sku, qty]);
    return rows[0].id;
  } catch (err) {
    if (err instanceof Error && /insufficient stock/.test(err.message)) {
      throw new InsufficientStockError(err.message);
    }
    throw err;
  }
}

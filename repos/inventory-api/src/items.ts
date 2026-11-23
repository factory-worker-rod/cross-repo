import type { PGlite } from '@electric-sql/pglite';
import { StockStatus, toKg, type MassUnit } from '@acme/units';

export interface Item {
  sku: string;
  name: string;
  weightKg: number;
  onHand: number;
  reserved: number;
  available: number;
  status: StockStatus;
}

interface ItemRow {
  sku: string;
  name: string;
  weight_value: string | number;
  weight_unit: MassUnit;
  on_hand: number;
  reserved: number;
  available: number;
}

export async function getItem(db: PGlite, sku: string): Promise<Item | null> {
  const { rows } = await db.query<ItemRow>(
    `select i.sku, i.name, i.weight_value, i.weight_unit, s.on_hand, s.reserved, s.available
       from items i
       cross join lateral stock_level(i.sku) s
      where i.sku = $1`,
    [sku],
  );
  const row = rows[0];
  if (!row) return null;
  return {
    sku: row.sku,
    name: row.name,
    weightKg: toKg(Number(row.weight_value), row.weight_unit),
    onHand: row.on_hand,
    reserved: row.reserved,
    available: row.available,
    status: row.available > 0 ? StockStatus.IN_STOCK : StockStatus.BACKORDERED,
  };
}

/** Pre-v1 stock shape, kept for old clients: `{ sku, qty }` where qty is available stock. */
export async function getLegacyStock(db: PGlite, sku: string): Promise<{ sku: string; qty: number } | null> {
  const { rows } = await db.query<{ sku: string; available: number }>(
    'select sku, available from stock_level($1)',
    [sku],
  );
  return rows[0] ? { sku: rows[0].sku, qty: rows[0].available } : null;
}

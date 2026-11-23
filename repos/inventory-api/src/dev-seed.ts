import type { PGlite } from '@electric-sql/pglite';

/** Demo catalogue for local runs and for client contract tests. */
export const DEMO_ITEMS = [
  { sku: 'BOLT-M8', name: 'Hex bolt M8 x 40', weight: 12, unit: 'g', onHand: 500 },
  { sku: 'NUT-M8', name: 'Hex nut M8', weight: 5, unit: 'g', onHand: 800 },
  { sku: 'BRKT-200', name: 'Steel bracket 200 mm', weight: 1.5, unit: 'lb', onHand: 40 },
  { sku: 'PLATE-A4', name: 'Mounting plate', weight: 2.2, unit: 'kg', onHand: 0 },
];

export async function seedDemoData(db: PGlite): Promise<void> {
  for (const item of DEMO_ITEMS) {
    await db.query(
      'insert into items (sku, name, weight_value, weight_unit, qty_on_hand) values ($1, $2, $3, $4, $5)',
      [item.sku, item.name, item.weight, item.unit, item.onHand],
    );
  }
}

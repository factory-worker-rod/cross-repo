import { formatWeight, roundTo } from '@acme/units';
import type { StockRow } from './client.ts';

/** CSV with per-unit weight and total weight on hand. `weightsKg` maps SKU to unit weight in kg. */
export function renderStockReport(rows: StockRow[], weightsKg: Record<string, number>): string {
  const lines = rows.map((row) => {
    const unitKg = weightsKg[row.sku] ?? 0;
    return [row.sku, row.qty, formatWeight(unitKg, 3), roundTo(unitKg * row.qty, 2)].join(',');
  });
  return ['sku,qty,unit_weight,total_kg', ...lines].join('\n');
}

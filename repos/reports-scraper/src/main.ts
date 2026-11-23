import { readFileSync } from 'node:fs';
import { fetchLegacyStock } from './client.ts';
import { INVENTORY_API_URL } from './endpoints.ts';
import { quarterEndSnapshot } from './quarterly.ts';
import { renderStockReport } from './report.ts';

const readJson = (name: string) => JSON.parse(readFileSync(new URL(`../config/${name}`, import.meta.url), 'utf8'));
const skus: string[] = readJson('skus.json');
const weightsKg: Record<string, number> = readJson('item-weights.json');

// Daily run by default; finance triggers `--quarter-end` four times a year.
const rows = process.argv.includes('--quarter-end')
  ? await quarterEndSnapshot(INVENTORY_API_URL, skus)
  : await Promise.all(skus.map((sku) => fetchLegacyStock(INVENTORY_API_URL, sku)));

console.log(renderStockReport(rows, weightsKg));

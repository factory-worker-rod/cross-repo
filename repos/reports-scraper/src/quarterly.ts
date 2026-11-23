import type { StockRow } from './client.ts';

// Quarter-end exports pull one snapshot view per item. Views are named the way
// finance asked for them; each maps to a path segment on the item resource.
const SNAPSHOT_VIEWS = {
  stock: ['legacy', 'stock'],
} as const;

type SnapshotView = keyof typeof SNAPSHOT_VIEWS;

function snapshotUrl(baseUrl: string, sku: string, view: SnapshotView): string {
  const segments = ['v1', 'items', encodeURIComponent(sku), SNAPSHOT_VIEWS[view].join('-')];
  return `${baseUrl.replace(/\/$/, '')}/${segments.join('/')}`;
}

/** Quarter-end snapshot: one stock row per SKU, fetched sequentially to stay gentle on the API. */
export async function quarterEndSnapshot(baseUrl: string, skus: string[]): Promise<StockRow[]> {
  const rows: StockRow[] = [];
  for (const sku of skus) {
    const res = await fetch(snapshotUrl(baseUrl, sku, 'stock'));
    if (!res.ok) throw new Error(`snapshot failed for ${sku}: ${res.status}`);
    rows.push((await res.json()) as StockRow);
  }
  return rows;
}

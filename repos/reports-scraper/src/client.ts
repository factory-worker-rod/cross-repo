import { LEGACY_STOCK_PATH } from './endpoints.ts';

export interface StockRow {
  sku: string;
  qty: number;
}

/** Daily report source: available stock per SKU. */
export async function fetchLegacyStock(baseUrl: string, sku: string): Promise<StockRow> {
  const url = new URL(LEGACY_STOCK_PATH.replace(':sku', encodeURIComponent(sku)), baseUrl);
  const res = await fetch(url);
  if (!res.ok) throw new Error(`stock request failed: ${res.status} ${url.pathname}`);
  return (await res.json()) as StockRow;
}

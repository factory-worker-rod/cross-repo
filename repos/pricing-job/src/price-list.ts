import { formatWeight } from '@acme/units';

export interface CatalogItem {
  sku: string;
  name: string;
  weightKg: number;
  unitPriceCents: number;
}

export interface PriceLine {
  sku: string;
  label: string;
  price: string;
}

/** One price-list line per catalogue item, cheapest first. */
export function buildPriceList(items: CatalogItem[]): PriceLine[] {
  return [...items]
    .sort((a, b) => a.unitPriceCents - b.unitPriceCents)
    .map((item) => ({
      sku: item.sku,
      label: `${item.name} (${formatWeight(item.weightKg)})`,
      price: (item.unitPriceCents / 100).toFixed(2),
    }));
}

export function toCsv(lines: PriceLine[]): string {
  const escape = (value: string) => (/[",]/.test(value) ? `"${value.replaceAll('"', '""')}"` : value);
  return ['sku,label,price', ...lines.map((l) => [l.sku, l.label, l.price].map(escape).join(','))].join('\n');
}

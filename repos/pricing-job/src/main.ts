import { readFileSync } from 'node:fs';
import { buildPriceList, toCsv, type CatalogItem } from './price-list.ts';

// Catalogue export arrives with weights already in kg.
const catalog: CatalogItem[] = JSON.parse(readFileSync(new URL('../data/catalog.json', import.meta.url), 'utf8'));
console.log(toCsv(buildPriceList(catalog)));

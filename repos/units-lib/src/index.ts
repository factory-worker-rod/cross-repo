/**
 * @acme/units: weight helpers shared by Acme inventory services.
 *
 * Everything exported from this file is public API. See CHANGELOG.md for
 * the compatibility policy (semver; breaking changes only in a major).
 */

export type MassUnit = 'kg' | 'g' | 'lb' | 'oz';

const KG_PER_UNIT: Record<MassUnit, number> = {
  kg: 1,
  g: 0.001,
  lb: 0.45359237,
  oz: 0.028349523125,
};

export function isMassUnit(value: string): value is MassUnit {
  return Object.hasOwn(KG_PER_UNIT, value);
}

/** Convert a weight expressed in `unit` to kilograms. */
export function toKg(value: number, unit: MassUnit): number {
  if (!isMassUnit(unit)) throw new RangeError(`Unknown mass unit: ${unit}`);
  return value * KG_PER_UNIT[unit];
}

/** Round to a fixed number of decimals (half away from zero for positives). */
export function roundTo(value: number, decimals = 2): number {
  const factor = 10 ** decimals;
  return Math.round(value * factor) / factor;
}

/** Format kilograms for labels and reports, e.g. "12.50 kg". */
export function formatWeight(kg: number, decimals = 2): string {
  return `${kg.toFixed(decimals)} kg`;
}

/** Stock status values shared by every service that reports availability. */
export const StockStatus = {
  IN_STOCK: 'IN_STOCK',
  BACKORDERED: 'BACKORDERED',
} as const;

export type StockStatus = (typeof StockStatus)[keyof typeof StockStatus];

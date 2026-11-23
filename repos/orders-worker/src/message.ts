import { isMassUnit, type MassUnit } from '@acme/units';

export interface OrderLine {
  sku: string;
  qty: number;
  weight: number;
  unit: MassUnit;
}

export interface Order {
  id: string;
  lines: OrderLine[];
}

/** Validate one message from the orders queue. */
export function parseOrderMessage(raw: string): Order {
  const data = JSON.parse(raw);
  if (typeof data.id !== 'string' || !Array.isArray(data.lines) || data.lines.length === 0) {
    throw new Error('order message needs an id and at least one line');
  }
  for (const line of data.lines) {
    if (typeof line.sku !== 'string' || !Number.isInteger(line.qty) || line.qty <= 0) {
      throw new Error(`bad order line in ${data.id}`);
    }
    if (typeof line.weight !== 'number' || !isMassUnit(line.unit)) {
      throw new Error(`bad weight on ${line.sku} in ${data.id}`);
    }
  }
  return data as Order;
}

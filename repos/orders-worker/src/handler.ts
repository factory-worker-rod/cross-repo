import type { PGlite } from '@electric-sql/pglite';
import { roundTo, toKg } from '@acme/units';
import type { Order } from './message.ts';

export interface OrderResult {
  orderId: string;
  shippingWeightKg: number;
  reservationIds: number[];
}

/** Reserve every line of an order in one transaction and total its shipping weight. */
export async function processOrder(db: PGlite, order: Order): Promise<OrderResult> {
  let totalKg = 0;
  const reservationIds: number[] = [];
  await db.transaction(async (tx) => {
    for (const line of order.lines) {
      totalKg += toKg(line.weight, line.unit) * line.qty;
      const { rows } = await tx.query<{ id: number }>('select reserve_stock($1, $2) as id', [line.sku, line.qty]);
      reservationIds.push(rows[0].id);
    }
  });
  return { orderId: order.id, shippingWeightKg: roundTo(totalKg, 3), reservationIds };
}

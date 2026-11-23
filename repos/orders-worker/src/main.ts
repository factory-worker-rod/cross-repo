import { createInterface } from 'node:readline';
import { openDb } from './db.ts';
import { processOrder } from './handler.ts';
import { parseOrderMessage } from './message.ts';

// Local runner: reads one order message (JSON) per line on stdin.
// In production the same handler is driven by the orders queue consumer.
const db = await openDb();
for await (const line of createInterface({ input: process.stdin })) {
  if (!line.trim()) continue;
  try {
    console.log(JSON.stringify(await processOrder(db, parseOrderMessage(line))));
  } catch (err) {
    console.error(JSON.stringify({ error: err instanceof Error ? err.message : String(err) }));
  }
}

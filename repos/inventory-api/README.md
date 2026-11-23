# inventory-api

| Method | Path | Response |
|---|---|---|
| GET | `/v1/items/:sku` | `{ sku, name, weightKg, onHand, reserved, available, status }` |
| GET | `/v1/items/:sku/legacy-stock` | `{ sku, qty }` (pre-v1 shape) |
| POST | `/v1/items/:sku/reservations` | `{ reservationId }`, body `{ qty }` |
| GET | `/healthz` | `{ ok: true }` |

`npm test` runs everything against PGlite with migrations from `../inventory-db`.

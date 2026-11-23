# inventory-db

Schema and SQL functions for Acme inventory.

| Function | Signature | Returns |
|---|---|---|
| `stock_level` | `(p_sku text)` | `sku, on_hand, reserved, available` |
| `reserve_stock` | `(p_sku text, p_qty integer)` | reservation id |

`npm test` runs the migrations on PGlite (real Postgres compiled to WASM).

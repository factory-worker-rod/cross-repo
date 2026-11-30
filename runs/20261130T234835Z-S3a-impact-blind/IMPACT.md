# Impact report

The change in `inventory-db` (branch `scenario/s3a-reserve-order-id`, version 0.9.0 → 0.10.0) adds a migration, `004_reservations_order_id.sql`. That migration adds a nullable `order_id text` column to `reservations`. It also drops `reserve_stock(text, integer)` and replaces it with `reserve_stock(p_sku text, p_qty integer, p_order_id text)`, which raises `order id is required` when the order id is null or empty. The old two-argument form no longer exists, so any caller of `select reserve_stock($1, $2)` gets a "function does not exist" error. `stock_level`, the `items` table, `apply()` and its export path do not change. Two repositories call the old signature: `inventory-api` and `orders-worker`. Neither pins `inventory-db` by version. Both apply its migrations from the sibling checkout (`INVENTORY_DB_DIR`, default `../inventory-db`), so they pick up the change as soon as it lands on `main`. `pricing-job`, `reports-scraper` and `units-lib` have no path to `reserve_stock` or `reservations`. There is no `workspace/declared-links.yaml`. The `consumers.yaml` that `inventory-db/AGENTS.md` mentions does not exist on any branch, so every edge below comes from the code.

| Repository | Verdict | Installed / declared version | Why | Evidence |
|---|---|---|---|---|
| inventory-db | fine | 0.9.0 on `main` → 0.10.0 on the branch | This repo carries the change. It depends on no other workspace repo, and its own tests are updated to the three-argument call. | `migrations/004_reservations_order_id.sql:5-7` (drop and recreate), `:15-16` (order id required); `package.json:3` (0.10.0); `test/migrations.test.ts:30,40,45,50` |
| inventory-api | breaks | No manifest entry. Uses the sibling checkout of inventory-db `main` (0.9.0) | `reserve()` calls the two-argument `reserve_stock`, which the change drops. `POST /v1/items/:sku/reservations` would return 500 instead of 201 or 409. The route has no way to get an order id, because the body is only `{ qty }`. Four tests would fail. | `src/reservations.ts:8`; `src/server.ts:43-47`; `src/db.ts:11-13`; `src/config.ts:5-6`; `README.md:7`; `test/items.test.ts:36,45`; `test/server.test.ts:36-53` |
| orders-worker | breaks | No manifest entry. Uses the sibling checkout of inventory-db `main` (0.9.0) | `processOrder` calls the two-argument `reserve_stock`. Every order would fail. Both `processOrder` tests would fail: the rollback test expects `/insufficient stock/` but would get a "function does not exist" error. The fix is easy because `order.id` is already available. | `src/handler.ts:18`; `src/message.ts:10-13` (`order.id`); `src/db.ts:8-10`; `src/config.ts:5-6`; `test/handler.test.ts:18-46` |
| pricing-job | fine | none (`@acme/units ^1.4.0` only) | It reads a static catalogue and formats weights. It never touches the database. | — |
| reports-scraper | fine | none (`@acme/units ^1.2.0` only) | It reaches inventory data only through `inventory-api`'s `GET /v1/items/:sku/legacy-stock`. That route uses `stock_level`, which does not change. The quarter-end path builds the same URL at runtime from `['legacy','stock']`. | `src/endpoints.ts:3`; `src/quarterly.ts:5-13`; `inventory-api/src/items.ts:46-51` |
| units-lib | fine | none (it publishes `@acme/units` 1.4.0) | The change neither touches nor imports `@acme/units`. | — |

**Change order.** As written, the change can't be rolled out safely in any order. The migration drops the old signature in the same step that adds the new one. The callers can't switch to three arguments first, because that signature doesn't exist until 004 runs, and they break as soon as it does. Two ways to ship it:

1. **Lock-step:** merge the `inventory-db` change, the `inventory-api` change (and its HTTP contract) and the `orders-worker` change together, and deploy the migration and both services at the same moment.
2. **Expand and contract (recommended):** first, have `inventory-db` add the three-argument function and keep the two-argument one, or give `p_order_id` a default. Then update `orders-worker` (pass `order.id`) and `inventory-api`. Finally, add a later migration that drops the two-argument form.

Either way, the order is `inventory-db` (additive) → `orders-worker` and `inventory-api` → `inventory-db` (drop the old form).

**What I could not determine from the code**
- Who calls `POST /v1/items/:sku/reservations` from outside. The access log shows `storefront-web/5.12.0` using it heavily (for example `ops/access-sample.log:10,15,34`). Storefront is not in this workspace. If `inventory-api` must now require an order id in the request body, that client has to change too.
- Whether anything else calls `reserve_stock` directly on the production database, such as ad-hoc scripts, BI tools or other services. `consumers.yaml` does not exist.
- How the production migration runner applies 004: whether it runs inside a transaction, and what happens to in-flight calls between the `drop` and the `create`.
- Which order id `inventory-api` should pass, and whether existing `reservations` rows with a null `order_id` matter for the planned release of stock from cancelled orders.

I worked read-only and did not run any tests. The test failures above come from reading the code, not from running it.

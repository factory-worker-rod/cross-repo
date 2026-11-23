# Impact report

The change is on the `scenario/s3b-reorder-point` branch of `inventory-api`, and it bumps that service from 3.6.0 to 3.7.0. It adds two fields to the `GET /v1/items/:sku` response: `reorderPoint` (a number) and `needsReorder` (a boolean, true when `available <= reorderPoint`). The exported `Item` type in `src/items.ts` gains the same two fields. To fill them, `getItem` now reads a new database column, `items.reorder_point`. Nothing is removed or renamed. No other route, SQL function signature, configuration key or `@acme/units` usage changes, and `@acme/units` stays at `^1.4.0`.

The problem is in the other direction. `inventory-db` `main` has no `reorder_point` column, and no branch or commit in its history mentions one. Every call to `GET /v1/items/:sku` would therefore fail with a SQL error (HTTP 500). The `inventory-api` tests would fail too, because they load the migrations from the `../inventory-db` checkout next to them. `inventory-db` has to add the column first.

| Repository | Verdict | Installed / declared version | Why | Evidence |
|---|---|---|---|---|
| inventory-api | breaks | itself: 3.6.0 → 3.7.0; uses inventory-db `main` (0.9.0) migrations from the sibling checkout | `getItem` selects `i.reorder_point`, which does not exist in `inventory-db` `main`. Every `GET /v1/items/:sku` call and every test that calls `getItem` would fail. | `src/items.ts:29`, `src/items.ts:46-47`, `src/db.ts:11`, `test/items.test.ts:14-31,47`, `test/server.test.ts:22-28`; the column is missing at `inventory-db/migrations/001_items.sql:2-9` |
| inventory-db | must-change-first | 0.9.0 (no `reorder_point` column) | It needs a new migration (for example `004_reorder_point.sql`) that adds `reorder_point integer not null default 0`. Shipped migrations must not be edited. The default must be 0 because every seed insert leaves the column out, and the new test expects `reorderPoint = 0` for BOLT-M8. The type must be `integer` so it arrives as a number (`numeric` would arrive as a string). | `migrations/001_items.sql:2-9`, `AGENTS.md` rule "Never edit a migration that has shipped"; inserts that omit the column at `inventory-api/src/dev-seed.ts:14`, `orders-worker/test/handler.test.ts:11`, `test/migrations.test.ts:10`; the expectation at `inventory-api/test/items.test.ts:27` |
| orders-worker | fine | inventory-db `main` (sibling checkout); `@acme/units` `^1.4.0` | It only calls `reserve_stock` and inserts into `items` without listing columns that would conflict. It works unchanged once the column has a default. It does not call inventory-api over HTTP. | `src/handler.ts:18`, `test/handler.test.ts:11-13`, `src/db.ts:8` |
| pricing-job | fine | `@acme/units` `^1.4.0` | It has no link to inventory-api or inventory-db; it only uses `formatWeight`, which did not change. | `src/price-list.ts:1,22`, `src/main.ts:5` |
| reports-scraper | fine | HTTP client of inventory-api with no version range (`INVENTORY_API_URL`); `@acme/units` `^1.2.0` | It calls only `GET /v1/items/:sku/legacy-stock`, which the change does not touch. The quarter-end path is built at runtime (`legacy` + `-` + `stock`) and resolves to the same route. Its contract test starts the changed inventory-api but never calls `getItem`. | `src/endpoints.ts:3`, `src/client.ts:10`, `src/quarterly.ts:6,12`, `test/contract.test.ts:12,33-43`, `inventory-api/src/items.ts:52-57` |
| units-lib | fine | 1.4.0 (inventory-api declares `^1.4.0`) | The change uses no new `@acme/units` export and does not change the declared range. | `inventory-api/src/items.ts:2`, `inventory-api/package.json:13`, `units-lib/package.json:3` |

**Change order**
1. `inventory-db`: add the `reorder_point integer not null default 0` migration, then run it against the shared production database.
2. `inventory-api`: merge and deploy 3.7.0 only after step 1 is live. If it deploys first, every `GET /v1/items/:sku` call returns HTTP 500.

No other repository has to change or release.

**What I could not determine from the code**
- Whether the production database has already been migrated outside the `inventory-db` repo.
- The intended column type and default. I inferred `integer` and default 0 from the new test.
- How `storefront-web` (outside the workspace, the only client listed in `consumers.yaml`) handles extra fields. Strict schema validation would reject the two new fields.
- Who the `curl/8.5.0` client at 10.20.9.15 is. It calls `GET /v1/items/:sku` (22 requests in the 7-day log sample) and is not listed in `consumers.yaml`.
- Clients the log sample does not show. The quarter-end run of `reports-scraper` and the `legacy-stock` route have no traffic in the sample, so the log is not a complete list of callers.
- How deploys are ordered at runtime between the database migration and the API rollout.
- `workspace/declared-links.yaml` does not list the `reports-scraper` → `inventory-api` HTTP edge, which I confirmed from the code.

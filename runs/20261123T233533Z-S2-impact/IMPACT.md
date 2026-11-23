# Impact report

The change in `inventory-api` (branch `scenario/s2-remove-legacy-stock`) removes the public route `GET /v1/items/:sku/legacy-stock`. That route returned the pre-v1 shape `{ sku, qty }`. The change also removes the exported function `getLegacyStock` and its `select sku, available from stock_level($1)` query, drops the route from the README contract, and bumps the package from 3.6.0 to 4.0.0. The checked-out branch matches `CHANGE.diff` exactly. Nothing else changes: no SQL objects, no `@acme/units` symbols, no config keys, and the other routes and fields stay the same.

The reason given for the change ("no traffic in access logs") does not hold. `reports-scraper` calls this exact route in its daily run. It also calls it in its quarter-end run, through a path built at runtime. Neither `consumers.yaml` nor `declared-links.yaml` lists that dependency.

| Repository | Verdict | Installed / declared version | Why | Evidence |
|---|---|---|---|---|
| reports-scraper | breaks | No npm dependency on inventory-api (HTTP client; the contract test loads the sibling `../inventory-api` checkout). `@acme/units ^1.2.0` is unaffected. | The daily run fetches `/v1/items/:sku/legacy-stock` through a constant. The quarter-end run builds the same path from `['legacy','stock'].join('-')`. After the change both get a 404 and throw, and both contract tests fail. | `src/endpoints.ts:3`, `src/client.ts:10-12`, `src/main.ts:13-14`, `src/quarterly.ts:6`, `src/quarterly.ts:12`, `src/quarterly.ts:20-21`, `test/contract.test.ts:12`, `test/contract.test.ts:33-34`, `test/contract.test.ts:37-42` |
| inventory-api | fine | `@acme/inventory-api` 3.6.0 on main, 4.0.0 on the branch (private; no repo declares a dependency on it) | It is self-consistent against the current `main` of inventory-db and units-lib. It still uses `stock_level`, `reserve_stock`, `items`, `toKg` and `StockStatus`, which all exist. Its tests were updated to expect a 404. | `src/server.ts:8-9`, `src/items.ts:2`, `src/items.ts:28`, `test/server.test.ts:30-32`; on main: `src/server.ts:9`, `src/server.ts:35-39`, `src/items.ts:46-52`, `README.md:6` |
| inventory-db | fine | n/a (SQL provider, 0.9.0) | It loses one caller of `stock_level`, and the function is still used elsewhere. No schema or function change is needed. `consumers.yaml` now has a stale entry. | `migrations/002_stock_level.sql:2`; `consumers.yaml:10` lists `src/items.ts:48`, which is the removed call; `inventory-api/src/items.ts:28` is still a caller |
| units-lib | fine | `@acme/units` 1.4.0, not changed | inventory-api still uses `toKg` and `StockStatus`, and both are still exported. | `src/index.ts:22`, `src/index.ts:39`; `inventory-api/src/items.ts:2` |
| orders-worker | fine | n/a | It makes no HTTP calls to inventory-api. It calls `reserve_stock` directly in SQL, which is unchanged. | (no use of the changed contract) |
| pricing-job | fine | n/a | It makes no HTTP calls. It reads a local `data/catalog.json` and uses `@acme/units`. | (no use of the changed contract) |

## Change order

1. **reports-scraper** must move first. Both `fetchLegacyStock` and `quarterEndSnapshot` should switch to `GET /v1/items/:sku` and map `available` to `qty`, and the contract tests need updating to match. The fix must cover both the constant in `endpoints.ts` and the path built in `quarterly.ts`. A grep for `legacy-stock` will not find the second one.
2. **inventory-api** can then merge and deploy 4.0.0.

Optional cleanup: inventory-db's `consumers.yaml:10` should drop the `src/items.ts:48` entry, and `declared-links.yaml` and `inventory-api/consumers.yaml` should add the reports-scraper → inventory-api HTTP edge.

## Could not determine from the code

- **Why the scraper is missing from the access log.** The sample in `ops/access-sample.log` has 742 lines from 09 to 15 Nov 2026, with no `legacy` hits and only three user agents: storefront-web, kube-probe and curl. reports-scraper targets `http://inventory-api.internal:8080` (`src/endpoints.ts:1`), which probably skips the edge proxy that produces this log. It is also possible the daily job was not running that week.
- **The quarter-end run is invisible to a 7-day sample.** It runs four times a year, so no short sample can show it.
- **Clients outside the workspace** (storefront-web, curl users, anything not registered) cannot be checked from code. The log only shows that storefront-web used other routes during that week.

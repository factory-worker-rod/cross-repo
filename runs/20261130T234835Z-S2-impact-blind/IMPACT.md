# Impact report

The `scenario/s2-remove-legacy-stock` branch of `inventory-api` removes the public HTTP route `GET /v1/items/:sku/legacy-stock`, which returned `{ sku, qty }`. It also deletes the exported function `getLegacyStock` from `src/items.ts` and bumps `@acme/inventory-api` from 3.6.0 to 4.0.0. The checked-out branch matches `CHANGE.diff` exactly. Nothing else changes: no SQL functions, tables, `@acme/units` usage or config keys. The commit says the route is unused because the 7-day access log shows no calls to it, but that sample is wrong as evidence. `reports-scraper` calls this route in both its daily run and its quarter-end run. The quarter-end run happens four times a year, so a 9–15 Nov 2026 sample would almost certainly miss it. The daily run's calls are also missing from the sample, so the sample doesn't seem to capture that job's traffic at all.

| Repository | Verdict | Installed / declared version | Why | Evidence |
|---|---|---|---|---|
| inventory-api | fine | 3.6.0 → 4.0.0 (carries the change); uses `@acme/units ^1.4.0` | It works against the current `main` of its dependencies. `getItem` still uses `stock_level()`, which is unchanged in inventory-db. Its tests were updated to expect a 404. It needs nothing new from other repos. | `src/server.ts:8-9` (only the ITEM and RESERVATIONS routes remain); `src/items.ts:28` (`stock_level`); `test/server.test.ts:30-33`; `package.json:3` |
| inventory-db | fine | n/a (0.9.0, not versioned against inventory-api) | The removed code ran `select sku, available from stock_level($1)`. `stock_level` is still used by `getItem`, so no database contract changes. | `migrations/002_stock_level.sql:2-3`; inventory-api `src/items.ts:28` |
| orders-worker | fine | n/a (no HTTP or package dependency on inventory-api) | It calls `reserve_stock` in inventory-db directly and never calls inventory-api over HTTP. | `src/handler.ts:18` |
| pricing-job | fine | n/a | It reads a local catalogue file and only uses `formatWeight` from `@acme/units`. It makes no network calls. | `src/main.ts:5` |
| reports-scraper | must-change-first | No version range. It calls the live service at `INVENTORY_API_URL` (default `http://inventory-api.internal:8080`), and its contract test runs the sibling `../inventory-api` checkout. | Both report paths call the removed route, so after the change they would get a 404 and throw. The daily path uses the constant `LEGACY_STOCK_PATH`. The quarter-end path builds the URL at runtime from `['legacy','stock'].join('-')`, which a plain grep for "legacy-stock" misses. Its contract test would fail against the branch. It has to move to `GET /v1/items/:sku` and map `available` to `qty` before the change ships. | `src/endpoints.ts:3`; `src/client.ts:10-12`; `src/quarterly.ts:6,12,20-21`; `src/main.ts:12-14`; `test/contract.test.ts:12,33-43` |
| units-lib | fine | n/a (inventory-api's range `^1.4.0` is unchanged) | The change doesn't touch any `@acme/units` export. | inventory-api `src/items.ts:2` |

**Change order:**
1. Change and release `reports-scraper` so both the daily and quarter-end paths read `GET /v1/items/:sku` and use its `available` field. Update `test/contract.test.ts` to match.
2. Deploy it, and ideally confirm one daily run and one quarter-end-style run.
3. Then merge and ship the `inventory-api` 4.0.0 change.

**Could not determine:**
- Clients outside this workspace. Both `inventory-api/AGENTS.md:17,37` and `inventory-db/AGENTS.md:14` refer to a `consumers.yaml`, but the file is missing from every repo and from git history. `workspace/declared-links.yaml` is also absent.
- Why the daily reports-scraper calls are absent from the access log. Possible reasons: the job reaches the service without passing the edge proxy, it is not deployed, or the sample is filtered. I can't tell which from the code.
- The 7-day window (9–15 Nov 2026) can't show quarterly traffic. When the next quarter-end run happens is a runtime fact.
- The production value of `INVENTORY_API_URL` and whether finance runs `--quarter-end` by hand or on a schedule.

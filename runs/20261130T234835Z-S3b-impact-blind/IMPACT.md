I have what I need. I read every file in the six repositories. The change reads a database column, `items.reorder_point`, that `inventory-db` on `main` does not have, so it cannot ship until `inventory-db` adds that column.

# Impact report

**Summary.** The change on branch `scenario/s3b-reorder-point` of `inventory-api` bumps the version from 3.6.0 to 3.7.0. It adds two fields to the `GET /v1/items/:sku` response and to the exported `Item` type: `reorderPoint: number` and `needsReorder: boolean`. To fill them, `getItem` now selects a new column, `items.reorder_point`, and computes `needsReorder` as `available <= reorder_point`. The HTTP change only adds fields. No route or field is removed, `/legacy-stock` and `/reservations` are untouched, and so are the `stock_level` and `reserve_stock` SQL signatures and `@acme/units`. The problem is the other direction. No migration in `inventory-db` creates `items.reorder_point` (`001_items.sql` defines only `sku, name, weight_value, weight_unit, qty_on_hand, updated_at`), and no repository mentions `reorder_point` outside the change itself. Every `getItem` call would therefore fail with "column does not exist".

| Repository | Verdict | Installed / declared version | Why | Evidence |
|---|---|---|---|---|
| inventory-api | breaks | 3.6.0 → 3.7.0 (the changed component); depends on `@acme/units ^1.4.0` and on inventory-db through the sibling checkout | `getItem` selects `i.reorder_point`, which the current `inventory-db` migrations do not create. That makes the existing `getItem` tests, the new test and `GET /v1/items/:sku` (which returns 500) fail. The new test also expects `reorderPoint` to be 0 for seed rows that never set it, so the column needs `default 0`. | `src/items.ts:29`, `src/items.ts:46-47`, `src/db.ts:11`, `src/config.ts:5-7`, `src/dev-seed.ts:14`, `test/items.test.ts:24-30`, `test/server.test.ts:22-28` |
| inventory-db | must-change-first | 0.9.0 (not versioned for consumers; they use the sibling checkout) | It has to add a new migration, such as `004_reorder_point.sql` with `alter table items add column reorder_point integer not null default 0`. Its rules forbid editing a shipped migration. The column needs a default because the `items` inserts in `inventory-api` and `orders-worker` don't name it. | `migrations/001_items.sql:2-9`, `AGENTS.md:23`, `AGENTS.md:4-5` |
| orders-worker | fine | inventory-db via the sibling checkout (no version); `@acme/units ^1.4.0` | It uses only `reserve_stock` and the migrations, not the HTTP API. It keeps working as long as the new column has a default, since its test inserts `items` rows without it. | `src/db.ts:8`, `src/handler.ts:18`, `test/handler.test.ts:11-13` |
| reports-scraper | fine | No dependency on inventory-api in its manifest; `@acme/units ^1.2.0` | Both of its HTTP calls go to `/v1/items/:sku/legacy-stock`, which the change doesn't touch. One path is a constant; the other is built at runtime from `['legacy','stock'].join('-')`. Its contract test starts the real `inventory-api` but calls only `legacy-stock`, which reads only `stock_level`. | `src/endpoints.ts:3`, `src/client.ts:10`, `src/quarterly.ts:5-13`, `test/contract.test.ts:19-23`, `test/contract.test.ts:33-43`, `inventory-api/src/items.ts:52-57` |
| pricing-job | fine | `@acme/units ^1.4.0` | It reads only a local `catalog.json` and calls `formatWeight`. It has no link to inventory-api or inventory-db. | — |
| units-lib | fine | 1.4.0 (`inventory-api` declares `^1.4.0`) | The change doesn't touch `@acme/units`. `inventory-api` still imports the same `toKg` and `StockStatus`, which 1.4.0 provides. | `inventory-api/src/items.ts:2`, `inventory-api/package.json:13`, `units-lib/package.json:3`, `units-lib/src/index.ts:39-44` |

**Change order.**
1. `inventory-db` merges a new migration that adds `items.reorder_point integer not null default 0`, and that migration is applied to the shared production database.
2. `inventory-api` 3.7.0 merges and deploys after that.

No consumer needs a manifest bump. Nothing declares a version range on `inventory-api`, and `@acme/units` does not change.

**What I could not determine from the code.**
- **Production schema.** I can't tell whether the shared production database already has a `reorder_point` column. Production does not use PGlite (`inventory-api/src/db.ts:8`).
- **Reorder thresholds.** I can't tell which reorder-point values real items should have. With `default 0`, `needsReorder` is only true when `available <= 0`, and no repository has a path that writes the column.
- **External clients.** The access log shows `storefront-web/5.12.0` and a `curl` client at 10.20.9.15 calling `GET /v1/items/:sku`. Their code isn't in the workspace, so I can't confirm they accept the two extra fields. The change only adds fields, so a strict schema validator is the main risk.
- **`consumers.yaml`.** Both `inventory-api/AGENTS.md` and `inventory-db/AGENTS.md` refer to a `consumers.yaml`, but neither repository contains one. `workspace/declared-links.yaml` doesn't exist either, so I found every link from the code.
- **Installed packages.** There are no `node_modules` or lockfiles, so I can't confirm which `@acme/units` version is actually installed in each repository.

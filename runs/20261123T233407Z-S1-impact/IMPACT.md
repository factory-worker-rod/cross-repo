# Impact report

`units-lib` (branch `scenario/s1-units-2-0`) releases `@acme/units` 2.0.0. The release removes the exported function `toKg(value, unit)` and adds `convert(value, { from, to })` along with a new exported interface `ConvertOptions`. The package version moves from 1.4.0 to 2.0.0, a semver major. Nothing else in the public API changes: `formatWeight`, `roundTo`, `isMassUnit`, `StockStatus` and `MassUnit` are identical. The change touches no HTTP routes, request or response fields, SQL functions, tables, columns or configuration keys. `units-lib` has no dependencies, so it does not rely on anything another repository has yet to provide. Two consumers still call `toKg` and would break on 2.0.0. Every consumer declares a `^1.x` range, so none of them will pick up 2.0.0 until its manifest changes.

| Repository | Verdict | Installed / declared version | Why | Evidence |
|---|---|---|---|---|
| units-lib | fine | 2.0.0 on the branch (1.4.0 on `main`) | Carries the change. It has no dependencies, and its tests were updated to use `convert`. `consumers.yaml` still lists the `toKg` uses, which is correct today and shows who must migrate. | `package.json:3`, `src/index.ts:27`, `test/units.test.ts:3`, `consumers.yaml:9`, `consumers.yaml:14` |
| inventory-api | breaks | `^1.4.0` | It imports and calls `toKg` to build `weightKg` for `GET /v1/items/:sku`. On 2.0.0 the import fails, so `server.test.ts` and `items.test.ts` fail. `StockStatus` is unchanged. The fix is `convert(Number(row.weight_value), { from: row.weight_unit, to: 'kg' })` plus a range bump, which returns the same numbers. | `src/items.ts:2`, `src/items.ts:37`, `src/items.ts:41`, `package.json:13` |
| inventory-db | fine | none | Does not depend on `@acme/units`. The diff changes no SQL objects. | none |
| orders-worker | breaks | `^1.4.0` | It imports and calls `toKg` to compute shipping weight, so `handler.test.ts` fails on 2.0.0. `roundTo` and `isMassUnit` are unchanged. The fix is `convert(line.weight, { from: line.unit, to: 'kg' })` plus a range bump. | `src/handler.ts:2`, `src/handler.ts:17`, `src/handler.ts:22`, `src/message.ts:1`, `src/message.ts:25`, `package.json:13` |
| pricing-job | needs-version-bump | `^1.4.0` | It uses only `formatWeight`, which is unchanged, so its code works on 2.0.0. `^1.4.0` does not accept 2.0.0. | `src/price-list.ts:1`, `src/price-list.ts:22`, `package.json:13` |
| reports-scraper | needs-version-bump | `^1.2.0` | It uses only `formatWeight` and `roundTo`, which are unchanged. `^1.2.0` does not accept 2.0.0. Its contract test also runs the inventory-api source from the sibling checkout, so it fails too if inventory-api moves to 2.0.0 without migrating off `toKg`. | `src/report.ts:1`, `src/report.ts:8`, `package.json:13`, `test/contract.test.ts:19-22` |

**Change and release order**

1. **units-lib**: publish 2.0.0 to the feed. This is safe on its own because every consumer's `^1.x` range keeps it on 1.x.
2. **inventory-api**: replace `toKg` with `convert` and bump to `^2.0.0` in the same commit. This keeps the reports-scraper contract test passing, since that test runs inventory-api's `main`.
3. **orders-worker**: replace `toKg` with `convert` and bump to `^2.0.0` in the same commit.
4. **pricing-job** and **reports-scraper**: manifest bump only, at any time after step 1.

Inside each consumer the code edit and the range bump must land together. The edit alone fails against 1.x, which has no `convert`, and the bump alone fails against 2.0.0, which has no `toKg`.

**What I could not determine from the code**

- **Installed versions.** No repository has `node_modules`, a lockfile (`.npmrc` sets `package-lock=false`) or a local package feed (`../.packages`), so I could only read the declared ranges.
- **Feed state.** I can't tell whether 2.0.0, or any 1.x newer than 1.4.0, is already on the internal feed.
- **Consumers outside this workspace.** For example, storefront-web is listed as an inventory-api client, but I can't tell whether it or anything else imports `@acme/units` directly.
- **Production runtime.** The production orders queue consumer and the production database wiring are not in these repositories.
- **Built package output.** I did not run any build or test because the review was read-only, so I didn't check that the packed `dist/` output exports `convert`.

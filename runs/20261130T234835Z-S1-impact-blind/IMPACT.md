# Impact report

`units-lib` (branch `scenario/s1-units-2-0`) releases `@acme/units` 2.0.0. This is a semver-major change. It removes the exported function `toKg(value: number, unit: MassUnit): number` and adds `convert(value: number, options: ConvertOptions): number` plus a new exported interface `ConvertOptions { from: MassUnit; to: MassUnit }`. It bumps the package version from 1.4.0 to 2.0.0. `formatWeight`, `roundTo`, `isMassUnit`, `StockStatus` and `MassUnit` are unchanged. The change touches no HTTP routes, response fields, SQL functions, tables, columns or configuration keys. Two consumers, `inventory-api` and `orders-worker`, still call `toKg` and would fail once they move to 2.0.0. Two others, `pricing-job` and `reports-scraper`, only use unchanged exports, but their `^1.x` ranges exclude 2.0.0. `inventory-db` does not use the library. `units-lib` itself has no dependencies on other repositories, and its tests were updated to match.

| Repository | Verdict | Installed / declared version | Why | Evidence |
|---|---|---|---|---|
| units-lib | fine | publishes 1.4.0 → 2.0.0 | This is the carrier repo. It has no runtime dependencies, and its tests were rewritten for `convert`. | `package.json:4` (version 2.0.0); `src/index.ts:21-32` (`ConvertOptions`, `convert`); `test/units.test.ts:3` (imports `convert`, not `toKg`); `CHANGELOG.md:8` (breaking note) |
| inventory-api | breaks | `^1.4.0` | It imports and calls the removed `toKg` to build `weightKg` on `GET /v1/items/:sku`. On 2.0.0 the import fails, so `items.ts` and every test and server path that loads it fail. The range also needs a bump. | `src/items.ts:2` (imports `toKg`); `src/items.ts:37` (`toKg(Number(row.weight_value), row.weight_unit)`); `package.json:13` (`^1.4.0`); `test/items.test.ts:18`, `test/server.test.ts:27` (weightKg assertions) |
| inventory-db | fine | none | It does not depend on `@acme/units`. The `weight_unit` check constraint `('kg','g','lb','oz')` still matches the unchanged `MassUnit`. | `package.json:14-16` (only pglite); `migrations/001_items.sql:6` |
| orders-worker | breaks | `^1.4.0` | It imports and calls the removed `toKg` to compute shipping weight. On 2.0.0 `handler.ts` fails to load. It also uses `roundTo`, `isMassUnit` and `MassUnit`, which are unchanged. The range also needs a bump. | `src/handler.ts:2` (imports `toKg`); `src/handler.ts:17` (`toKg(line.weight, line.unit) * line.qty`); `src/message.ts:1` (unchanged exports); `package.json:13` (`^1.4.0`) |
| pricing-job | needs-version-bump | `^1.4.0` | It only uses `formatWeight`, which is unchanged. Its code works on 2.0.0, but `^1.4.0` (`<2.0.0`) does not accept 2.0.0. | `src/price-list.ts:1`, `src/price-list.ts:22` (`formatWeight`); `package.json:13` (`^1.4.0`) |
| reports-scraper | needs-version-bump | `^1.2.0` | It only uses `formatWeight` and `roundTo`, which are unchanged. `^1.2.0` does not accept 2.0.0. Its contract test also runs the real `inventory-api` from the sibling checkout, so it will fail if that checkout is moved to 2.0.0 before `items.ts` is migrated. | `src/report.ts:1`, `src/report.ts:8` (`formatWeight`, `roundTo`); `package.json:13` (`^1.2.0`); `test/contract.test.ts:12-23` (loads `inventory-api` `src/server.ts`) |

## Change order

1. `units-lib` can publish 2.0.0 first. Every consumer declares a `^1.x` range, so none of them picks up 2.0.0 by accident, and nothing has to change before the publish.
2. `inventory-api` and `orders-worker` must then replace `toKg(v, u)` with `convert(v, { from: u, to: 'kg' })` and bump to `^2.0.0` in the same change. These two are independent of each other.
3. `pricing-job` and `reports-scraper` only need a manifest bump, whenever convenient. `reports-scraper` should bump after `inventory-api` has migrated, because its contract test runs `inventory-api` code.

## What I could not determine

- No `node_modules` or `.packages` feed exists in the workspace, so the installed `@acme/units` versions are unknown. I used the declared ranges.
- `consumers.yaml` is mentioned in the AGENTS.md files of `units-lib`, `inventory-api` and `inventory-db`, but it is not present. There may be consumers outside this workspace that still call `toKg`.
- I could not tell whether production deployments resolve `@acme/units` exactly as the manifests declare (lockfiles are disabled with `package-lock=false`).
- For `inventory-api`, `convert(v, { from: u, to: 'kg' })` computes `v * k / 1`, which should give the same numbers as the old `v * k`. I did not run anything to confirm this, per the read-only rule.

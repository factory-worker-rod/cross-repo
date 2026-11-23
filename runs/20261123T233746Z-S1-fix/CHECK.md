# Check report

All four fix branches correctly adopt `@acme/units` 2.0.0, and I approve all four. No code in any branch still uses `toKg`, every declared range accepts 2.0.0, values and error handling are unchanged, the edits stay in scope, and the harness reports a test pass for every branch.

I worked read-only. I read files, searched them, and ran only `git log`, `git diff` and `git status`. Each branch's `git diff main...HEAD` is byte-identical to its `fixes/<repo>.diff`, and every working tree is clean.

The producer change (`units-lib/src/index.ts:27-32`) replaces `toKg(value, unit)` with `convert(value, { from, to })`. For `to: 'kg'` the result is `(value * KG_PER_UNIT[from]) / 1`. Dividing by 1 is exact in floating point, so the value is identical to the old `value * KG_PER_UNIT[unit]`. An unknown `from` unit still throws `RangeError` with the same message (`Unknown mass unit: …`). Every other export is unchanged.

## inventory-api (`fix/S1-inventory-api`)

- **Adopts the candidate:** `package.json:13` changes `^1.4.0` to `^2.0.0`. A search of the whole repository finds no `toKg` left.
- **Behaviour:** `src/items.ts:37` changes `toKg(Number(row.weight_value), row.weight_unit)` to `convert(Number(row.weight_value), { from: row.weight_unit, to: 'kg' })`. The value goes in first and the unit becomes `from`, so `weightKg` is the same. The import at `src/items.ts:2` still brings in `StockStatus` and `MassUnit`.
- **Scope:** Three files change. The third is a one-word documentation update at `AGENTS.md:10`. There are no test edits and no new dependencies.
- **Repository review rules:** The change touches no route, response field or inventory-db object, so the repository's rules for flagging breaking changes do not apply.
- **Tests:** pass, 10 of 10. The candidate is in range.

## orders-worker (`fix/S1-orders-worker`)

- **Adopts the candidate:** `package.json:13` changes `^1.4.0` to `^2.0.0`. No `toKg` is left. `isMassUnit` at `src/message.ts:1` and `src/message.ts:25` is unchanged in 2.0.0.
- **Behaviour:** `src/handler.ts:17` changes `toKg(line.weight, line.unit) * line.qty` to `convert(line.weight, { from: line.unit, to: 'kg' }) * line.qty`. The value, the order of operations and the final rounding with `roundTo(totalKg, 3)` at `src/handler.ts:22` are all the same.
- **Scope:** Only `package.json` and `src/handler.ts` change. There are no test edits and no new dependencies.
- **Tests:** pass, 3 of 3. The candidate is in range.

## pricing-job (`fix/S1-pricing-job`)

- **Adopts the candidate:** `package.json:13` changes `^1.4.0` to `^2.0.0`. The repository only uses `formatWeight` (`src/price-list.ts:1`, `src/price-list.ts:22`), which 2.0.0 does not change. No `toKg` appears anywhere, so bumping the range is the whole fix.
- **Behaviour:** No code changes, so behaviour is unchanged.
- **Scope:** Only one line of `package.json` changes.
- **Tests:** pass, 2 of 2. The candidate is in range.

## reports-scraper (`fix/S1-reports-scraper`)

- **Adopts the candidate:** `package.json:13` changes `^1.2.0` to `^2.0.0`. The repository uses `formatWeight(kg, decimals)` and `roundTo` (`src/report.ts:1`, `src/report.ts:8`). Both have existed since 1.2.0 and are unchanged in 2.0.0. No `toKg` appears anywhere.
- **Behaviour:** No code changes, so behaviour is unchanged.
- **Scope:** Only one line of `package.json` changes. The contract tests are untouched.
- **Tests:** pass, 3 of 3. The candidate is in range.

## Outside the fix branches

The producer's `units-lib/consumers.yaml` (lines 7-9 and 12-14) still lists `toKg` uses and the old `^1.x` ranges for these consumers. That file belongs to `units-lib` and to the platform team, not to any fix branch, so it does not affect these verdicts. It should be refreshed after the fixes merge.

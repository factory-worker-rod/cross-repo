# Check report

I recommend approving all four fix branches. Each one accepts `@acme/units` 2.0.0, no tracked file at `HEAD` still uses the removed `toKg`, values and error handling stay the same, there are no unrelated edits, and `post-fix-verify.json` reports a pass for each.

**How I checked (read-only):**
- I compared each `fixes/<repo>.diff` with `git diff main...HEAD`. They match exactly.
- Each `main` commit matches the harness manifest. Each branch has one commit on top of `main`.
- I searched every tracked file for `toKg`, `convert` and `@acme/units` (`rg` on the working tree, `git grep` at `HEAD`).
- I compared the producer's `src/index.ts` on `main` and on the change branch.

**Why the values are the same:** the old function computed `toKg(v, u) = v * KG_PER_UNIT[u]`. The new call computes `convert(v, { from: u, to: 'kg' }) = (v * KG_PER_UNIT[u]) / KG_PER_UNIT.kg`. Since `KG_PER_UNIT.kg` is `1`, dividing by it is exact, so results are bit-for-bit identical. An unknown `from` unit still throws `RangeError` with the same `Unknown mass unit: …` message. The new check on `to` can never fire, because every call passes the literal `'kg'`.

## inventory-api (`fix/S1-inventory-api`): approve
- `package.json:13`: the range moves from `^1.4.0` to `^2.0.0`, which accepts 2.0.0.
- `src/items.ts:2` and `src/items.ts:37`: the import and the call change to `convert(Number(row.weight_value), { from: row.weight_unit, to: 'kg' })`. Argument order, unit and the resulting `weightKg` are unchanged.
- The `/v1/items/:sku` HTTP response is unchanged, so this is not an API contract change under the repository's review guidelines.
- `AGENTS.md:10`: the documentation is updated to match. This is in scope.
- No test files, other code or dependencies changed. Tests: pass (10 of 10).

## orders-worker (`fix/S1-orders-worker`): approve
- `package.json:13`: the range moves from `^1.4.0` to `^2.0.0`.
- `src/handler.ts:2` and `src/handler.ts:17`: the call becomes `convert(line.weight, { from: line.unit, to: 'kg' }) * line.qty`. The values, the multiplication order and `roundTo(totalKg, 3)` are unchanged.
- `src/message.ts:1` still uses `isMassUnit` and `MassUnit`, which are unchanged in 2.0.0.
- No test files changed. Tests: pass (3 of 3).

## pricing-job (`fix/S1-pricing-job`): approve
- `package.json:13`: the range moves from `^1.4.0` to `^2.0.0`. This is the only change.
- The repository only imports `formatWeight` (`src/price-list.ts:1`), which is unchanged in 2.0.0, so no code changes are needed.
- Tests: pass (2 of 2).

## reports-scraper (`fix/S1-reports-scraper`): approve
- `package.json:13`: the range moves from `^1.2.0` to `^2.0.0`. This is the only change.
- The repository only uses `formatWeight(kg, 3)` and `roundTo` (`src/report.ts:1`). Both have existed since 1.2.0 and are unchanged in 2.0.0.
- Tests: pass (3 of 3).

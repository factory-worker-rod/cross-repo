# Adopt a producer change in inventory-api

You are working in a git worktree of the repository `inventory-api`, on branch
`fix/S1-inventory-api`. Other repositories in the workspace are separate git repos; do
not modify them.

## The change to adopt

@acme/units 2.0.0: replace toKg(value, unit) with convert(value, { from, to })

- Producer: `units-lib`, branch `scenario/s1-units-2-0`.
- The producer diff is in `<fix-root>/CHANGE.diff`. Read it first.
- How to point this repository at the candidate: install the candidate package from the workspace feed with `npm install --no-save "$ACME_PACKAGES_DIR/acme-units-2.0.0.tgz"` (ACME_PACKAGES_DIR is set to <fix-root>/.packages), and change the declared range in package.json so it accepts 2.0.0.

## What the cross-repo check saw for this repository

Its tests FAIL against the candidate. Failing tests: test/items.test.ts; test/server.test.ts. Errors: SyntaxError: The requested module '@acme/units' does not provide an export named 'toKg'.

## Task

1. Point this repository at the candidate as described above, including the
   declared dependency range in `package.json` where there is one.
2. Update this repository's code for the new contract. Keep behaviour the same
   (same values, units and error handling). Make the smallest change that
   does it; no unrelated refactors, formatting changes or new dependencies.
3. Update tests only where they exercise the changed contract. Do not delete
   or weaken assertions to make them pass.
4. Run the test suite (`npm test`) and iterate until it passes.
5. Do not commit and do not push. The harness commits the working tree.

Finish with a short summary: files changed, why, and the final `npm test`
result (pass and fail counts).

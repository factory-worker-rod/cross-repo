# Adopt a producer change in {{REPO}}

You are working in a git worktree of the repository `{{REPO}}`, on branch
`{{BRANCH}}`. Other repositories in the workspace are separate git repos; do
not modify them.

## The change to adopt

{{CHANGE_TITLE}}

- Producer: `{{PRODUCER}}`, branch `{{PRODUCER_BRANCH}}`.
- The producer diff is in `{{CHANGE_DIFF}}`. Read it first.
- How to point this repository at the candidate: {{HOW_TO_GET_CANDIDATE}}

## What the cross-repo check saw for this repository

{{VERIFY_SUMMARY}}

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

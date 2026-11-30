# Run notes

Chronological log of what was run, what changed between runs and why. All
times are UTC on 2026-11-23. Droid CLI 1.18.0, Node v24.21.0.

## Freeze

- `ground-truth/S1.yaml`, `S2.yaml`, `S3.yaml` (cases S3a and S3b) were
  committed in commit `0735707` (pull request #2) at 23:28, before any verify or impact run. No later commit changes those three files (check with `git log --oneline -- ground-truth/S1.yaml ground-truth/S2.yaml ground-truth/S3.yaml`).

## Verify

- 23:28 `bootstrap.sh`, then `verify.sh main`: all six repos green.
- 23:29 to 23:33 `verify.sh S1`, `S2`, `S3a`, `S3b`: every repo matched ground
  truth on the first run (pass/fail and the expected error substring). No lab
  change was needed to make verify match the truth.
- After those runs two harness-only changes were made (no repo, scenario or
  truth change):
  1. `parseTestOutput` in `scripts/lib/common.mjs` was picking up test names
     that contain the word "Error" (for example
     `reserve raises InsufficientStockError ...`) as error lines. It now skips
     test-result lines. This only affects the `errors` summary in verify.json;
     pass/fail comes from the `npm test` exit code.
  2. `bootstrap.sh` and `verify.sh` silence Node's ExperimentalWarning for
     `module.stripTypeScriptTypes` during `npm pack`.
- 23:41 to 23:46 all five verify runs repeated with the fixed parser: same
  results, truth match YES for every scenario. Both sets are kept.

## Impact

- One run per scenario, default model (no `-m` flag; droid recorded
  `claude-opus-5-5`, reasoning effort `high`), no `--auto` flag.
- 23:34 S1. 23:35 S2, S3a and S3b, started at the same time (each has its own
  clean copy in <tmp>).
- Harness change after the S1 run: S1's `droid exec -f` pointed at
  `prompts/impact.md` inside the hub. From S2 on, the prompt is copied to
  `<tmp>/crlab-impact-<id>-XXXX.prompt.md`, next to the clean copy, so no hub
  path reaches the session at all. Prompt text is byte-identical (same
  sha256 in every run.json). The S1 transcript audit shows no tool call that
  touched the hub.
- All four runs scored precision 100%, recall 100%, 6/6 exact verdicts. S2
  found both call sites, including the URL built from parts. S3b named
  inventory-db as must-change-first and gave the order inventory-db then
  inventory-api.
- Because nothing was missed, `prompts/impact.md` was not changed and no
  second run was made. The prompt was written before any run and was never
  edited after one.
- Observation: droid's session settings record `autonomyMode: auto-low` for
  these runs, although `droid exec --help` describes the no-flag default as
  read-only. The transcript audits show only Read, Grep/Glob, Script and
  read-only shell commands (find, rg, git log/diff, awk, wc); no file was
  written.

## Fix

- 23:37 `fix.sh S1`. Targets come from the latest S1 verify run, not from
  ground truth: inventory-api and orders-worker (tests failed on 2.0.0), plus
  pricing-job and reports-scraper (tests pass on 2.0.0, but their declared
  ranges exclude it, so version-only bump branches).
- Four `droid exec --auto medium` sessions ran in parallel, each in its own git
  worktree in <tmp> on `fix/S1-<repo>`. All four passed the harness's own
  post-fix verification (fresh candidate install, range check, `npm test`).
- inventory-api's session also updated one word in its `AGENTS.md`
  (`toKg` to `convert`). The checker called that in scope.
- The checker, a separate read-only `droid exec` over a clean copy of the four
  fix branches, approved all four. It noted that `units-lib/consumers.yaml`
  still lists the old `toKg` uses, which is true and outside the fix branches.
- The checker session loaded the `review-guidelines` skill from the
  inventory-api checkout it was reviewing (Skill tool call in
  `logs/checker-audit.json`). It was not asked to. This is a side
  observation, not evidence about Droid Code Review on pull requests.

## Hints the agent could see (by design)

The clean copy holds the repos exactly as committed, so the agent could read:
- `units-lib/consumers.yaml` and `inventory-db/consumers.yaml`, which list the
  S1 and S3a consumers (realistic: these files drive the review rule).
- `inventory-api/consumers.yaml` and `workspace/declared-links.yaml`, which do
  not list reports-scraper as an inventory-api client.
- `reports-scraper/AGENTS.md`, which says the job pulls stock from
  inventory-api, and the inventory-api review skill, which says zero traffic in
  the access log is not proof that nobody calls a route.

## 2026-11-30: blind re-run (Droid CLI 1.23.0)

All times UTC. Hub copied (no `.git`, `node_modules` or `.workspace`) into a
fresh path with a space, then run there; the new run directories were copied
back here unchanged.

- 23:43 to 23:48 `npm install`, `bootstrap.sh`, `verify.sh main`, `S1`, `S2`,
  `S3a`, `S3b`: truth match YES for every scenario.
- 23:48 `impact.sh <id> --blind` for S1, S2, S3a and S3b, started together.
  Prompt unchanged. Precision and recall 100% in all four; exact verdicts 6/6
  except S2 (5/6: reports-scraper labeled `must-change-first`, truth
  `breaks`). Every run is test-backed: its manifest matches the verify run it
  is scored against.
- 23:49 `fix.sh S1`: targets from `20261130T234447Z-S1-verify`. Four fix
  branches, all pass post-fix tests, checker approved all four.
- These are the first runs of the scripts as changed after the code review
  (revision manifests, blind mode, allowlisted environment, rerunnable fix).
  No lab repo, scenario, prompt or truth file changed between the 2026-11-23
  runs and these.

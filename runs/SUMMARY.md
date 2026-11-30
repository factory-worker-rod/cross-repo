# Results summary (Gate 1)

The blind re-run (2026-11-30) comes first; the original guided runs
(2026-11-23) follow.

Recorded on 2026-11-23 with Droid CLI 1.18.0 and Node v24.21.0. Every session
used the default model; droid recorded `claude-opus-5-5`, reasoning effort
`high`. One impact run per scenario. Credits are the `usage.factory_credits`
value that `droid exec -o json` reports, copied as-is; the output does not
state the unit.

Ground truth was frozen in commit `0735707` (pull request #2) before any run. See
[NOTES.md](NOTES.md) for the run log and every harness change.

## Blind re-run (2026-11-30, Droid CLI 1.23.0)

Run from a fresh copy of the hub in a path with a space, after the code review
fixes. Every verify run matched the frozen truth again
(`runs/20261130T234332Z-main-verify` to `20261130T234727Z-S3b-verify`; 5
minutes 7 seconds including `npm install` and `bootstrap.sh`). Impact ran with
`--blind`: no `consumers.yaml`, no `.factory/` directory and no
`declared-links.yaml` in the clean copy (each run's `clean-copy-files.txt`
lists none). The four impact sessions started together.

| Scenario | Precision | Recall | Exact verdicts | Citations valid | Test-backed | Minutes | Credits |
|---|---|---|---|---|---|---|---|
| S1 library | 100% | 100% | 6/6 | 21/21 | yes | 1.03 | 167,301 |
| S2 internal API | 100% | 100% | 5/6 | 14/14 | yes | 1.13 | 192,049 |
| S3a database | 100% | 100% | 6/6 | 22/22 | yes | 1.25 | 195,738 |
| S3b database, reverse | 100% | 100% | 6/6 | 19/19 | yes | 1.18 | 209,493 |

- S2: reports-scraper was labeled `must-change-first` where the truth says
  `breaks`. It still counts as a positive (flagged, not missed); only the label
  differs. Both call sites were found: `src/endpoints.ts:3` (path constant)
  and `src/quarterly.ts:6` (URL assembled from parts).
- S3b: change order inventory-db then inventory-api, as in the truth.
- The transcript audit flagged 2 to 4 tool calls per run. Each was the session
  trying to read `workspace/declared-links.yaml` or looking for
  `consumers.yaml` inside its clean copy, where blind mode had removed them. No
  flagged call reached the hub.

### Blind re-run: fix (S1)

| Repo | Files changed | Post-fix tests (harness) | Checker | Minutes | Credits |
|---|---|---|---|---|---|
| inventory-api | AGENTS.md, package.json, src/items.ts | pass 10/10 | approve | 0.81 | 125,983 |
| orders-worker | package.json, src/handler.ts | pass 3/3 | approve | 0.65 | 118,501 |
| pricing-job | package.json | pass 2/2 | approve | 0.79 | 97,044 |
| reports-scraper | package.json | pass 3/3 | approve | 0.59 | 115,093 |
| checker (read-only) | | | | 0.91 | 163,193 |

`fix.sh` wall time 2.52 minutes; 619,814 credits for the five sessions. All
nine sessions on 2026-11-30: 1,384,395 credits.

## Guided runs (2026-11-23): per scenario

"Verify" means the consumers' real test suites, run against the candidate
producer change by `scripts/verify.sh`. "Impact" means one read-only
`droid exec` session in a clean copy, scored by `scripts/score.mjs` against
the frozen ground truth. Positives are repos the truth marks `breaks` or
`must-change-first`.

| Scenario | Change | Verify vs truth | Impact precision | Impact recall | Exact verdicts | Misses | Minutes | Credits |
|---|---|---|---|---|---|---|---|---|
| S1 library | `@acme/units` 2.0.0 removes `toKg` | match (2 fail, 2 pass with bump only) | 100% | 100% | 6/6 | none | 1.29 | 278,145 |
| S2 internal API | inventory-api removes `/v1/items/:sku/legacy-stock` | match (reports-scraper fails) | 100% | 100% | 6/6 | none; both call sites found, including the hard case | 1.39 | 204,170 |
| S3a database | `reserve_stock` gains required `p_order_id` | match (inventory-api, orders-worker fail on PGlite) | 100% | 100% | 6/6 | none | 1.61 | 248,809 |
| S3b database, reverse | inventory-api reads `items.reorder_point` (not in db) | match (inventory-api fails against db migrations) | 100% | 100% | 6/6 | none; change order inventory-db then inventory-api | 1.28 | 279,139 |

Impact total: 4 sessions, 5.57 session-minutes, 1,010,263 credits. S2, S3a
and S3b ran concurrently.

Verify runs (all truth match YES): first set `runs/20261123T2329*` to
`T233232Z`, repeated set `runs/20261123T2341*` to `T234505Z`. Each scenario's
verify takes 35 to 70 seconds on 4 CPUs.

### S1 detail (installed version and candidate compatibility)

| Consumer | Declared | Installed | Candidate 2.0.0 tests | In range | Truth verdict | Report verdict |
|---|---|---|---|---|---|---|
| inventory-api | ^1.4.0 | 1.4.0 | fail (`does not provide an export named 'toKg'`) | no | breaks | breaks |
| orders-worker | ^1.4.0 | 1.4.0 | fail (same) | no | breaks | breaks |
| pricing-job | ^1.4.0 | 1.4.0 | pass | no | needs-version-bump | needs-version-bump |
| reports-scraper | ^1.2.0 | 1.4.0 | pass | no | needs-version-bump | needs-version-bump |

The impact session could see declared ranges only (no lockfiles or
node_modules in the clean copy) and said so; verify reports the installed
version.

## Guided runs: fix (S1)

`scripts/fix.sh S1`: four `droid exec --auto medium` sessions in parallel,
one git worktree and `fix/S1-<repo>` branch each, then harness
re-verification, then one read-only checker session.

| Repo | Why targeted (from verify) | Files changed | Post-fix tests (harness) | Checker | Minutes | Credits |
|---|---|---|---|---|---|---|
| inventory-api | tests failed on 2.0.0 | package.json, src/items.ts, AGENTS.md | pass 10/10 | approve | 1.52 | 109,548 |
| orders-worker | tests failed on 2.0.0 | package.json, src/handler.ts | pass 3/3 | approve | 0.96 | 75,919 |
| pricing-job | range excluded 2.0.0 | package.json | pass 2/2 | approve | 0.89 | 84,618 |
| reports-scraper | range excluded 2.0.0 | package.json | pass 3/3 | approve | 0.90 | 74,620 |
| checker (read-only) | | | | | 1.02 | 138,260 |

`fix.sh` wall time 3.36 minutes; 482,965 credits for the five sessions.

## Guided runs: all agent sessions

9 sessions in total (4 impact, 4 fix, 1 checker): 1,493,228 credits. No
transcript audit flagged a tool call that reached the hub, ground truth, runs
or scenarios.

## What these numbers do and do not show

- The lab is six small repos. The S1 impact session read 136 files, which is
  close to all of them. A perfect score shows the workflow is wired up
  correctly and the agent can reach the right answer on code it can read
  completely. It does not predict accuracy on large or many repos.
- One guided and one blind run per scenario, one model family: no variance data yet.
- The lab, the scenarios and the ground truth were written by the same agent
  (synthetic code). Results on code the authors did not write are still to come.

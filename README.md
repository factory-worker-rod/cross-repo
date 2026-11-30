# cross-repo-change-lab

**Sample, not a supported product.** A frozen, self-contained demonstration
of finding and fixing cross-repository breakage with Droid, Factory's coding
agent CLI. MIT licensed.

**One download, six separate repos.** `scripts/bootstrap.sh` turns each
folder under `repos/` into its own git repo, with its own history, branches
and package versions, so Droid works across real repository boundaries, not
inside a monorepo.

## The problem

A change that is safe inside one repository can break others: a shared
library drops a function, an API removes an endpoint the access logs say
nobody uses, a database function gains a required parameter, or a service
starts reading a column the database repo has not added yet. Each
repository's CI stays green, because no single repository sees the whole
picture. This lab gives Droid six small repositories with real git
boundaries and asks it to say which ones break before the change merges. It
then proves every "breaks" with a failing test and fixes each affected
consumer on its own branch, with a second agent checking the fixes.

## Quickstart (about 10 minutes)

Needs Node 24+ (TypeScript runs directly through Node's type stripping, no
build step), git, npm with access to the public registry, and, for the agent
steps, the `droid` CLI signed in. No Docker: databases run in-process with
[PGlite](https://pglite.dev) (real Postgres compiled to WebAssembly).

```sh
npm install                      # hub tooling (yaml, semver)
scripts/bootstrap.sh             # .workspace/: six git repos, scenario branches, package feed, deps
scripts/verify.sh main           # every repo's tests on main: all green
scripts/verify.sh S1             # real tests against the candidate change (also S2, S3a, S3b)
scripts/impact.sh S1             # droid exec, read-only, in a clean /tmp copy; then scored
scripts/impact.sh S1 --blind     # same, with every consumers.yaml, review rule and declared link removed
scripts/fix.sh S1                # droid exec --auto medium per consumer, then a checker session
scripts/check-fingerprints.sh    # deny-list scan of the whole hub
```

Every command writes to `runs/<timestamp>-<scenario>-<step>/`. The recorded
runs are committed, so you can read the results without running anything:
start with [runs/SUMMARY.md](runs/SUMMARY.md).

To start over, move `.workspace/` out of the way (for example into /tmp) and
run `bootstrap.sh` again. `bootstrap.sh <dir>` puts the workspace elsewhere;
pass the same path to the other scripts with `--workspace <dir>`.

## The workspace

A fictional "Acme" parts-inventory system. Each folder under `repos/` becomes
its own git repo in `.workspace/`.

| Repo | Role |
|---|---|
| `units-lib` | Shared library `@acme/units` (1.4.0 on main): `toKg`, `formatWeight`, `roundTo`, `isMassUnit`, `StockStatus` |
| `inventory-api` | HTTP service: `/v1/items/:sku`, `/v1/items/:sku/legacy-stock`, reservations. Uses `toKg`; calls database functions. Ships a 7-day access log sample with no legacy-stock traffic |
| `inventory-db` | Migrations and plpgsql functions (`stock_level`, `reserve_stock(p_sku, p_qty)`), plus `apply(db)` that consumers' tests load from the sibling checkout |
| `orders-worker` | Queue worker: `toKg` for shipping weight, `reserve_stock` for each order line |
| `pricing-job` | Batch job: imports `@acme/units` but uses only `formatWeight` |
| `reports-scraper` | Finance job pinned to `@acme/units ^1.2.0`; calls legacy-stock through a path constant and, at quarter end, through a URL assembled from parts |

`@acme/*` packages are not on the public registry. `bootstrap.sh` packs each
units-lib version into `.workspace/.packages/` (the lab's internal feed), and
consumers keep ordinary semver ranges in `package.json`. Every repo has a
short `AGENTS.md`, like an existing per-repo doc.

`workspace/inventory.yaml` lists every repo. `workspace/declared-links.yaml`
lists the edges teams declared. It deliberately leaves out reports-scraper's
call to inventory-api, while the repo itself stays in the inventory.

## Scenarios

Each scenario is a patch in `scenarios/<id>/`, applied by `bootstrap.sh` as a
real branch in the producer repo. Ground truth is in `ground-truth/`,
committed before any agent run.

| Id | Change (producer branch) | Truth, proven by `verify.sh` |
|---|---|---|
| S1 | units-lib 2.0.0 replaces `toKg(value, unit)` with `convert(value, { from, to })` (`scenario/s1-units-2-0`) | inventory-api and orders-worker fail on 2.0.0. pricing-job and reports-scraper pass on 2.0.0 but need a range bump |
| S2 | inventory-api removes `GET /v1/items/:sku/legacy-stock`, citing zero traffic in the access log (`scenario/s2-remove-legacy-stock`) | reports-scraper fails: its contract test runs the candidate inventory-api from the sibling repo on a random port |
| S3a | inventory-db adds a required `p_order_id` to `reserve_stock` (`scenario/s3a-reserve-order-id`) | inventory-api and orders-worker fail against real Postgres with the candidate migrations |
| S3b | inventory-api starts reading `items.reorder_point`, which inventory-db does not have (`scenario/s3b-reorder-point`) | inventory-api's own tests fail against the db repo's migrations; inventory-db must change first |

## How it works

- **Review rules in each producer.** `units-lib`, `inventory-api` and
  `inventory-db` carry `.factory/skills/review-guidelines/SKILL.md` and a
  hand-kept `consumers.yaml`. The skill tells Droid Code Review to flag any
  change to the public API, HTTP contract, SQL function signature or schema
  as BREAKING and to list the consumers from `consumers.yaml`.
- **`verify.sh`** installs the candidate into every consumer (library
  scenarios: the packed tarball, pinned consumers included; service and
  database scenarios: the producer branch checked out next to the consumers),
  runs each repo's real `node:test` suite and compares the result with the
  ground truth. It records, per consumer, the installed version, the declared
  range, whether the candidate is in range, and the failing tests and errors.
- **`impact.sh`** makes a clean copy in /tmp with only the repos (main
  everywhere, the change branch in the producer, no git remotes),
  `CHANGE.md`, `CHANGE.diff` and `workspace/*.yaml`. No ground truth, runs,
  scenarios or this README. It runs
  `droid exec -o json -f prompts/impact.md` with no `--auto` flag, saves
  `IMPACT.md`, `impact.json` (a verdict per repo with `file:line` evidence),
  `run.json` (model, minutes, credits, tokens) and `audit.json` (every tool
  call, flagging any that reach toward the hub), then scores.
- **`score.mjs <runDir>`** compares `impact.json` with the frozen truth and
  the latest verify run: precision, recall, exact verdicts, misses, false
  positives, the S2 call sites and the S3b change order.
- **`fix.sh`** takes its targets from the latest verify run: repos that failed
  on the candidate and, for library changes, consumers whose range excludes
  it. For each target it runs one `droid exec --auto medium` session in its
  own git worktree on `fix/<scenario>-<repo>` with `prompts/fix.md`. The
  harness then commits the result, reinstalls the candidate itself and
  re-runs the tests. Finally a separate read-only `droid exec` session
  (`prompts/check.md`) reviews every fix branch and the re-run results.

## What is product and what is configuration

| Layer | Status |
|---|---|
| Custom review guidelines (`.factory/skills/review-guidelines/SKILL.md`) read by Droid Code Review | Shipped product feature. These recorded runs did not exercise it: there was no pull request. |
| `droid exec` headless runs (read-only by default, `--auto medium`, `-o json`) | Shipped |
| `impact.sh`, `verify.sh`, `fix.sh`, `score.mjs`, the prompts, `consumers.yaml`, the workspace YAML files | Configuration: scripts built in this sample from shipped parts |
| Droid Code Review looking up consumers in other repositories by itself | Unproven. The review rule here relies on the producer's own `consumers.yaml` |
| Scale beyond a handful of repos | Unproven |

## Results

Default model (`claude-opus-5-5`), one run per scenario and mode. Credits are
the `factory_credits` value that `droid exec -o json` reports. Full detail in
[runs/SUMMARY.md](runs/SUMMARY.md) and the run log in
[runs/NOTES.md](runs/NOTES.md).

### Blind (2026-11-30, Droid CLI 1.23.0)

`impact.sh --blind` removes every `consumers.yaml`, every `.factory/`
directory and `workspace/declared-links.yaml` from the clean copy, files and
git history, so Droid works from the code, the per-repo `AGENTS.md` and
README files, and the change. Run from a fresh copy of this hub. Each impact
run is tied to the same repo revisions as the verify run it is scored against.

| Scenario | Verify matches truth | Impact precision / recall | Exact verdicts | Minutes | Credits |
|---|---|---|---|---|---|
| S1 | yes | 100% / 100% | 6/6 | 1.03 | 167,301 |
| S2 | yes | 100% / 100%, both call sites incl. the assembled URL | 5/6: reports-scraper labeled must-change-first, truth says breaks | 1.13 | 192,049 |
| S3a | yes | 100% / 100% | 6/6 | 1.25 | 195,738 |
| S3b | yes | 100% / 100%, inventory-db named as first to change | 6/6 | 1.18 | 209,493 |

S1 fix: four fix branches (two code changes, two version-only bumps). All
four pass the harness's post-fix tests, and the checker approved all four.
2.5 minutes in total, 619,814 credits for the five sessions. Fresh-copy setup
plus all five verify runs took 5 minutes 7 seconds on 4 CPUs.

### Guided (2026-11-23, Droid CLI 1.18.0)

Repos as committed, with the `consumers.yaml` files and declared links. These
runs predate the revision binding, so the scorer does not mark them
test-backed.

| Scenario | Verify matches truth | Impact precision / recall | Exact verdicts | Minutes | Credits |
|---|---|---|---|---|---|
| S1 | yes | 100% / 100% | 6/6 | 1.29 | 278,145 |
| S2 | yes | 100% / 100%, both call sites incl. the assembled URL | 6/6 | 1.39 | 204,170 |
| S3a | yes | 100% / 100% | 6/6 | 1.61 | 248,809 |
| S3b | yes | 100% / 100%, inventory-db named as first to change | 6/6 | 1.28 | 279,139 |

S1 fix: four fix branches, all pass, checker approved all four. 3.4 minutes in
total, 482,965 credits.

## Honest limits

- **Small and synthetic.** Six tiny repos written for the purpose; the agent
  can read nearly every file. Perfect scores here do not predict results on
  large codebases or hundreds of repos.
- **One guided and one blind run per scenario, one model.** No variance data.
- **Runtime-only edges.** Calls whose target comes from environment
  variables, a config service, a database or reflection are invisible to a
  read of the source. The assembled URL in reports-scraper was found because
  its parts are string literals in the same file.
- **Queues and events.** orders-worker's queue producer is not in the
  workspace. Message contracts across a broker are not covered.
- **Dependency injection and plugins.** Wiring decided at runtime is not
  modeled.
- **Hints in the repos.** Producers' `consumers.yaml` files and consumers'
  `AGENTS.md` files name some edges, as they would in a real organisation.
  The deliberately undeclared edge (reports-scraper to inventory-api) is still
  mentioned in reports-scraper's own `AGENTS.md`. `--blind` removes the
  producers' files and the declared links; the `AGENTS.md` files stay.
- **Isolation is by convention.** The impact session runs in a clean copy and
  is told to stay inside it, and the transcript audit checks that it did. The
  CLI does not sandbox reads.
- **Local only.** No GitHub workflow or pull requests in this version.
  Cross-repo checkout in CI would need a token or GitHub App with read access
  to the consumer repos.
- **Author's environment.** Runs used the author's own Droid configuration
  (user-level settings and plugins load into every session).

## Layout

```
repos/          six lab repos (become .workspace/<repo> git repos)
scenarios/      one patch and scenario.json per scenario
ground-truth/   frozen expectations (never copied into agent sessions)
workspace/      inventory.yaml, declared-links.yaml (given to the agent)
prompts/        impact.md, fix.md, check.md
scripts/        bootstrap.sh, verify.sh, impact.sh, fix.sh, score.mjs, check-fingerprints.sh
runs/           recorded runs, SUMMARY.md, NOTES.md
```

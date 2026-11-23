// verify: run every repo's real tests against a candidate producer change.
//
//   node scripts/lib/verify.mjs <scenario|main> [--workspace DIR] [--out DIR]
//
// Library scenarios: pack the candidate from the producer branch, install it in
// each consumer (pinned ones too), run tests, restore the baseline install.
// Service and database scenarios: check out the producer branch (consumers
// load it from the sibling checkout) and run every repo's tests.
// verify.json records the manifest (every repo's commit) it tested, so an
// impact run can be matched to the exact revision that was proven.
import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import semver from 'semver';
import {
  HUB, REPOS, RUNS, git, labEnv, loadScenario, loadTruth, manifest, must, parseArgs, parseTestOutput, redact, sh, stamp, truthSha256, workspaceDir, writeRun, writeRunJson,
} from './common.mjs';

const { positional, opts } = parseArgs(process.argv.slice(2));
const id = positional[0];
if (!id) {
  console.error('usage: verify.sh <scenario|main> [--workspace DIR]');
  process.exit(2);
}
const ws = workspaceDir(opts);
const env = labEnv(ws);
const started = new Date();
const runDir = opts.out ?? join(RUNS, `${stamp(started)}-${id}-verify`);
mkdirSync(join(runDir, 'logs'), { recursive: true });

for (const repo of REPOS) {
  const dir = join(ws, repo);
  if (!existsSync(dir)) throw new Error(`missing ${repo} in the workspace; run scripts/bootstrap.sh first`);
  const branch = git(dir, 'rev-parse', '--abbrev-ref', 'HEAD');
  const dirty = git(dir, 'status', '--porcelain');
  if (branch !== 'main' || dirty) throw new Error(`${repo} must be on a clean main (on ${branch}${dirty ? ', dirty' : ''})`);
}

const scenario = id === 'main' ? null : loadScenario(id);
const tested = manifest(ws, scenario);

const pkgJson = (dir) => JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8'));
const depRange = (dir, name) => {
  const p = pkgJson(dir);
  return p.dependencies?.[name] ?? p.devDependencies?.[name] ?? null;
};
const installedVersion = (dir, name) => {
  const f = join(dir, 'node_modules', name, 'package.json');
  return existsSync(f) ? JSON.parse(readFileSync(f, 'utf8')).version : null;
};
const npmInstallTarball = (dir, tgz) =>
  must('npm', ['install', '--no-save', '--no-audit', '--no-fund', '--loglevel=error', tgz], { cwd: dir, env });

const logs = {};
function runTests(repo, dir, label) {
  const t0 = Date.now();
  const r = sh('npm', ['test'], { cwd: dir, env, timeout: 10 * 60 * 1000 });
  const log = `logs/${repo}${label ? `-${label}` : ''}.log`;
  logs[log] = r.output;
  writeRun(join(runDir, log), r.output, ws);
  return { result: r.code === 0 ? 'pass' : 'fail', exitCode: r.code, durationMs: Date.now() - t0, ...parseTestOutput(redact(r.output, ws)), log };
}

const results = [];
let candidate = null;

if (!scenario) {
  for (const repo of REPOS) results.push({ repo, role: 'baseline', ...runTests(repo, join(ws, repo)) });
} else {
  const pdir = join(ws, scenario.producer);
  if (scenario.kind === 'library') {
    const pkgName = pkgJson(pdir).name;
    const candidateVersion = JSON.parse(git(pdir, 'show', `${scenario.branch}:package.json`)).version;
    git(pdir, 'checkout', '-q', scenario.branch);
    try {
      must('npm', ['pack', '--silent', '--pack-destination', join(ws, '.packages')], { cwd: pdir, env: { ...env, NODE_OPTIONS: '--disable-warning=ExperimentalWarning' } });
      sh('rm', ['-rf', join(pdir, 'dist')]);
      results.push({ repo: scenario.producer, role: 'producer', candidateTested: `${scenario.branch} (${candidateVersion})`, ...runTests(scenario.producer, pdir) });
    } finally {
      git(pdir, 'checkout', '-q', 'main');
    }
    const tarball = (v) => join(ws, '.packages', `${pkgName.replace(/^@/, '').replace('/', '-')}-${v}.tgz`);
    candidate = { package: pkgName, version: candidateVersion, tarball: basename(tarball(candidateVersion)) };
    for (const repo of REPOS.filter((r) => r !== scenario.producer)) {
      const dir = join(ws, repo);
      const range = depRange(dir, pkgName);
      if (!range) {
        results.push({ repo, role: 'not-a-consumer', dependsOnProducer: false, ...runTests(repo, dir) });
        continue;
      }
      const installed = installedVersion(dir, pkgName);
      npmInstallTarball(dir, tarball(candidateVersion));
      let test;
      try {
        test = runTests(repo, dir);
      } finally {
        npmInstallTarball(dir, tarball(installed));
      }
      results.push({
        repo,
        role: 'consumer',
        dependsOnProducer: true,
        declaredRange: range,
        installedVersion: installed,
        candidateTested: candidateVersion,
        candidateInDeclaredRange: semver.satisfies(candidateVersion, range),
        ...test,
      });
    }
  } else {
    candidate = { branch: scenario.branch, commit: tested.repos[scenario.producer].branch.commit };
    git(pdir, 'checkout', '-q', scenario.branch);
    try {
      for (const repo of REPOS) {
        const role = repo === scenario.producer ? 'producer' : 'other';
        results.push({ repo, role, candidateTested: `${scenario.producer}@${scenario.branch}`, ...runTests(repo, join(ws, repo)) });
      }
    } finally {
      git(pdir, 'checkout', '-q', 'main');
    }
  }
}

// Compare with frozen ground truth (or, for main, expect everything green).
const truth = scenario ? loadTruth(id) : null;
for (const r of results) {
  if (!scenario) {
    r.expected = 'pass';
  } else if (truth?.repos?.[r.repo]) {
    const t = truth.repos[r.repo];
    r.expected = t.candidate_tests;
    if (t.error_contains) {
      r.expectedError = t.error_contains;
      r.expectedErrorFound = logs[r.log].includes(t.error_contains);
    }
  }
  r.matchesTruth = r.expected === undefined ? null : r.expected === r.result && r.expectedErrorFound !== false;
}

const report = {
  scenario: id,
  title: scenario?.title ?? 'baseline: every repo on main',
  producer: scenario?.producer ?? null,
  branch: scenario?.branch ?? null,
  candidate,
  manifest: tested,
  truthSha256: truthSha256(),
  workspace: ws,
  startedAt: started.toISOString(),
  durationMs: Date.now() - started.getTime(),
  node: process.version,
  repos: results,
  truthMatch: results.every((r) => r.matchesTruth === true),
};
writeRunJson(join(runDir, 'verify.json'), report, ws);

console.log(`verify ${id}: ${report.title}`);
for (const r of results) {
  const extra = r.declaredRange ? ` declared ${r.declaredRange}, installed ${r.installedVersion}, candidate ${r.candidateTested}${r.candidateInDeclaredRange ? '' : ' (outside range)'}` : '';
  console.log(`  ${r.result.toUpperCase().padEnd(4)} ${r.repo.padEnd(16)} ${r.role.padEnd(15)} expected ${r.expected ?? '?'}${r.matchesTruth ? '' : '  <-- MISMATCH'}${extra}`);
  if (r.result === 'fail') console.log(`       ${(r.errors[0] ?? r.failingTests[0] ?? '').slice(0, 160)}`);
}
console.log(`truth match: ${report.truthMatch ? 'YES' : 'NO'}   (${redact(runDir, ws)}/verify.json)`);
process.exit(report.truthMatch ? 0 : 1);

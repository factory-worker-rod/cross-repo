// fix: one droid exec per affected consumer, each in its own git worktree and
// branch, then a separate checker session (no --auto flag).
//
//   node scripts/lib/fix.mjs <scenario> [--workspace DIR] [--only-failing] [--model ID] [--suffix TAG] [--keep]
//
// Targets come from the newest verify run whose manifest matches the current
// workspace (not from ground truth): every repo whose tests failed on the
// candidate, plus, for library scenarios, every consumer whose declared range
// excludes the candidate (version-only bumps). --only-failing keeps just the
// failing ones. Rerunnable: stale worktrees are removed and fix branches are
// reset to main with `worktree add -B`. One failed session does not stop the
// others; the checker reviews whatever succeeded. Temp dirs are deleted at the
// end unless --keep.
import { copyFileSync, existsSync, mkdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import semver from 'semver';
import {
  HUB, RUNS, TMP, agentEnv, auditTranscript, droidVersion, extractJsonBlock, git, labEnv, loadScenario, makeTmp, manifest, matchingVerify, must, parseArgs, parseTestOutput, readJson, redact, run, sessionInfo, sh, stamp, workspaceDir, writeRun, writeRunJson,
} from './common.mjs';

const { positional, opts } = parseArgs(process.argv.slice(2));
const id = positional[0];
if (!id) {
  console.error('usage: fix.sh <scenario> [--only-failing] [--model ID] [--workspace DIR] [--keep]');
  process.exit(2);
}
const scenario = loadScenario(id);
const ws = workspaceDir(opts);
const current = manifest(ws, scenario);
const verifyDir = matchingVerify(id, current);
if (!verifyDir) throw new Error(`no verify run for ${id} matches the current workspace; run scripts/verify.sh ${id} first`);
const verify = readJson(join(verifyDir, 'verify.json'));
const started = new Date();
const runDir = join(RUNS, `${stamp(started)}-${id}-fix`);
mkdirSync(join(runDir, 'logs'), { recursive: true });
const suffix = opts.suffix ? `-${opts.suffix}` : '';
const isLibrary = scenario.kind === 'library';

const targets = verify.repos.filter((r) => r.repo !== scenario.producer && (r.result === 'fail' || (!opts['only-failing'] && isLibrary && r.dependsOnProducer && r.candidateInDeclaredRange === false)));
console.log(`fix ${id}: targets from ${redact(verifyDir, ws)}: ${targets.map((t) => `${t.repo} (${t.result === 'fail' ? 'fails' : 'version bump'})`).join(', ')}`);

/** Remove worktrees left by earlier runs (same fix branch, or under an old fix temp root), then prune. */
function cleanStaleWorktrees(repoDir, branchRef) {
  const list = git(repoDir, 'worktree', 'list', '--porcelain').split('\n\n');
  for (const block of list) {
    const path = (block.match(/^worktree (.+)$/m) ?? [])[1];
    const branch = (block.match(/^branch (.+)$/m) ?? [])[1];
    if (!path || path === repoDir) continue;
    if (branch === branchRef || path.startsWith(join(TMP, `crlab-fix-${id}-`))) {
      sh('git', ['-C', repoDir, 'worktree', 'remove', '--force', path]);
      rmSync(path, { recursive: true, force: true });
    }
  }
  git(repoDir, 'worktree', 'prune');
}

// Fix root lives in the temp dir, outside the hub.
const root = makeTmp(`crlab-fix-${id}-`);
symlinkSync(join(ws, '.packages'), join(root, '.packages'));
const producerDiff = git(join(ws, scenario.producer), 'diff', `main...${scenario.branch}`) + '\n';
writeFileSync(join(root, 'CHANGE.diff'), producerDiff);
writeRun(join(runDir, 'CHANGE.diff'), producerDiff, ws);

let env = labEnv(ws, { ACME_PACKAGES_DIR: join(root, '.packages') });
let howTo;
let candidateVersion = null;
let candidateTarball = null;
let candidateWorktree = null;
if (isLibrary) {
  candidateVersion = verify.candidate.version;
  candidateTarball = join(ws, '.packages', verify.candidate.tarball.split('/').pop());
  howTo = `install the candidate package from the workspace feed with \`npm install --no-save "$ACME_PACKAGES_DIR/${candidateTarball.split('/').pop()}"\` (ACME_PACKAGES_DIR is set to ${join(root, '.packages')}), and change the declared range in package.json so it accepts ${candidateVersion}.`;
} else {
  const pdir = join(ws, scenario.producer);
  cleanStaleWorktrees(pdir, null);
  candidateWorktree = join(root, `${scenario.producer}-candidate`);
  git(pdir, 'worktree', 'add', '-q', '--detach', candidateWorktree, scenario.branch);
  const key = scenario.producer === 'inventory-db' ? 'INVENTORY_DB_DIR' : 'INVENTORY_API_DIR';
  env = labEnv(ws, { ACME_PACKAGES_DIR: join(root, '.packages'), [key]: candidateWorktree });
  if (existsSync(join(pdir, 'node_modules'))) symlinkSync(join(pdir, 'node_modules'), join(candidateWorktree, 'node_modules'));
  howTo = `the candidate ${scenario.producer} is checked out at ${candidateWorktree} and ${key} already points there, so this repository's tests run against it.`;
}

// Prepare one worktree per target. A setup failure is recorded and skips only that target.
const template = readFileSync(join(HUB, 'prompts', 'fix.md'), 'utf8');
const sessions = [];
const failures = [];
for (const t of targets) {
  const branch = `fix/${id}-${t.repo}${suffix}`;
  const wt = join(root, t.repo);
  const repoDir = join(ws, t.repo);
  try {
    cleanStaleWorktrees(repoDir, `refs/heads/${branch}`);
    git(repoDir, 'worktree', 'add', '-q', '-B', branch, wt, 'main');
    if (t.dependsOnProducer && t.installedVersion) {
      must('npm', ['install', '--no-save', '--no-audit', '--no-fund', '--loglevel=error', join(ws, '.packages', `acme-units-${t.installedVersion}.tgz`)], { cwd: wt, env });
    } else if (existsSync(join(repoDir, 'node_modules'))) {
      must('npm', ['install', '--no-audit', '--no-fund', '--loglevel=error'], { cwd: wt, env });
    }
    const summary = t.result === 'fail'
      ? `Its tests FAIL against the candidate. Failing tests: ${t.failingTests.join('; ') || 'n/a'}. Errors: ${t.errors.slice(0, 3).join(' | ') || 'n/a'}.`
      : `Its tests PASS against the candidate, but its declared range \`${t.declaredRange}\` does not accept ${candidateVersion}.`;
    const prompt = template
      .replaceAll('{{REPO}}', t.repo)
      .replaceAll('{{BRANCH}}', branch)
      .replaceAll('{{CHANGE_TITLE}}', scenario.title)
      .replaceAll('{{PRODUCER}}', scenario.producer)
      .replaceAll('{{PRODUCER_BRANCH}}', scenario.branch)
      .replaceAll('{{CHANGE_DIFF}}', join(root, 'CHANGE.diff'))
      .replaceAll('{{HOW_TO_GET_CANDIDATE}}', howTo)
      .replaceAll('{{VERIFY_SUMMARY}}', summary);
    const promptFile = join(root, `${t.repo}.prompt.md`);
    writeFileSync(promptFile, prompt);
    writeRun(join(runDir, 'prompts', `${t.repo}.md`), prompt.replaceAll(root, '<fix-root>'), ws);
    sessions.push({ target: t, branch, wt, repoDir, promptFile });
  } catch (err) {
    failures.push({ repo: t.repo, branch, stage: 'setup', error: String(err.message ?? err).slice(0, 2000) });
  }
}

console.log(`  fix root ${redact(root, ws)}; starting ${sessions.length} droid exec --auto medium sessions in parallel`);
const markers = [join(HUB, 'ground-truth'), join(HUB, 'runs'), join(HUB, 'scenarios'), 'ground-truth/'];
async function runSession(s) {
  const args = ['exec', '--auto', 'medium', '-o', 'json', '-f', s.promptFile, '--cwd', s.wt];
  if (opts.model) args.push('-m', opts.model);
  const t0 = Date.now();
  const r = await run('droid', args, { cwd: s.wt, env, timeoutMs: 45 * 60 * 1000 });
  const wallMs = Date.now() - t0;
  writeRun(join(runDir, 'logs', `${s.target.repo}-droid.json`), r.stdout, ws);
  if (r.stderr) writeRun(join(runDir, 'logs', `${s.target.repo}-droid-stderr.log`), r.stderr, ws);
  let res = null;
  try {
    res = JSON.parse(r.stdout.trim().split('\n').filter(Boolean).pop());
  } catch {
    // recorded as null
  }
  const info = sessionInfo(res?.session_id);
  const audit = auditTranscript(info?.transcript, markers);
  writeRunJson(join(runDir, 'logs', `${s.target.repo}-audit.json`), audit, ws);
  if (r.code !== 0 || res?.is_error) throw new Error(`droid exec exit ${r.code}${res?.is_error ? `, is_error: ${String(res.result).slice(0, 300)}` : ''}`);
  // The harness commits whatever the session left in the working tree.
  let commit = null;
  if (git(s.wt, 'status', '--porcelain')) {
    git(s.wt, 'add', '-A');
    must('git', ['-C', s.wt, 'commit', '-q', '-m', `fix(${id}): adopt ${scenario.title.split(':')[0]} in ${s.target.repo}`, '-m', 'Changes made by droid exec --auto medium; committed by scripts/fix.sh.', '-m', 'Co-authored-by: factory-droid[bot] <138933559+factory-droid[bot]@users.noreply.github.com>']);
    commit = git(s.wt, 'rev-parse', '--short', 'HEAD');
  }
  const diff = git(s.wt, 'diff', 'main...HEAD');
  writeRun(join(runDir, 'diffs', `${s.target.repo}.diff`), diff + '\n', ws);
  const files = git(s.wt, 'diff', '--name-only', 'main...HEAD').split('\n').filter(Boolean);
  console.log(`  ${s.target.repo}: exit ${r.code}, ${(wallMs / 60000).toFixed(2)} min, credits ${res?.usage?.factory_credits ?? '?'}, files ${files.join(' ') || '(none)'}`);
  return {
    repo: s.target.repo,
    branch: s.branch,
    reason: s.target.result === 'fail' ? 'tests failed on candidate' : 'declared range excludes candidate',
    exitCode: r.code,
    minutes: +(wallMs / 60000).toFixed(2),
    numTurns: res?.num_turns ?? null,
    sessionId: res?.session_id ?? null,
    model: info?.model ?? opts.model ?? null,
    reasoningEffort: info?.reasoningEffort ?? null,
    autonomyMode: info?.autonomyMode ?? null,
    usage: res?.usage ?? null,
    factoryCredits: res?.usage?.factory_credits ?? null,
    finalMessage: res?.result ?? null,
    commit,
    filesChanged: files,
    auditFlagged: audit.available ? audit.flagged.length : null,
  };
}
const settled = await Promise.allSettled(sessions.map(runSession));
const succeeded = [];
const fixResults = [];
settled.forEach((s, i) => {
  if (s.status === 'fulfilled') {
    fixResults.push(s.value);
    succeeded.push(sessions[i]);
  } else {
    const f = { repo: sessions[i].target.repo, branch: sessions[i].branch, stage: 'session', error: String(s.reason?.message ?? s.reason).slice(0, 2000) };
    failures.push(f);
    console.log(`  ${f.repo}: FAILED (${f.error.split('\n')[0]})`);
  }
});

// Post-fix verification by the harness: fresh candidate install, range check, real tests.
const post = [];
for (const s of succeeded) {
  try {
    let inRange = null;
    if (isLibrary) {
      rmSync(join(s.wt, 'node_modules', '@acme', 'units'), { recursive: true, force: true });
      must('npm', ['install', '--no-save', '--no-audit', '--no-fund', '--loglevel=error', candidateTarball], { cwd: s.wt, env });
      const range = JSON.parse(readFileSync(join(s.wt, 'package.json'), 'utf8')).dependencies?.['@acme/units'];
      inRange = range ? semver.satisfies(candidateVersion, range) : null;
    }
    const r = sh('npm', ['test'], { cwd: s.wt, env, timeout: 10 * 60 * 1000 });
    writeRun(join(runDir, 'logs', `${s.target.repo}-post-fix-tests.log`), r.output, ws);
    post.push({ repo: s.target.repo, branch: s.branch, candidate: candidateVersion ?? scenario.branch, candidateInDeclaredRange: inRange, result: r.code === 0 ? 'pass' : 'fail', ...parseTestOutput(redact(r.output, ws)) });
  } catch (err) {
    post.push({ repo: s.target.repo, branch: s.branch, result: 'error', error: redact(String(err.message ?? err).slice(0, 2000), ws) });
  }
}
const postFix = { scenario: id, verifiedAt: new Date().toISOString(), manifest: current, repos: post };
writeRunJson(join(runDir, 'post-fix-verify.json'), postFix, ws);
for (const p of post) console.log(`  post-fix ${p.result.toUpperCase()} ${p.repo} (${p.pass ?? '?'}/${p.tests ?? '?'} tests${p.candidateInDeclaredRange === false ? ', range still excludes candidate' : ''})`);

// Checker: a separate session (no --auto) over a clean copy of every successful fix branch.
let checker = { skipped: true, reason: 'no successful fix sessions' };
let parsed = { json: null };
let check = null;
let checkPrompt = null;
if (succeeded.length) {
  check = makeTmp(`crlab-check-${id}-`);
  for (const s of succeeded) {
    const dst = join(check, s.target.repo);
    must('git', ['clone', '-q', '--no-local', '--single-branch', '--branch', 'main', s.repoDir, dst]);
    git(dst, 'fetch', '-q', s.repoDir, `${s.branch}:${s.branch}`);
    git(dst, 'checkout', '-q', s.branch);
    git(dst, 'remote', 'remove', 'origin');
  }
  const pdst = join(check, scenario.producer);
  if (!existsSync(pdst)) {
    must('git', ['clone', '-q', '--no-local', '--single-branch', '--branch', 'main', join(ws, scenario.producer), pdst]);
    git(pdst, 'fetch', '-q', join(ws, scenario.producer), `${scenario.branch}:${scenario.branch}`);
    git(pdst, 'checkout', '-q', scenario.branch);
    git(pdst, 'remote', 'remove', 'origin');
  }
  mkdirSync(join(check, 'fixes'));
  mkdirSync(join(check, 'workspace'));
  for (const s of succeeded) copyFileSync(join(runDir, 'diffs', `${s.target.repo}.diff`), join(check, 'fixes', `${s.target.repo}.diff`));
  for (const f of ['inventory.yaml', 'declared-links.yaml']) copyFileSync(join(HUB, 'workspace', f), join(check, 'workspace', f));
  copyFileSync(join(root, 'CHANGE.diff'), join(check, 'CHANGE.diff'));
  writeFileSync(join(check, 'CHANGE.md'), `# Producer change\n\n- Repository: \`${scenario.producer}\`, branch \`${scenario.branch}\`\n- ${scenario.title}\n- Fix branches: ${succeeded.map((s) => `\`${s.target.repo}\`: \`${s.branch}\``).join(', ')}\n`);
  writeFileSync(join(check, 'post-fix-verify.json'), JSON.stringify(postFix, null, 2) + '\n');
  checkPrompt = `${check}.prompt.md`;
  writeFileSync(checkPrompt, readFileSync(join(HUB, 'prompts', 'check.md'), 'utf8').replaceAll('{{PRODUCER}}', scenario.producer));
  const cargs = ['exec', '-o', 'json', '-f', checkPrompt, '--cwd', check];
  if (opts['checker-model']) cargs.push('-m', opts['checker-model']);
  console.log('  checker: droid exec -o json (no --auto) over a clean copy of the fix branches');
  const c0 = Date.now();
  const cr = await run('droid', cargs, { cwd: check, env: agentEnv(), timeoutMs: 45 * 60 * 1000 });
  const checkWall = Date.now() - c0;
  writeRun(join(runDir, 'logs', 'checker-droid.json'), cr.stdout, ws);
  let cres = null;
  try {
    cres = JSON.parse(cr.stdout.trim().split('\n').filter(Boolean).pop());
  } catch {
    // recorded as null
  }
  parsed = extractJsonBlock(cres?.result ?? '');
  writeRun(join(runDir, 'CHECK.md'), parsed.markdown, ws);
  if (parsed.json) writeRunJson(join(runDir, 'check.json'), parsed.json, ws);
  const cinfo = sessionInfo(cres?.session_id);
  const caudit = auditTranscript(cinfo?.transcript, markers);
  writeRunJson(join(runDir, 'logs', 'checker-audit.json'), caudit, ws);
  checker = {
    exitCode: cr.code,
    minutes: +(checkWall / 60000).toFixed(2),
    sessionId: cres?.session_id ?? null,
    model: cinfo?.model ?? null,
    reasoningEffort: cinfo?.reasoningEffort ?? null,
    autonomyMode: cinfo?.autonomyMode ?? null,
    usage: cres?.usage ?? null,
    factoryCredits: cres?.usage?.factory_credits ?? null,
    parseError: parsed.error ?? null,
    auditFlagged: caudit.available ? caudit.flagged.length : null,
  };
}

// Clean up temp dirs (worktree registrations first) unless --keep.
if (!opts.keep) {
  for (const s of sessions) sh('git', ['-C', s.repoDir, 'worktree', 'remove', '--force', s.wt]);
  if (candidateWorktree) sh('git', ['-C', join(ws, scenario.producer), 'worktree', 'remove', '--force', candidateWorktree]);
  for (const s of sessions) git(s.repoDir, 'worktree', 'prune');
  rmSync(root, { recursive: true, force: true });
  if (check) rmSync(check, { recursive: true, force: true });
  if (checkPrompt) rmSync(checkPrompt, { force: true });
}

const summary = {
  scenario: id,
  startedAt: started.toISOString(),
  totalMinutes: +((Date.now() - started.getTime()) / 60000).toFixed(2),
  droidVersion: droidVersion(),
  verifyUsed: verifyDir,
  manifest: current,
  targets: targets.map((t) => t.repo),
  fixes: fixResults.map((f) => ({ ...f, postFix: post.find((p) => p.repo === f.repo)?.result ?? null, checker: parsed.json?.branches?.find((b) => b.repo === f.repo)?.verdict ?? null })),
  failures,
  checker,
  tempDirsKept: !!opts.keep,
};
writeRunJson(join(runDir, 'fix.json'), summary, ws);
for (const f of summary.fixes) console.log(`  ${f.repo.padEnd(16)} ${f.branch.padEnd(30)} post-fix ${f.postFix}  checker ${f.checker}`);
if (failures.length) console.log(`  failures: ${failures.map((f) => `${f.repo} (${f.stage})`).join(', ')}`);
if (!checker.skipped) console.log(`  checker: exit ${checker.exitCode}, ${checker.minutes} min, credits ${checker.factoryCredits}`);
console.log(`  ${redact(runDir, ws)}`);
process.exit(failures.length ? 1 : 0);

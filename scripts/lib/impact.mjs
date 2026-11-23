// impact: ask Droid (headless, no --auto flag) which repos a proposed change affects.
//
//   node scripts/lib/impact.mjs <scenario> [--blind] [--workspace DIR] [--model ID] [--label NAME] [--keep]
//
// Builds a clean copy in the temp dir: one fresh git repo per workspace repo
// (main everywhere, plus the change branch in the producer), CHANGE.md,
// CHANGE.diff and workspace/inventory.yaml. No ground truth, runs, scenarios
// or hub README.
//
// guided (default): repos as committed, plus workspace/declared-links.yaml.
// --blind: every consumers.yaml, every .factory/ directory and
//          workspace/declared-links.yaml are left out, from the files and from
//          git history. Per-repo AGENTS.md and README files stay.
import { copyFileSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join } from 'node:path';
import {
  HUB, REPOS, RUNS, agentEnv, auditTranscript, droidVersion, exportTree, extractJsonBlock, git, loadScenario, makeTmp, manifest, must, parseArgs, redact, run, sessionInfo, stamp, truthSha256, workspaceDir, writeRun, writeRunJson,
} from './common.mjs';

const { positional, opts } = parseArgs(process.argv.slice(2));
const id = positional[0];
if (!id) {
  console.error('usage: impact.sh <scenario> [--blind] [--model ID] [--workspace DIR]');
  process.exit(2);
}
const scenario = loadScenario(id);
const ws = workspaceDir(opts);
const mode = opts.blind ? 'blind' : 'guided';
const exclude = mode === 'blind' ? ['consumers.yaml', '.factory'] : [];
const started = new Date();
const runDir = join(RUNS, `${stamp(started)}-${id}-impact-${mode}${opts.label ? `-${opts.label}` : ''}`);
mkdirSync(runDir, { recursive: true });
const analyzed = manifest(ws, scenario);

// 1. Clean copy: fresh repos rebuilt from the workspace trees.
const clean = makeTmp(`crlab-impact-${id}-${mode}-`);
const subjectOf = (dir, rev) => git(dir, 'log', '-1', '--format=%s', rev);
for (const repo of REPOS) {
  const src = join(ws, repo);
  const dst = join(clean, repo);
  exportTree(src, 'main', dst, exclude);
  git(dst, 'init', '-q', '-b', 'main');
  git(dst, 'add', '-A');
  git(dst, 'commit', '-q', '-m', subjectOf(src, 'main'));
  if (repo === scenario.producer) {
    git(dst, 'checkout', '-q', '-b', scenario.branch);
    git(dst, 'rm', '-rq', '.');
    exportTree(src, scenario.branch, dst, exclude);
    git(dst, 'add', '-A');
    git(dst, 'commit', '-q', '-m', subjectOf(src, scenario.branch));
  }
}
const pdir = join(clean, scenario.producer);
const diff = git(pdir, 'diff', `main...${scenario.branch}`);
writeFileSync(join(clean, 'CHANGE.diff'), diff + '\n');
writeFileSync(
  join(clean, 'CHANGE.md'),
  `# Proposed change\n\n- Repository: \`${scenario.producer}\` (directory \`${scenario.producer}/\`)\n- Branch: \`${scenario.branch}\` (checked out), base \`main\`\n- Commit: ${subjectOf(pdir, scenario.branch)}\n- Diff: \`CHANGE.diff\`\n`,
);
mkdirSync(join(clean, 'workspace'));
const workspaceFiles = mode === 'blind' ? ['inventory.yaml'] : ['inventory.yaml', 'declared-links.yaml'];
for (const f of workspaceFiles) copyFileSync(join(HUB, 'workspace', f), join(clean, 'workspace', f));
copyFileSync(join(clean, 'CHANGE.diff'), join(runDir, 'CHANGE.diff'));
copyFileSync(join(clean, 'CHANGE.md'), join(runDir, 'CHANGE.md'));
const listing = must('find', ['.', '-path', './*/.git', '-prune', '-o', '-type', 'f', '-print'], { cwd: clean }).split('\n').filter(Boolean).sort();
writeRun(join(runDir, 'clean-copy-files.txt'), listing.join('\n') + '\n', ws);

// 2. Droid with no --auto flag and an allowlisted environment. The prompt is
// copied next to (not into) the clean copy so no hub path reaches the session.
const promptFile = join(HUB, 'prompts', 'impact.md');
const promptCopy = `${clean}.prompt.md`;
copyFileSync(promptFile, promptCopy);
const args = ['exec', '-o', 'json', '-f', promptCopy, '--cwd', clean];
if (opts.model) args.push('-m', opts.model);
console.log(`impact ${id} (${mode}): clean copy ${redact(clean, ws)}`);
const t0 = Date.now();
const r = await run('droid', args, { cwd: clean, env: agentEnv(), timeoutMs: 60 * 60 * 1000 });
const wallMs = Date.now() - t0;
writeRun(join(runDir, 'droid-stdout.json'), r.stdout, ws);
if (r.stderr) writeRun(join(runDir, 'droid-stderr.log'), r.stderr, ws);

let result = null;
try {
  result = JSON.parse(r.stdout.trim().split('\n').filter(Boolean).pop());
} catch {
  // leave null; recorded below
}
const { json, markdown, error } = extractJsonBlock(result?.result ?? '');
const harness = { mode, excluded: mode === 'blind' ? ['*/consumers.yaml', '*/.factory/', 'workspace/declared-links.yaml'] : [], manifest: analyzed, truthSha256: truthSha256() };
writeRun(join(runDir, 'IMPACT.md'), markdown, ws);
if (json) writeRunJson(join(runDir, 'impact.json'), { ...json, _harness: harness }, ws);

const info = sessionInfo(result?.session_id);
const audit = auditTranscript(info?.transcript, [HUB, ws, 'ground-truth', '/runs/', '.workspace', ...(mode === 'blind' ? ['consumers.yaml', 'declared-links'] : [])]);
writeRunJson(join(runDir, 'audit.json'), audit, ws);

const meta = {
  scenario: id,
  kind: 'impact',
  mode,
  producer: scenario.producer,
  branch: scenario.branch,
  startedAt: started.toISOString(),
  wallMs,
  minutes: +(wallMs / 60000).toFixed(2),
  droidVersion: droidVersion(),
  command: `droid ${args.join(' ').replaceAll(clean, '<clean-copy>')}`,
  promptSha256: createHash('sha256').update(readFileSync(promptFile)).digest('hex'),
  model: info?.model ?? opts.model ?? null,
  modelSource: info?.model ? 'session settings written by droid' : opts.model ? '--model flag' : 'unknown',
  reasoningEffort: info?.reasoningEffort ?? null,
  autonomyMode: info?.autonomyMode ?? null,
  exitCode: r.code,
  isError: result?.is_error ?? null,
  durationMs: result?.duration_ms ?? null,
  numTurns: result?.num_turns ?? null,
  sessionId: result?.session_id ?? null,
  usage: result?.usage ?? null,
  factoryCredits: result?.usage?.factory_credits ?? null,
  parseError: error ?? null,
  ...harness,
  auditFlagged: audit.available ? audit.flagged.length : null,
  cleanCopyKept: !!opts.keep,
};
writeRunJson(join(runDir, 'run.json'), meta, ws);

if (!opts.keep) {
  rmSync(clean, { recursive: true, force: true });
  rmSync(promptCopy, { force: true });
}
console.log(`  exit ${r.code}, ${meta.minutes} min, model ${meta.model}, credits ${meta.factoryCredits}, tool calls ${audit.toolCalls ?? '?'}, flagged ${meta.auditFlagged}`);
if (error) console.log(`  PARSE ERROR: ${error}`);
console.log(`  ${redact(runDir, ws)}`);
if (!json) process.exit(1);

// 3. Score right away.
const s = await run('node', [join(HUB, 'scripts', 'score.mjs'), runDir, ...(opts.workspace ? ['--workspace', ws] : [])], { cwd: HUB, env: agentEnv() });
process.stdout.write(s.stdout + s.stderr);

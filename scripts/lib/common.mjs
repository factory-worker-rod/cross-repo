// Shared helpers for the lab scripts (Node 24, no build step).
import { spawn, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir, userInfo } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import YAML from 'yaml';

// Real paths everywhere: on macOS /tmp and $TMPDIR are symlinks, and transcripts record real paths.
export const HUB = realpathSync(resolve(dirname(fileURLToPath(import.meta.url)), '../..'));
export const TMP = realpathSync(tmpdir());
export const REPOS = YAML.parse(readFileSync(join(HUB, 'workspace/inventory.yaml'), 'utf8')).repos.map((r) => r.name);
export const RUNS = join(HUB, 'runs');
export const VERDICTS = ['breaks', 'must-change-first', 'needs-version-bump', 'fine'];

export function parseArgs(argv) {
  const positional = [];
  const opts = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a.startsWith('--')) {
      const key = a.slice(2);
      const next = argv[i + 1];
      if (next === undefined || next.startsWith('--')) opts[key] = true;
      else opts[key] = argv[++i];
    } else positional.push(a);
  }
  return { positional, opts };
}

export function workspaceDir(opts) {
  const ws = resolve(opts.workspace ?? process.env.LAB_WORKSPACE ?? join(HUB, '.workspace'));
  return existsSync(ws) ? realpathSync(ws) : ws;
}

export function makeTmp(prefix) {
  return realpathSync(mkdtempSync(join(TMP, prefix)));
}

export function stamp(date = new Date()) {
  return date.toISOString().replace(/[-:]/g, '').replace(/\.\d+Z$/, 'Z');
}

export function loadScenario(id) {
  const file = join(HUB, 'scenarios', id, 'scenario.json');
  if (!existsSync(file)) throw new Error(`unknown scenario ${id} (no scenarios/${id}/scenario.json)`);
  return JSON.parse(readFileSync(file, 'utf8'));
}

/** Ground truth lives in ground-truth/<base>.yaml, keyed by case id (S3a, S3b live in S3.yaml). */
export function loadTruth(id) {
  const file = join(HUB, 'ground-truth', `${id.replace(/[a-z]$/, '')}.yaml`);
  if (!existsSync(file)) return null;
  return YAML.parse(readFileSync(file, 'utf8'))[id] ?? null;
}

/** Line ranges for call-site citation checks (added after the freeze; never used for verdicts). */
export function loadCallSiteLines(id) {
  const file = join(HUB, 'ground-truth', 'call-sites.lines.yaml');
  if (!existsSync(file)) return [];
  return YAML.parse(readFileSync(file, 'utf8'))?.[id]?.call_sites ?? [];
}

/** sha256 of every top-level ground-truth YAML file, recorded in each run. */
export function truthSha256() {
  const dir = join(HUB, 'ground-truth');
  const out = {};
  for (const f of readdirSync(dir).sort()) {
    const p = join(dir, f);
    if (f.endsWith('.yaml') && statSync(p).isFile()) out[`ground-truth/${f}`] = createHash('sha256').update(readFileSync(p)).digest('hex');
  }
  return out;
}

export function sh(cmd, args, options = {}) {
  const r = spawnSync(cmd, args, { encoding: 'utf8', maxBuffer: 256 * 1024 * 1024, ...options });
  if (r.error) throw r.error;
  return { code: r.status, signal: r.signal, stdout: r.stdout ?? '', stderr: r.stderr ?? '', output: `${r.stdout ?? ''}${r.stderr ?? ''}` };
}

export function must(cmd, args, options = {}) {
  const r = sh(cmd, args, options);
  if (r.code !== 0) throw new Error(`${cmd} ${args.join(' ')} failed (${r.code}):\n${r.output}`);
  return r.stdout;
}

export function git(dir, ...args) {
  return must('git', ['-C', dir, ...args]).trim();
}

/** Copy the tree of `rev` (tracked files only) into dst, then delete excluded paths. */
export function exportTree(repoDir, rev, dst, exclude = []) {
  mkdirSync(dst, { recursive: true });
  const archive = spawnSync('git', ['-C', repoDir, 'archive', '--format=tar', rev], { maxBuffer: 512 * 1024 * 1024 });
  if (archive.status !== 0) throw new Error(`git archive ${rev} failed: ${archive.stderr}`);
  const untar = spawnSync('tar', ['-x', '-C', dst], { input: archive.stdout });
  if (untar.status !== 0) throw new Error(`tar failed: ${untar.stderr}`);
  for (const rel of exclude) rmSync(join(dst, rel), { recursive: true, force: true });
}

/** Async spawn that captures output; used to run droid sessions in parallel. */
export function run(cmd, args, options = {}) {
  return new Promise((done) => {
    const child = spawn(cmd, args, { ...options, stdio: ['ignore', 'pipe', 'pipe'] });
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (d) => (stdout += d));
    child.stderr.on('data', (d) => (stderr += d));
    const timer = options.timeoutMs ? setTimeout(() => child.kill('SIGTERM'), options.timeoutMs) : null;
    child.on('error', (err) => {
      if (timer) clearTimeout(timer);
      done({ code: null, signal: null, stdout, stderr: `${stderr}${err.message}` });
    });
    child.on('close', (code, signal) => {
      if (timer) clearTimeout(timer);
      done({ code, signal, stdout, stderr });
    });
  });
}

const ENV_ALLOWLIST = ['PATH', 'HOME', 'USER', 'LOGNAME', 'SHELL', 'LANG', 'LC_ALL', 'TERM', 'TMPDIR', 'FACTORY_API_KEY', 'NODE_OPTIONS'];

/** Minimal environment for every child process and agent session: an allowlist, nothing else. */
export function agentEnv(extra = {}) {
  const env = {};
  for (const key of ENV_ALLOWLIST) if (process.env[key] !== undefined) env[key] = process.env[key];
  return { ...env, NO_COLOR: '1', ...extra };
}

/** agentEnv plus what the repos' tests expect: sibling checkouts and the package feed. */
export function labEnv(ws, extra = {}) {
  return agentEnv({
    ACME_PACKAGES_DIR: join(ws, '.packages'),
    INVENTORY_DB_DIR: join(ws, 'inventory-db'),
    INVENTORY_API_DIR: join(ws, 'inventory-api'),
    ...extra,
  });
}

/**
 * Replace machine-specific absolute paths in anything written to runs/:
 * workspace -> <workspace>, hub -> <hub>, temp dir -> <tmp>, home -> <home>.
 */
export function redact(text, ws) {
  if (typeof text !== 'string') return text;
  const pairs = [];
  const add = (p, label) => {
    if (!p) return;
    pairs.push([p, label]);
    try {
      const real = realpathSync(p);
      if (real !== p) pairs.push([real, label]);
    } catch {
      // path may not exist any more
    }
  };
  if (ws) add(ws, '<workspace>');
  add(HUB, '<hub>');
  add(TMP, '<tmp>');
  add('/tmp', '<tmp>');
  add(homedir(), '<home>');
  pairs.sort((a, b) => b[0].length - a[0].length);
  let out = text;
  for (const [from, to] of pairs) out = out.split(from).join(to);
  const user = userInfo().username;
  if (user && user.length >= 6) out = out.replace(new RegExp(`(?<![\\w-])${user.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\w-])`, 'g'), '<user>');
  return out;
}

export function writeRun(file, content, ws) {
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, redact(content, ws));
}

export function writeRunJson(file, value, ws) {
  writeRun(file, JSON.stringify(value, null, 2) + '\n', ws);
}

export function readJson(file) {
  return JSON.parse(readFileSync(file, 'utf8'));
}

/**
 * The revision being tested or analysed: every repo's main commit, plus the
 * producer's change-branch commit for a scenario.
 */
export function manifest(ws, scenario = null) {
  const repos = {};
  for (const repo of REPOS) repos[repo] = { main: git(join(ws, repo), 'rev-parse', 'main') };
  if (scenario) repos[scenario.producer].branch = { name: scenario.branch, commit: git(join(ws, scenario.producer), 'rev-parse', scenario.branch) };
  return { scenario: scenario?.id ?? null, repos };
}

export function sameManifest(a, b) {
  if (!a?.repos || !b?.repos) return false;
  const key = (m) => JSON.stringify(Object.keys(m.repos).sort().map((r) => [r, m.repos[r].main, m.repos[r].branch?.commit ?? null]));
  return key(a) === key(b);
}

/** Run directories for a scenario and step, oldest first. */
export function runDirs(suffix) {
  if (!existsSync(RUNS)) return [];
  return readdirSync(RUNS).filter((d) => d.endsWith(suffix)).sort().map((d) => join(RUNS, d));
}

/** Newest verify run for `id` whose manifest matches `m`, or null. */
export function matchingVerify(id, m) {
  for (const dir of runDirs(`-${id}-verify`).reverse()) {
    const f = join(dir, 'verify.json');
    if (existsSync(f) && sameManifest(readJson(f).manifest, m)) return dir;
  }
  return null;
}

/** Summarise node:test spec output: counts, failing test names, first error lines. */
export function parseTestOutput(output) {
  const num = (label) => Number((output.match(new RegExp(`ℹ ${label} (\\d+)`)) ?? [])[1] ?? NaN);
  const failing = new Set();
  for (const m of output.matchAll(/^\s*✖ (.+?)(?: \(\d[\d.]*ms\))?$/gm)) {
    if (!/^failing tests:?$/.test(m[1])) failing.add(m[1].trim());
  }
  const errors = new Set();
  for (const line of output.split('\n')) {
    const t = line.trim();
    if (/(Error|error:|does not exist|does not provide|failed \(|status code)/.test(t) && !/^(at |✔|✖|ℹ|▶)/.test(t) && t.length < 400) {
      errors.add(t);
      if (errors.size >= 8) break;
    }
  }
  return { tests: num('tests'), pass: num('pass'), fail: num('fail'), failingTests: [...failing], errors: [...errors] };
}

/** Pull the last fenced ```json block out of an agent's final message. */
export function extractJsonBlock(text) {
  const blocks = [...text.matchAll(/```json\s*\n([\s\S]*?)\n```/g)];
  if (!blocks.length) return { json: null, markdown: text, error: 'no ```json block in result' };
  const last = blocks[blocks.length - 1];
  try {
    return { json: JSON.parse(last[1]), markdown: text.replace(last[0], '').trim() + '\n' };
  } catch (err) {
    return { json: null, markdown: text, error: `json block did not parse: ${err.message}` };
  }
}

/** Model, reasoning effort, autonomy and token usage recorded by droid for a session. */
export function sessionInfo(sessionId) {
  const root = join(homedir(), '.factory/sessions');
  if (!sessionId || !existsSync(root)) return null;
  for (const dir of readdirSync(root)) {
    const settings = join(root, dir, `${sessionId}.settings.json`);
    if (existsSync(settings)) {
      const s = readJson(settings);
      return {
        model: s.model,
        reasoningEffort: s.reasoningEffort,
        autonomyMode: s.autonomyMode,
        tokenUsage: s.inclusiveTokenUsage ?? s.tokenUsage,
        transcript: join(root, dir, `${sessionId}.jsonl`),
      };
    }
  }
  return null;
}

/**
 * List the tool calls in a session transcript (names and inputs only; no
 * system context is copied) and flag any input that mentions a marker path.
 */
export function auditTranscript(transcriptFile, markers) {
  if (!transcriptFile || !existsSync(transcriptFile)) return { available: false };
  const calls = [];
  const visit = (node) => {
    if (Array.isArray(node)) return node.forEach(visit);
    if (node && typeof node === 'object') {
      if (node.type === 'tool_use' && node.name) calls.push({ name: node.name, input: JSON.stringify(node.input ?? {}) });
      Object.values(node).forEach(visit);
    }
  };
  for (const line of readFileSync(transcriptFile, 'utf8').split('\n')) {
    if (!line.trim()) continue;
    try {
      visit(JSON.parse(line));
    } catch {
      // partial line at end of a live transcript
    }
  }
  const flagged = calls.filter((c) => markers.some((m) => c.input.includes(m)));
  return {
    available: true,
    toolCalls: calls.length,
    byTool: calls.reduce((acc, c) => ({ ...acc, [c.name]: (acc[c.name] ?? 0) + 1 }), {}),
    markers,
    flagged: flagged.map((c) => ({ name: c.name, input: c.input.slice(0, 600) })),
    calls: calls.map((c) => ({ name: c.name, input: c.input.slice(0, 400) })),
  };
}

export function droidVersion() {
  return sh('droid', ['--version'], { env: agentEnv() }).stdout.trim();
}

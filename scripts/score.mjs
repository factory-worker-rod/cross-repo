#!/usr/bin/env node
// score: compare an impact run with frozen ground truth.
//
//   node scripts/score.mjs <runDir> [--workspace DIR]
//
// - Verdict precision/recall: positives are repos whose verdict is `breaks` or
//   `must-change-first`. The report must list every repo in
//   workspace/inventory.yaml exactly once: a missing repo, a duplicate or an
//   invalid verdict counts as a wrong verdict (a miss if the truth is
//   positive); an unknown repo with a positive verdict is a false positive.
// - Citations: every evidence `file:line` is checked against the analysed
//   revision (the manifest recorded by impact.sh): the file must exist and
//   every cited line must be in range.
// - Call sites (S2): credited only when a valid citation falls inside a
//   line range from ground-truth/call-sites.lines.yaml.
// - Test-backed: only if a verify run with the same manifest exists.
// Writes <runDir>/score.json.
import { existsSync } from 'node:fs';
import { basename, join, resolve } from 'node:path';
import {
  REPOS, VERDICTS, loadCallSiteLines, loadTruth, matchingVerify, parseArgs, readJson, redact, sh, truthSha256, workspaceDir, writeRunJson,
} from './lib/common.mjs';

const { positional, opts } = parseArgs(process.argv.slice(2));
const runDir = resolve(positional[0] ?? '');
if (!positional[0] || !existsSync(join(runDir, 'impact.json'))) {
  console.error('usage: score.mjs <runDir containing impact.json>');
  process.exit(2);
}
const ws = workspaceDir(opts);
const meta = existsSync(join(runDir, 'run.json')) ? readJson(join(runDir, 'run.json')) : {};
const id = meta.scenario ?? basename(runDir).split('-')[1];
const truth = loadTruth(id);
if (!truth) throw new Error(`no ground truth for ${id}`);
const impact = readJson(join(runDir, 'impact.json'));
const analyzed = impact._harness?.manifest ?? meta.manifest ?? null;
const POSITIVE = new Set(['breaks', 'must-change-first']);
const norm = (v) => String(v ?? '').trim().toLowerCase();

// Coverage: exactly one entry per inventory repo.
const entries = Array.isArray(impact.repos) ? impact.repos : [];
const byRepo = new Map();
for (const e of entries) byRepo.set(e.repo, [...(byRepo.get(e.repo) ?? []), e]);
const coverage = {
  expected: REPOS.length,
  entries: entries.length,
  missing: REPOS.filter((r) => !byRepo.has(r)),
  duplicates: [...byRepo].filter(([r, list]) => REPOS.includes(r) && list.length > 1).map(([r]) => r),
  unknown: [...byRepo.keys()].filter((r) => !REPOS.includes(r)),
  invalidVerdicts: entries.filter((e) => !VERDICTS.includes(norm(e.verdict))).map((e) => ({ repo: e.repo, verdict: e.verdict ?? null })),
};
coverage.ok = !coverage.missing.length && !coverage.duplicates.length && !coverage.unknown.length && !coverage.invalidVerdicts.length;

const tp = [];
const fp = [];
const fn = [];
const verdicts = [];
for (const repo of REPOS) {
  const t = truth.repos[repo];
  const list = byRepo.get(repo) ?? [];
  let predicted;
  let predictedPositive = false;
  if (list.length === 0) predicted = 'missing';
  else if (list.length > 1) {
    predicted = 'duplicate';
    predictedPositive = list.some((e) => POSITIVE.has(norm(e.verdict)));
  } else if (!VERDICTS.includes(norm(list[0].verdict))) predicted = `invalid:${list[0].verdict}`;
  else {
    predicted = norm(list[0].verdict);
    predictedPositive = POSITIVE.has(predicted);
  }
  const truthPositive = POSITIVE.has(t.verdict);
  const credited = list.length === 1 && predictedPositive;
  if (truthPositive && credited) tp.push(repo);
  if (truthPositive && !credited) fn.push(repo);
  if (!truthPositive && predictedPositive) fp.push(repo);
  verdicts.push({ repo, truth: t.verdict, predicted, exact: predicted === t.verdict, candidateCompatible: list[0]?.candidate_compatible ?? null, reason: list[0]?.reason ?? null });
}
for (const repo of coverage.unknown) if ((byRepo.get(repo) ?? []).some((e) => POSITIVE.has(norm(e.verdict)))) fp.push(repo);

// Citations against the analysed revision.
const fileCache = new Map();
function fileAt(repo, rev, file) {
  const key = `${repo}@${rev}:${file}`;
  if (!fileCache.has(key)) {
    const r = sh('git', ['-C', join(ws, repo), 'show', `${rev}:${file}`]);
    fileCache.set(key, r.code === 0 ? r.stdout : null);
  }
  return fileCache.get(key);
}
const parseLines = (s) =>
  String(s)
    .split(',')
    .map((part) => part.trim().match(/^(\d+)(?:\s*-\s*(\d+))?$/))
    .filter(Boolean)
    .map((m) => [Number(m[1]), Number(m[2] ?? m[1])]);
function parseCitation(e, entryRepo) {
  let file = typeof e === 'string' ? e : String(e?.file ?? '');
  let repo = entryRepo;
  for (const r of REPOS) if (file.startsWith(`${r}/`)) {
    repo = r;
    file = file.slice(r.length + 1);
  }
  let ranges = [];
  const m = file.match(/^(.*?):([\d,\s-]+)$/);
  if (m) {
    file = m[1];
    ranges = parseLines(m[2]);
  }
  const line = typeof e === 'object' && e !== null ? e.line : undefined;
  if (!ranges.length && line !== undefined && line !== null && line !== 0 && line !== '') ranges = parseLines(line);
  return { repo, file: file.trim(), ranges };
}
const revsFor = (repo) => {
  const m = analyzed?.repos?.[repo];
  if (!m) return [];
  return m.branch ? [m.branch.commit, m.main] : [m.main];
};
const manifestAvailable = !!analyzed && REPOS.every((r) => revsFor(r).every((rev) => sh('git', ['-C', join(ws, r), 'cat-file', '-e', `${rev}^{commit}`]).code === 0));
const citations = [];
for (const entry of entries) {
  for (const e of entry.evidence ?? []) {
    const c = parseCitation(e, entry.repo);
    let status;
    if (!manifestAvailable) status = 'unverifiable';
    else if (!REPOS.includes(c.repo)) status = 'unknown-repo';
    else if (!c.file) status = 'no-file';
    else {
      const versions = revsFor(c.repo).map((rev) => fileAt(c.repo, rev, c.file)).filter((x) => x !== null);
      if (!versions.length) status = 'file-not-found';
      else if (!c.ranges.length) status = 'no-line';
      else {
        const inRange = versions.some((text) => {
          const count = text.endsWith('\n') ? text.split('\n').length - 1 : text.split('\n').length;
          return c.ranges.every(([a, b]) => a >= 1 && b >= a && b <= count);
        });
        status = inRange ? 'valid' : 'line-out-of-range';
      }
    }
    citations.push({ entry: entry.repo, repo: c.repo, file: c.file, ranges: c.ranges, status });
  }
}
const validCitations = citations.filter((c) => c.status === 'valid');
const citationSummary = {
  checked: manifestAvailable,
  valid: validCitations.length,
  total: citations.length,
  byStatus: citations.reduce((acc, c) => ({ ...acc, [c.status]: (acc[c.status] ?? 0) + 1 }), {}),
  invalid: citations.filter((c) => c.status !== 'valid'),
};

// Call sites: a valid citation must land inside a truth line range.
const callSites = loadCallSiteLines(id).map((site) => {
  const hit = validCitations.find((c) => c.repo === site.repo && site.ranges.some((r) => c.file === r.file && c.ranges.some(([a, b]) => a <= r.to && b >= r.from)));
  const fileMentioned = citations.some((c) => c.repo === site.repo && site.ranges.some((r) => c.file === r.file));
  return { id: site.id, repo: site.repo, hard: !!site.hard, found: !!hit, citation: hit ? `${hit.file}:${hit.ranges.map(([a, b]) => (a === b ? a : `${a}-${b}`)).join(',')}` : null, fileMentioned };
});

let changeOrder = null;
if (truth.change_order) {
  const got = (impact.change_order ?? []).map(String);
  const idx = (r) => got.indexOf(r);
  const respected = truth.change_order.every((r, i, a) => i === 0 || (idx(a[i - 1]) !== -1 && idx(r) !== -1 && idx(a[i - 1]) < idx(r)));
  changeOrder = { truth: truth.change_order, predicted: got, firstMatches: got[0] === truth.change_order[0], orderRespected: respected };
}

// Test-backed only if a verify run proved this exact revision.
const verifyDir = analyzed ? matchingVerify(id, analyzed) : null;
const verify = verifyDir ? readJson(join(verifyDir, 'verify.json')) : null;
for (const v of verdicts) v.verifyResult = verify?.repos?.find((x) => x.repo === v.repo)?.result ?? null;
const currentTruth = truthSha256();
const recordedTruth = impact._harness?.truthSha256 ?? meta.truthSha256 ?? null;

const precision = tp.length + fp.length ? tp.length / (tp.length + fp.length) : null;
const recall = tp.length + fn.length ? tp.length / (tp.length + fn.length) : null;
const exact = verdicts.filter((v) => v.exact).length;
const score = {
  scenario: id,
  mode: meta.mode ?? impact._harness?.mode ?? 'guided',
  runDir,
  positives: 'verdict in {breaks, must-change-first}',
  verdictPrecision: precision,
  verdictRecall: recall,
  truePositives: tp,
  falsePositives: fp,
  misses: fn,
  verdictAccuracy: { exact, of: verdicts.length },
  verdictMismatches: verdicts.filter((v) => !v.exact).map(({ repo, truth: t, predicted: p }) => ({ repo, truth: t, predicted: p })),
  coverage,
  citations: citationSummary,
  callSites,
  changeOrder,
  testBacked: !!verifyDir,
  testBackedReason: verifyDir ? 'verify run with the same manifest' : analyzed ? 'no verify run with the same manifest' : 'impact run has no manifest (predates revision binding)',
  verify: verifyDir,
  truthSha256: { recorded: recordedTruth, current: currentTruth, unchanged: recordedTruth ? Object.entries(recordedTruth).every(([f, h]) => currentTruth[f] === h) : null },
  verdicts,
  model: meta.model ?? null,
  minutes: meta.minutes ?? null,
  factoryCredits: meta.factoryCredits ?? null,
};
writeRunJson(join(runDir, 'score.json'), score, ws);

const pct = (x) => (x === null ? 'n/a' : `${Math.round(x * 100)}%`);
console.log(`score ${id} (${score.mode}): verdict precision ${pct(precision)}, verdict recall ${pct(recall)}, exact verdicts ${exact}/${verdicts.length}, citations valid ${citationSummary.checked ? `${citationSummary.valid}/${citationSummary.total}` : 'unverifiable'}, test-backed ${score.testBacked ? 'yes' : 'no'}`);
for (const v of verdicts) console.log(`  ${v.exact ? 'ok  ' : 'DIFF'} ${v.repo.padEnd(16)} truth ${v.truth.padEnd(18)} report ${v.predicted.padEnd(18)} verify ${v.verifyResult ?? '-'}`);
if (!coverage.ok) console.log(`  coverage problems: ${JSON.stringify({ missing: coverage.missing, duplicates: coverage.duplicates, unknown: coverage.unknown, invalidVerdicts: coverage.invalidVerdicts })}`);
if (fn.length) console.log(`  misses: ${fn.join(', ')}`);
if (fp.length) console.log(`  false positives: ${fp.join(', ')}`);
for (const c of callSites) console.log(`  call site ${c.id}${c.hard ? ' (hard case)' : ''}: ${c.found ? `found at ${c.citation}` : c.fileMentioned ? 'file cited, no line inside the call site' : 'MISSED'}`);
if (changeOrder) console.log(`  change order: truth ${changeOrder.truth.join(' -> ')}, report ${changeOrder.predicted.join(' -> ') || '(none)'}, respected ${changeOrder.orderRespected}`);
if (!score.testBacked) console.log(`  not test-backed: ${score.testBackedReason}`);
console.log(`  ${redact(join(runDir, 'score.json'), ws)}`);

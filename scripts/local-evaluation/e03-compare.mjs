/**
 * E03 两轮 full 评测标准化对比。
 *
 * 用法:
 *   node scripts/local-evaluation/e03-compare.mjs \
 *     --a <A/evaluation.json> --b <B/evaluation.json> \
 *     --a-counts <A/db-counts-seed.json> --b-counts <B/db-counts-seed.json> \
 *     --out <compare.json>
 *
 * 排除易变字段：runId / 起止时间 / durationMs / PID / 输出路径 / stdout 原文 /
 * stderr / reason / note / traceId；保留状态、退出码、mode、必填标记与从 stdout
 * 抽取的稳定计数（Test Files / Tests / Tasks successful）。数据计数单独比对。
 */
import { readFileSync, writeFileSync } from "node:fs";

function parseArgs(argv) {
  const opts = {};
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (a === "--a") opts.a = argv[++i];
    else if (a === "--b") opts.b = argv[++i];
    else if (a === "--a-counts") opts.aCounts = argv[++i];
    else if (a === "--b-counts") opts.bCounts = argv[++i];
    else if (a === "--out") opts.out = argv[++i];
  }
  return opts;
}

function extractCounts(stdout) {
  const text = stdout ?? "";
  const grab = (regex) => {
    const m = text.match(regex);
    return m ? Number.parseInt(m[1], 10) : null;
  };
  return {
    testFiles: grab(/Test Files\s+(\d+)\s+passed/),
    tests: grab(/Tests\s+(\d+)\s+passed/),
    turboTasksSuccessful: grab(/Tasks:\s+(\d+)\s+successful/),
  };
}

function normalizeCheck(check) {
  return {
    id: check.id,
    domain: check.domain,
    repo: check.repo,
    mode: check.mode,
    required: check.required,
    status: check.status,
    exitCode: check.exitCode,
    statusCode: check.statusCode ?? null,
    timedOut: check.timedOut ?? false,
    pending: check.pending ?? false,
    counts: extractCounts(check.stdout),
  };
}

function normalizeReport(report) {
  return {
    mode: report.metadata.mode,
    exitCode: report.metadata.exitCode,
    baseUrl: report.metadata.baseUrl,
    summary: {
      total: report.summary.total,
      pass: report.summary.pass,
      fail: report.summary.fail,
      blocked: report.summary.blocked,
      pending: report.summary.pending,
      requiredPass: report.summary.requiredPass,
      requiredFail: report.summary.requiredFail,
      requiredBlocked: report.summary.requiredBlocked,
    },
    checks: report.checks.map(normalizeCheck),
  };
}

function byId(checks) {
  const map = new Map();
  for (const c of checks) map.set(c.id, c);
  return map;
}

function compareChecks(a, b) {
  const A = byId(a.checks);
  const B = byId(b.checks);
  const ids = [...new Set([...A.keys(), ...B.keys()])].sort();
  const rows = [];
  for (const id of ids) {
    const ca = A.get(id);
    const cb = B.get(id);
    const diffs = [];
    if (!ca) diffs.push("missing-in-A");
    if (!cb) diffs.push("missing-in-B");
    if (ca && cb) {
      for (const field of [
        "status",
        "exitCode",
        "mode",
        "required",
        "statusCode",
        "timedOut",
        "pending",
      ]) {
        if (ca[field] !== cb[field])
          diffs.push(`${field}: ${ca[field]} != ${cb[field]}`);
      }
      const ck = ["testFiles", "tests", "turboTasksSuccessful"];
      for (const k of ck) {
        if (ca.counts[k] !== cb.counts[k]) {
          diffs.push(`counts.${k}: ${ca.counts[k]} != ${cb.counts[k]}`);
        }
      }
    }
    rows.push({
      id,
      match: diffs.length === 0,
      diffs,
      a: ca ?? null,
      b: cb ?? null,
    });
  }
  return rows;
}

function compareCounts(a, b) {
  const ca = a?.counts ?? {};
  const cb = b?.counts ?? {};
  const keys = [...new Set([...Object.keys(ca), ...Object.keys(cb)])].sort();
  const rows = keys.map((k) => ({
    key: k,
    a: ca[k] ?? null,
    b: cb[k] ?? null,
    match: (ca[k] ?? null) === (cb[k] ?? null),
  }));
  return rows;
}

const opts = parseArgs(process.argv.slice(2));
const A = JSON.parse(readFileSync(opts.a, "utf8"));
const B = JSON.parse(readFileSync(opts.b, "utf8"));
const AC = opts.aCounts ? JSON.parse(readFileSync(opts.aCounts, "utf8")) : null;
const BC = opts.bCounts ? JSON.parse(readFileSync(opts.bCounts, "utf8")) : null;

const normA = normalizeReport(A);
const normB = normalizeReport(B);
const checkRows = compareChecks(normA, normB);
const countRows = compareCounts(AC, BC);

const result = {
  generatedAt: new Date().toISOString(),
  reports: { a: opts.a, b: opts.b },
  summaryMatch: {
    exitCode: normA.exitCode === normB.exitCode,
    total: normA.summary.total === normB.summary.total,
    pass: normA.summary.pass === normB.summary.pass,
    fail: normA.summary.fail === normB.summary.fail,
    blocked: normA.summary.blocked === normB.summary.blocked,
    pending: normA.summary.pending === normB.summary.pending,
  },
  checks: checkRows,
  counts: countRows,
  allChecksMatch: checkRows.every((r) => r.match),
  allCountsMatch: countRows.every((r) => r.match),
};

if (opts.out)
  writeFileSync(opts.out, `${JSON.stringify(result, null, 2)}\n`, "utf8");
console.log(
  JSON.stringify(
    {
      summaryMatch: result.summaryMatch,
      allChecksMatch: result.allChecksMatch,
      allCountsMatch: result.allCountsMatch,
      checkDiffs: checkRows
        .filter((r) => !r.match)
        .map((r) => ({ id: r.id, diffs: r.diffs })),
      countDiffs: countRows
        .filter((r) => !r.match)
        .map((r) => ({ key: r.key, a: r.a, b: r.b })),
    },
    null,
    2,
  ),
);

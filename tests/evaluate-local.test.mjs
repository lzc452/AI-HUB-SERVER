import assert from "node:assert/strict";
import { test } from "node:test";
import http from "node:http";
import { mkdtemp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";

import {
  DEFAULT_BASE_URL,
  MODES,
  STATUS,
  createDefaultChecks,
  defineCheck,
  resolveRepos,
  runEvaluation,
} from "../scripts/evaluate-local.mjs";

async function makeWorkdir(t) {
  const dir = await mkdtemp(path.join(tmpdir(), "evaluate-local-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  return dir;
}

async function writeScript(dir, name, body) {
  const file = path.join(dir, name);
  await writeFile(file, body, "utf8");
  return file;
}

function tempRepos(dir) {
  return { server: dir, portal: dir, platform: dir };
}

test("defineCheck 校验结构、默认值与非法输入", () => {
  const check = defineCheck({
    id: "demo:ok",
    command: "node --version",
    mode: "static",
  });

  assert.equal(check.required, true);
  assert.equal(check.repo, "server");
  assert.equal(check.kind, "shell");
  assert.equal(check.cwd, ".");
  assert.ok(check.timeoutMs > 0);

  assert.throws(() => defineCheck({ command: "node --version" }), /缺少 id/);
  assert.throws(
    () => defineCheck({ id: "no-cmd", kind: "shell" }),
    /缺少 command/,
  );
  assert.throws(
    () => defineCheck({ id: "bad-mode", command: "x", mode: "nope" }),
    /mode 非法/,
  );
  assert.throws(
    () => defineCheck({ id: "bad-repo", command: "x", repo: "db" }),
    /repo 非法/,
  );
  assert.throws(
    () => defineCheck({ id: "bad-kind", command: "x", kind: "db" }),
    /kind 非法/,
  );

  const pending = defineCheck({
    id: "demo:pending",
    pending: true,
    mode: "integration",
  });
  assert.equal(pending.kind, "pending");
  assert.equal(pending.pending, true);
});

test("默认目录：三仓 static 门禁 + integration 全链路（含 D02/T03/清理）", () => {
  const checks = createDefaultChecks({ baseUrl: "http://127.0.0.1:18080" });

  const staticChecks = checks.filter((c) => c.mode === "static");
  assert.deepEqual(
    staticChecks.map((c) => c.id),
    [
      "static:server-verify-local",
      "static:portal-verify-local",
      "static:platform-verify-local",
    ],
  );
  assert.equal(staticChecks[0].repo, "server");
  assert.equal(staticChecks[1].repo, "portal");
  assert.equal(staticChecks[2].repo, "platform");
  for (const c of staticChecks) {
    assert.match(c.command, /^corepack pnpm@10\.34\.5 verify:local$/);
  }

  const integration = checks.filter((c) => c.mode === "integration");
  const ids = integration.map((c) => c.id);
  assert.ok(ids.includes("integration:compose-daemon"));
  assert.ok(ids.includes("integration:gateway-healthz"));
  assert.ok(ids.includes("integration:api-live-gateway"));
  assert.ok(ids.includes("integration:mock-vllm-health"));
  assert.ok(ids.includes("integration:l02-route-matrix"));
  assert.ok(ids.includes("integration:t01-portal-e2e"));
  assert.ok(ids.includes("integration:t02-console-e2e"));
  assert.ok(ids.includes("integration:d02-core"));
  assert.ok(ids.includes("integration:t03-core"));
  assert.ok(ids.includes("integration:cleanup-probe-keys"));

  const t01 = integration.find((c) => c.id === "integration:t01-portal-e2e");
  const t02 = integration.find((c) => c.id === "integration:t02-console-e2e");
  const l02 = integration.find((c) => c.id === "integration:l02-route-matrix");
  const d02 = integration.find((c) => c.id === "integration:d02-core");
  const t03 = integration.find((c) => c.id === "integration:t03-core");
  assert.equal(t01.env.BASE_URL, "http://127.0.0.1:18080");
  assert.equal(t02.env.BASE_URL, "http://127.0.0.1:18080");
  assert.equal(l02.env.GATEWAY_BASE, "http://127.0.0.1:18080");
  assert.equal(d02.env.BASE_URL, "http://127.0.0.1:18080");
  assert.equal(t03.env.BASE_URL, "http://127.0.0.1:18080");

  assert.equal(
    integration.some((c) => c.pending),
    false,
  );
});

test("resolveRepos 指向 SERVER/PORTAL/PLATFORM 三仓", () => {
  const repos = resolveRepos();
  assert.match(repos.server, /AI-HUB-SERVER$/);
  assert.match(repos.portal, /AI-HUB-PORTAL$/);
  assert.match(repos.platform, /AI-HUB-PLATFORM$/);
});

test("mode 筛选：static / integration / full 分组正确", async (t) => {
  const dir = await makeWorkdir(t);
  const checks = [
    defineCheck({ id: "s1", command: "node --version", mode: "static" }),
    defineCheck({ id: "i1", command: "node --version", mode: "integration" }),
  ];

  const staticRun = await runEvaluation({
    cwd: dir,
    repos: tempRepos(dir),
    dryRun: true,
    mode: "static",
    checks,
  });
  assert.deepEqual(
    staticRun.results.map((x) => x.id),
    ["s1"],
  );

  const integrationRun = await runEvaluation({
    cwd: dir,
    repos: tempRepos(dir),
    dryRun: true,
    mode: "integration",
    checks,
  });
  assert.deepEqual(
    integrationRun.results.map((x) => x.id),
    ["i1"],
  );

  const fullRun = await runEvaluation({
    cwd: dir,
    repos: tempRepos(dir),
    dryRun: true,
    mode: "full",
    checks,
  });
  assert.deepEqual(fullRun.results.map((x) => x.id).sort(), ["i1", "s1"]);
});

test("shell PASS：真实执行并保存 stdout/stderr/退出码/起止/耗时", async (t) => {
  const dir = await makeWorkdir(t);
  const script = await writeScript(
    dir,
    "ok.js",
    "console.log('out-ok'); console.error('err-ok'); process.exit(0);",
  );

  const { results, exitCode } = await runEvaluation({
    cwd: dir,
    repos: tempRepos(dir),
    dryRun: true,
    checks: [
      defineCheck({
        id: "case:pass",
        command: `node ${script}`,
        mode: "static",
      }),
    ],
  });

  assert.equal(exitCode, 0);
  const item = results[0];
  assert.equal(item.status, STATUS.PASS);
  assert.equal(item.exitCode, 0);
  assert.match(item.stdout, /out-ok/);
  assert.match(item.stderr, /err-ok/);
  assert.ok(item.durationMs >= 0);
  assert.ok(item.startedAt && item.finishedAt);
});

test("shell FAIL：非零退出码记 FAIL 并保留退出码", async (t) => {
  const dir = await makeWorkdir(t);
  const script = await writeScript(
    dir,
    "fail.js",
    "console.error('boom'); process.exit(3);",
  );

  const { results } = await runEvaluation({
    cwd: dir,
    repos: tempRepos(dir),
    dryRun: true,
    checks: [
      defineCheck({
        id: "case:fail",
        command: `node ${script}`,
        mode: "static",
      }),
    ],
  });

  assert.equal(results[0].status, STATUS.FAIL);
  assert.equal(results[0].exitCode, 3);
  assert.match(results[0].stderr, /boom/);
});

test("BLOCKED：缺失工作目录 / 缺失脚本 / 前置条件均不记 PASS", async (t) => {
  const dir = await makeWorkdir(t);

  const missingCwd = await runEvaluation({
    cwd: dir,
    repos: tempRepos(dir),
    dryRun: true,
    checks: [
      defineCheck({
        id: "case:missing-cwd",
        command: "node --version",
        cwd: "no-such-directory-xyz",
        mode: "static",
      }),
    ],
  });
  assert.equal(missingCwd.results[0].status, STATUS.BLOCKED);
  assert.match(missingCwd.results[0].reason, /工作目录缺失/);

  const missingScript = await runEvaluation({
    cwd: dir,
    repos: tempRepos(dir),
    dryRun: true,
    checks: [
      defineCheck({
        id: "case:missing-script",
        command: "node no-such-script.mjs",
        script: "no-such-script.mjs",
        mode: "static",
      }),
    ],
  });
  assert.equal(missingScript.results[0].status, STATUS.BLOCKED);
  assert.match(missingScript.results[0].reason, /脚本缺失/);

  const precondition = await runEvaluation({
    cwd: dir,
    repos: tempRepos(dir),
    dryRun: true,
    probe: { docker: false },
    checks: [
      defineCheck({
        id: "case:precondition",
        command: "node --version",
        mode: "integration",
        availableWhen: (probe) => Boolean(probe.docker),
      }),
    ],
  });
  assert.equal(precondition.results[0].status, STATUS.BLOCKED);
  assert.match(precondition.results[0].reason, /前置条件/);
});

test("BLOCKED：超时记 BLOCKED 且不记 PASS", async (t) => {
  const dir = await makeWorkdir(t);
  const script = await writeScript(
    dir,
    "slow.js",
    "setTimeout(() => { console.log('late'); }, 3000);",
  );

  const { results } = await runEvaluation({
    cwd: dir,
    repos: tempRepos(dir),
    dryRun: true,
    checks: [
      defineCheck({
        id: "case:timeout",
        command: `node ${script}`,
        mode: "static",
        timeout: 200,
      }),
    ],
  });

  assert.equal(results[0].status, STATUS.BLOCKED);
  assert.equal(results[0].timedOut, true);
  assert.match(results[0].reason, /超时/);
});

function listenServer(t, handler) {
  const server = http.createServer(handler);
  t.after(() => server.close());
  return new Promise((resolve) => {
    server.listen(0, "127.0.0.1", () => {
      resolve(server);
    });
  });
}

test("http PASS：本地临时服务返回期望状态码", async (t) => {
  const dir = await makeWorkdir(t);
  const server = await listenServer(t, (_req, res) => {
    res.statusCode = 200;
    res.end("ok-body");
  });
  const { port } = server.address();

  const { results } = await runEvaluation({
    cwd: dir,
    repos: tempRepos(dir),
    dryRun: true,
    checks: [
      defineCheck({
        id: "http:ok",
        kind: "http",
        mode: "integration",
        url: `http://127.0.0.1:${port}/healthz`,
        expectStatus: 200,
        timeout: 5_000,
      }),
    ],
  });

  assert.equal(results[0].status, STATUS.PASS);
  assert.equal(results[0].statusCode, 200);
  assert.match(results[0].stdout, /ok-body/);
});

test("http FAIL：状态码不符记 FAIL", async (t) => {
  const dir = await makeWorkdir(t);
  const server = await listenServer(t, (_req, res) => {
    res.statusCode = 404;
    res.end("missing");
  });
  const { port } = server.address();

  const { results } = await runEvaluation({
    cwd: dir,
    repos: tempRepos(dir),
    dryRun: true,
    checks: [
      defineCheck({
        id: "http:mismatch",
        kind: "http",
        mode: "integration",
        url: `http://127.0.0.1:${port}/x`,
        expectStatus: 200,
        timeout: 5_000,
      }),
    ],
  });

  assert.equal(results[0].status, STATUS.FAIL);
  assert.equal(results[0].exitCode, 1);
  assert.equal(results[0].statusCode, 404);
});

test("http BLOCKED：连接拒绝记不可用，不记 PASS", async (t) => {
  const dir = await makeWorkdir(t);
  const server = await listenServer(t, (_req, res) => res.end("x"));
  const { port } = server.address();
  await server.close();

  const { results } = await runEvaluation({
    cwd: dir,
    repos: tempRepos(dir),
    dryRun: true,
    checks: [
      defineCheck({
        id: "http:refused",
        kind: "http",
        mode: "integration",
        url: `http://127.0.0.1:${port}/healthz`,
        expectStatus: 200,
        timeout: 5_000,
      }),
    ],
  });

  assert.equal(results[0].status, STATUS.BLOCKED);
  assert.match(results[0].reason, /服务不可达/);
});

test("pending 占位记 BLOCKED；必需 pending 导致非零退出", async (t) => {
  const dir = await makeWorkdir(t);

  const { results, exitCode } = await runEvaluation({
    cwd: dir,
    repos: tempRepos(dir),
    dryRun: true,
    checks: [
      defineCheck({
        id: "case:pending",
        kind: "pending",
        pending: true,
        mode: "integration",
      }),
    ],
  });

  assert.equal(results[0].status, STATUS.BLOCKED);
  assert.equal(results[0].pending, true);
  assert.match(results[0].reason, /待接入占位/);
  assert.equal(exitCode, 1);
});

test("退出码：必需 FAIL/BLOCKED 非零；可选项失败不影响退出码", async (t) => {
  const dir = await makeWorkdir(t);
  const failing = await writeScript(dir, "f.js", "process.exit(1);");

  const requiredFail = await runEvaluation({
    cwd: dir,
    repos: tempRepos(dir),
    dryRun: true,
    checks: [
      defineCheck({ id: "r-fail", command: `node ${failing}`, mode: "static" }),
    ],
  });
  assert.equal(requiredFail.exitCode, 1);

  const requiredBlocked = await runEvaluation({
    cwd: dir,
    repos: tempRepos(dir),
    dryRun: true,
    checks: [
      defineCheck({
        id: "r-block",
        command: "node --version",
        cwd: "missing-dir",
        mode: "static",
      }),
    ],
  });
  assert.equal(requiredBlocked.exitCode, 1);

  const optionalOnly = await runEvaluation({
    cwd: dir,
    repos: tempRepos(dir),
    dryRun: true,
    checks: [
      defineCheck({ id: "ok", command: "node --version", mode: "static" }),
      defineCheck({
        id: "o-fail",
        command: `node ${failing}`,
        mode: "static",
        required: false,
      }),
    ],
  });
  assert.equal(optionalOnly.exitCode, 0);
  assert.equal(optionalOnly.summary.optionalFail, 1);
});

test("落盘：JSON 可解析、Markdown 含检查项、日志文件与 latest 索引齐全", async (t) => {
  const dir = await makeWorkdir(t);
  const outBase = path.join(dir, "out");
  await mkdir(outBase, { recursive: true });

  const script = await writeScript(dir, "ok.js", "console.log('disk-ok');");
  const { exitCode, outputDir, report } = await runEvaluation({
    cwd: dir,
    repos: tempRepos(dir),
    outDir: outBase,
    runId: "case-disk",
    baseUrl: "http://127.0.0.1:18080",
    checks: [
      defineCheck({
        id: "disk:pass",
        command: `node ${script}`,
        mode: "static",
      }),
    ],
  });

  assert.equal(exitCode, 0);
  assert.equal(report.metadata.baseUrl, "http://127.0.0.1:18080");

  const jsonRaw = await readFile(
    path.join(outputDir, "evaluation.json"),
    "utf8",
  );
  const saved = JSON.parse(jsonRaw);
  assert.equal(saved.metadata.runId, "case-disk");
  assert.equal(saved.summary.total, 1);
  assert.equal(saved.checks[0].status, STATUS.PASS);
  for (const field of [
    "stdout",
    "stderr",
    "exitCode",
    "durationMs",
    "startedAt",
    "finishedAt",
  ]) {
    assert.ok(field in saved.checks[0], `缺少字段 ${field}`);
  }

  const md = await readFile(path.join(outputDir, "evaluation.md"), "utf8");
  assert.match(md, /disk:pass/);
  assert.match(md, /18080/);

  const logFile = saved.checks[0].logFile;
  assert.ok(logFile);
  const logRaw = await readFile(path.join(outputDir, logFile), "utf8");
  assert.match(logRaw, /disk-ok/);

  const latestJson = await readFile(
    path.join(outBase, "latest", "evaluation.json"),
    "utf8",
  );
  assert.ok(JSON.parse(latestJson).metadata.runId === "case-disk");

  const indexRaw = await readFile(path.join(outBase, "index.json"), "utf8");
  const index = JSON.parse(indexRaw);
  assert.equal(index.runs[0].runId, "case-disk");
  assert.equal(index.runs[0].baseUrl, "http://127.0.0.1:18080");
});

test("非法 mode 直接抛错，不产生归档", async (t) => {
  const dir = await makeWorkdir(t);
  await assert.rejects(
    () =>
      runEvaluation({
        cwd: dir,
        repos: tempRepos(dir),
        dryRun: true,
        mode: "release",
      }),
    /--mode 必须是/,
  );
});

test("默认 baseUrl 为 18080，报告记录实际值", async (t) => {
  const dir = await makeWorkdir(t);
  const { report } = await runEvaluation({
    cwd: dir,
    repos: tempRepos(dir),
    dryRun: true,
    checks: [
      defineCheck({
        id: "env:node",
        command: "node --version",
        mode: "static",
      }),
    ],
  });
  assert.equal(report.metadata.baseUrl, DEFAULT_BASE_URL);
  assert.match(report.metadata.baseUrl, /127\.0\.0\.1:18080/);
});

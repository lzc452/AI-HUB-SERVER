import { spawn } from "node:child_process";
import { access, cp, mkdir, readFile, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import path from "node:path";

/**
 * 统一本地评测执行器（E01）。
 *
 * 三仓本地门禁与联调链路的统一编排：
 *  - static：串行执行 SERVER / PORTAL / PLATFORM 三仓 verify:local；
 *  - integration：Compose daemon 探测、网关/后端/mock 健康、L02 路由矩阵、
 *    T01 / T02 浏览器链路、D02 / T03 核心探针与占位 Key 清理；
 *  - full：static + integration。
 *
 * 退出码约定：
 *  - 0：全部 required 检查项 PASS；
 *  - 1：任一 required 检查项 FAIL 或 BLOCKED；
 *  - 可选（required=false）检查项失败不影响退出码，但写入报告。
 *
 * 状态语义：
 *  - PASS：命令/探测真实执行且结论为通过；
 *  - FAIL：真实执行但结论不通过；
 *  - BLOCKED：前置条件不满足、仓库/脚本缺失、进程启动失败、超时、
 *    运行时不可用或待接入占位。BLOCKED 一律不得记为 PASS。
 *
 * 安全边界：不读取真实 .env / 密钥；不执行生产迁移或重启他人服务；
 * 待接入项不得跳过记成功。
 */

export const MODES = Object.freeze(["static", "integration", "full"]);

export const STATUS = Object.freeze({
  PASS: "PASS",
  FAIL: "FAIL",
  BLOCKED: "BLOCKED",
});

export const KINDS = Object.freeze(["shell", "http", "pending"]);

/** 默认网关基址；18080 为本地验收入口，可用 --base-url 或 BASE_URL 覆盖。 */
export const DEFAULT_BASE_URL = "http://127.0.0.1:18080";

/** 本地 mock vLLM 上游（D02 联调占位）；可用 MOCK_VLLM_BASE 覆盖。 */
export const DEFAULT_MOCK_VLLM_BASE =
  process.env.MOCK_VLLM_BASE ?? "http://127.0.0.1:13900";

/**
 * 运行时常量：官方独立 Compose 插件与 daemon npipe。
 * 仅在 integration 的 daemon 探测中以只读方式引用。
 */
export const RESERVED_RUNTIME = Object.freeze({
  composeCli: String.raw`C:\Program Files\Rancher Desktop\resources\resources\win32\docker-cli-plugins\docker-compose.exe`,
  dockerNpipe: "npipe:////./pipe/docker_engine",
});

const DEFAULT_TIMEOUT_MS = 60_000;
const OUTPUT_LIMIT = 20_000;

/** 三仓 static 门禁统一走固定版本的 pnpm 入口（corepack 解析缓存）。 */
const PNPM_RUN = "corepack pnpm@10.34.5";

/**
 * static 单仓超时（30 分钟）。PLATFORM 串行 jsdom 全量基线约 22 分钟
 * （见 E01/platform-verify-baseline.log），留足余量；超时仍记 BLOCKED 不放行。
 */
const STATIC_TIMEOUT_MS = 1_800_000;
/**
 * PLATFORM jsdom 全量 52 文件 / 364 用例：独立复跑（腾出容器与宿主服务内存后）
 * verify:local 全链 exit 0，vitest 2119.94s（collect 1008.68s / tests 433.77s）
 * + build 56.90s；E03 attempt4b 在 E03 栈常驻、宿主内存仅剩约 1.5GB 时被 45min
 * 阈值杀掉（日志无断言失败）。放宽到 75 分钟，仅为超时阈值，不放松任何 verify
 * 业务断言；超时仍记 BLOCKED。
 */
const PLATFORM_TIMEOUT_MS = 4_500_000;

const SERVER_ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));

/**
 * 解析三仓根目录。允许通过 overrides 或环境变量覆盖，便于自测与异地检出。
 */
export function resolveRepos(overrides = {}) {
  const server = path.resolve(
    overrides.server ?? process.env.SERVER_ROOT ?? SERVER_ROOT,
  );
  const workspace = path.dirname(server);
  return {
    server,
    portal: path.resolve(
      overrides.portal ??
        process.env.PORTAL_ROOT ??
        path.join(workspace, "AI-HUB-PORTAL"),
    ),
    platform: path.resolve(
      overrides.platform ??
        process.env.PLATFORM_ROOT ??
        path.join(workspace, "AI-HUB-PLATFORM"),
    ),
  };
}

/**
 * 定义并校验单个检查项。
 *
 * 字段：
 *  - id：唯一标识（必填）；
 *  - domain：业务域标签；
 *  - required：是否必需项（默认 true）；
 *  - kind：shell | http | pending（默认 shell）；
 *  - repo：server | portal | platform（默认 server）；
 *  - command：shell 命令（kind=shell 必填）；
 *  - script：仓库内待校验存在的脚本相对路径（可选，缺失记 BLOCKED）；
 *  - cwd：相对仓库根目录的工作目录（默认仓库根）；
 *  - timeout：超时毫秒（默认 60000）；
 *  - mode：static | integration；full 聚合两者；
 *  - label：可读名称；
 *  - env：合并进子进程的额外环境变量；
 *  - url / expectStatus：kind=http 的探测目标与期望状态码；
 *  - blockOnError：shell 非零退出是否记 BLOCKED（默认记 FAIL）；
 *  - availableWhen：前置条件函数，入参 probe，返回 false 记 BLOCKED；
 *  - pending：true 表示待接入占位，直接 BLOCKED。
 */
export function defineCheck(input) {
  const check = {
    id: String(input.id ?? ""),
    domain: String(input.domain ?? "general"),
    required: input.required !== false,
    kind: String(input.kind ?? "shell"),
    repo: String(input.repo ?? "server"),
    command: input.command != null ? String(input.command) : "",
    script: input.script ? String(input.script) : null,
    cwd: input.cwd ? String(input.cwd) : ".",
    timeoutMs: Number(input.timeout ?? DEFAULT_TIMEOUT_MS),
    mode: String(input.mode ?? "static"),
    label: input.label ? String(input.label) : String(input.id),
    env: input.env ? { ...input.env } : {},
    url: input.url ? String(input.url) : null,
    expectStatus: input.expectStatus ?? null,
    blockOnError: input.blockOnError === true,
    availableWhen:
      typeof input.availableWhen === "function" ? input.availableWhen : null,
    pending: input.pending === true,
    note: input.note ? String(input.note) : null,
  };

  if (check.pending && check.kind === "shell") {
    check.kind = "pending";
  }
  if (!check.id) throw new Error("检查项缺少 id");
  if (!MODES.includes(check.mode)) {
    throw new Error(`检查项 ${check.id} mode 非法: ${check.mode}`);
  }
  if (!KINDS.includes(check.kind)) {
    throw new Error(`检查项 ${check.id} kind 非法: ${check.kind}`);
  }
  if (!["server", "portal", "platform"].includes(check.repo)) {
    throw new Error(`检查项 ${check.id} repo 非法: ${check.repo}`);
  }
  if (check.kind === "shell" && !check.command) {
    throw new Error(`检查项 ${check.id} 缺少 command`);
  }
  if (check.kind === "http" && !check.url) {
    throw new Error(`检查项 ${check.id} 缺少 url`);
  }
  if (!Number.isFinite(check.timeoutMs) || check.timeoutMs <= 0) {
    throw new Error(`检查项 ${check.id} timeout 非法: ${input.timeout}`);
  }
  return check;
}

/**
 * 构建默认检查目录。baseUrl 为本次评测实际网关入口，会写入报告并透传给
 * 各联调脚本（BASE_URL / GATEWAY_BASE）。
 */
export function createDefaultChecks({ baseUrl = DEFAULT_BASE_URL } = {}) {
  const repos = resolveRepos();
  const serverEvidence = path.join(
    repos.server,
    "artifacts",
    "local-evaluation",
  );

  return [
    // ── static：三仓 verify:local 串行门禁 ──────────────────────────────
    defineCheck({
      id: "static:server-verify-local",
      domain: "static",
      mode: "static",
      repo: "server",
      label: "SERVER verify:local（本地独立验证链）",
      command: `${PNPM_RUN} verify:local`,
      script: "scripts/verify-local.mjs",
      timeout: STATIC_TIMEOUT_MS,
    }),
    defineCheck({
      id: "static:portal-verify-local",
      domain: "static",
      mode: "static",
      repo: "portal",
      label: "PORTAL verify:local（契约快照/lint/类型/测试/构建）",
      command: `${PNPM_RUN} verify:local`,
      timeout: STATIC_TIMEOUT_MS,
    }),
    defineCheck({
      id: "static:platform-verify-local",
      domain: "static",
      mode: "static",
      repo: "platform",
      label: "PLATFORM verify:local（契约快照/类型/lint/测试/构建）",
      command: `${PNPM_RUN} verify:local`,
      timeout: PLATFORM_TIMEOUT_MS,
    }),

    // ── integration：Compose / 进程健康 ────────────────────────────────
    defineCheck({
      id: "integration:compose-daemon",
      domain: "integration",
      mode: "integration",
      repo: "server",
      label: "Compose 插件与 Docker daemon 可达（只读探测）",
      command: `"${RESERVED_RUNTIME.composeCli}" -H "${RESERVED_RUNTIME.dockerNpipe}" ps`,
      blockOnError: true,
      timeout: 30_000,
    }),
    defineCheck({
      id: "integration:gateway-healthz",
      kind: "http",
      domain: "integration",
      mode: "integration",
      repo: "server",
      label: "网关 /healthz",
      url: `${baseUrl}/healthz`,
      expectStatus: 200,
      timeout: 10_000,
    }),
    defineCheck({
      id: "integration:api-live-gateway",
      kind: "http",
      domain: "integration",
      mode: "integration",
      repo: "server",
      label: "后端存活探针（经网关 /internal/health/live）",
      url: `${baseUrl}/internal/health/live`,
      expectStatus: 200,
      timeout: 10_000,
    }),
    defineCheck({
      id: "integration:mock-vllm-health",
      kind: "http",
      domain: "integration",
      mode: "integration",
      repo: "server",
      label: "本地 mock vLLM 上游健康（/v1/models）",
      url: `${DEFAULT_MOCK_VLLM_BASE}/v1/models`,
      expectStatus: 200,
      timeout: 10_000,
    }),

    // ── integration：L02 网关路由矩阵 ─────────────────────────────────
    defineCheck({
      id: "integration:l02-route-matrix",
      domain: "integration",
      mode: "integration",
      repo: "server",
      label: "L02 网关路由矩阵探针",
      command: "node artifacts/local-evaluation/L02/probe-gateway.mjs",
      script: "artifacts/local-evaluation/L02/probe-gateway.mjs",
      env: {
        GATEWAY_BASE: baseUrl,
        API_BASE: "http://127.0.0.1:3001",
        WORKER_BASE: "http://127.0.0.1:9464",
      },
      timeout: 120_000,
    }),

    // ── integration：T01 / T02 浏览器核心链路 ──────────────────────────
    defineCheck({
      id: "integration:t01-portal-e2e",
      domain: "integration",
      mode: "integration",
      repo: "portal",
      label: "T01 Portal 本地联调 E2E",
      command: "node scripts/integration/portal-e2e.mjs",
      script: "scripts/integration/portal-e2e.mjs",
      env: {
        BASE_URL: baseUrl,
        T01_OUT: path.join(serverEvidence, "T01"),
      },
      timeout: 300_000,
    }),
    defineCheck({
      id: "integration:t02-console-e2e",
      domain: "integration",
      mode: "integration",
      repo: "platform",
      label: "T02 Console 本地联调 E2E",
      command: "node scripts/integration/console-e2e.mjs",
      script: "scripts/integration/console-e2e.mjs",
      env: {
        BASE_URL: baseUrl,
        OUT_DIR: path.join(serverEvidence, "T02"),
      },
      timeout: 300_000,
    }),

    // ── integration：D02 本地依赖与网关联调探针 ──────────────────────
    defineCheck({
      id: "integration:d02-core",
      domain: "integration",
      mode: "integration",
      repo: "server",
      label: "D02 Garage/ClamAV/mock vLLM/降级助手探针",
      command: "node scripts/local-evaluation/d02-run.mjs",
      script: "scripts/local-evaluation/d02-run.mjs",
      env: { BASE_URL: baseUrl },
      timeout: 300_000,
    }),

    // ── integration：T03 安全矩阵与 Outbox 单 Worker 消费证据 ─────────
    defineCheck({
      id: "integration:t03-core",
      domain: "integration",
      mode: "integration",
      repo: "server",
      label: "T03 安全矩阵 + Outbox 消费探针",
      command: "node scripts/local-evaluation/t03-run.mjs",
      script: "scripts/local-evaluation/t03-run.mjs",
      env: { BASE_URL: baseUrl },
      timeout: 300_000,
    }),

    // ── integration：探针 Key 清理（终态 revoked，不硬删）──────────────
    defineCheck({
      id: "integration:cleanup-probe-keys",
      domain: "integration",
      mode: "integration",
      repo: "server",
      label: "清理 D02/T03 探针占位 Key",
      command: "node scripts/local-evaluation/cleanup-probe-keys.mjs",
      script: "scripts/local-evaluation/cleanup-probe-keys.mjs",
      timeout: 60_000,
    }),
  ];
}

function selectChecks(checks, mode) {
  if (mode === "full") return checks;
  return checks.filter((item) => item.mode === mode);
}

const selectChecksForMode = selectChecks;

function elapsedMs(started) {
  return Number(process.hrtime.bigint() - started) / 1e6;
}

function clampOutput(text) {
  if (text.length <= OUTPUT_LIMIT) return text;
  return `${text.slice(0, OUTPUT_LIMIT)}\n…[输出已截断]`;
}

/** shell 命令真实执行：保存 stdout/stderr/退出码/耗时/超时标记。 */
function execCommand({ command, cwd, timeoutMs, env }) {
  return new Promise((resolve) => {
    const started = process.hrtime.bigint();
    let stdout = "";
    let stderr = "";
    let timedOut = false;
    let settled = false;

    const child = spawn(command, {
      cwd,
      shell: true,
      windowsHide: true,
      stdio: ["ignore", "pipe", "pipe"],
      env,
    });

    const timer = setTimeout(() => {
      timedOut = true;
      child.kill("SIGTERM");
      setTimeout(() => child.kill("SIGKILL"), 500).unref();
    }, timeoutMs);
    timer.unref();

    child.stdout.on("data", (chunk) => {
      stdout += chunk.toString();
    });
    child.stderr.on("data", (chunk) => {
      stderr += chunk.toString();
    });

    child.on("error", (error) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve({
        exitCode: null,
        stdout,
        stderr,
        durationMs: elapsedMs(started),
        error: error.code ?? error.message,
        timedOut: false,
        refused: false,
      });
    });

    child.on("close", (code, signal) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve({
        exitCode: code,
        stdout,
        stderr,
        durationMs: elapsedMs(started),
        signal: signal ?? null,
        error: null,
        timedOut,
        refused: false,
      });
    });
  });
}

/** http 探测：真实 fetch，记录状态码与响应片段；连接拒绝/超时记不可用。 */
async function runHttpProbe({ url, expectStatus, timeoutMs }) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const started = process.hrtime.bigint();
  try {
    const res = await fetch(url, {
      redirect: "manual",
      signal: controller.signal,
    });
    const text = await res.text();
    clearTimeout(timer);
    const ok = expectStatus == null || res.status === expectStatus;
    return {
      exitCode: ok ? 0 : 1,
      statusCode: res.status,
      stdout:
        `${res.status} ${res.headers.get("content-type") ?? ""}\n` +
        text.slice(0, 2_000),
      stderr: "",
      durationMs: elapsedMs(started),
      timedOut: false,
      error: null,
      refused: false,
    };
  } catch (error) {
    clearTimeout(timer);
    const code = error?.code ?? error?.name ?? "";
    return {
      exitCode: null,
      statusCode: 0,
      stdout: "",
      stderr: String(error?.message ?? error),
      durationMs: elapsedMs(started),
      timedOut: code === "AbortError",
      error: String(code || error?.message || error),
      refused: code !== "AbortError",
    };
  }
}

async function evaluateCheck(check, ctx) {
  const startedAt = new Date().toISOString();
  const repoRoot = ctx.repos[check.repo];
  const base = {
    id: check.id,
    domain: check.domain,
    repo: check.repo,
    required: check.required,
    kind: check.kind,
    mode: check.mode,
    label: check.label,
    command: check.command || null,
    url: check.url,
    cwd: check.cwd,
    timeoutMs: check.timeoutMs,
    startedAt,
    finishedAt: null,
    durationMs: 0,
    exitCode: null,
    status: STATUS.BLOCKED,
    stdout: "",
    stderr: "",
    reason: null,
    timedOut: false,
    pending: check.pending,
    note: check.note,
    logFile: null,
  };

  if (check.pending) {
    return finishBlocked(
      base,
      "待接入占位：脚本路径未就位，未执行（不计成功）",
    );
  }

  if (check.availableWhen && !check.availableWhen(ctx.probe)) {
    return finishBlocked(base, "前置条件不满足：运行时不可用，未执行");
  }

  try {
    await access(repoRoot);
  } catch {
    return finishBlocked(base, `仓库根目录缺失: ${check.repo} (${repoRoot})`);
  }

  const resolvedCwd = path.resolve(repoRoot, check.cwd);
  try {
    await access(resolvedCwd);
  } catch {
    return finishBlocked(base, `工作目录缺失: ${check.cwd}`);
  }

  if (check.script) {
    const scriptPath = path.join(repoRoot, check.script);
    try {
      await access(scriptPath);
    } catch {
      return finishBlocked(base, `脚本缺失: ${check.script}`);
    }
  }

  let run;
  if (check.kind === "http") {
    run = await runHttpProbe({
      url: check.url,
      expectStatus: check.expectStatus,
      timeoutMs: check.timeoutMs,
    });
  } else {
    const env = { ...process.env, ...check.env };
    run = await execCommand({
      command: check.command,
      cwd: resolvedCwd,
      timeoutMs: check.timeoutMs,
      env,
    });
  }

  const finishedAt = new Date().toISOString();
  const result = {
    ...base,
    finishedAt,
    durationMs: Math.round(run.durationMs),
    exitCode: run.exitCode,
    stdout: clampOutput(run.stdout.trimEnd()),
    stderr: clampOutput(run.stderr.trimEnd()),
    timedOut: run.timedOut,
    statusCode: run.statusCode ?? null,
  };

  if (run.error && check.kind === "http" && run.refused) {
    return finishBlocked(result, `服务不可达: ${run.error}`);
  }
  if (run.error) {
    return finishBlocked(result, `进程启动失败: ${run.error}`);
  }
  if (run.timedOut) {
    return finishBlocked(result, `超时：超过 ${check.timeoutMs}ms 未退出`);
  }
  if (run.exitCode === 0) {
    return { ...result, status: STATUS.PASS };
  }
  if (check.blockOnError) {
    return finishBlocked(result, `运行时不可用（退出码 ${run.exitCode}）`);
  }
  return { ...result, status: STATUS.FAIL, reason: `退出码 ${run.exitCode}` };
}

function finishBlocked(base, reason) {
  return {
    ...base,
    finishedAt: base.finishedAt ?? new Date().toISOString(),
    reason,
  };
}

function summarize(results) {
  const summary = {
    total: results.length,
    pass: 0,
    fail: 0,
    blocked: 0,
    pending: 0,
    requiredPass: 0,
    requiredFail: 0,
    requiredBlocked: 0,
    optionalFail: 0,
    optionalBlocked: 0,
  };
  for (const item of results) {
    if (item.status === STATUS.PASS) summary.pass += 1;
    else if (item.status === STATUS.FAIL) summary.fail += 1;
    else summary.blocked += 1;
    if (item.pending) summary.pending += 1;

    if (item.required) {
      if (item.status === STATUS.PASS) summary.requiredPass += 1;
      else if (item.status === STATUS.FAIL) summary.requiredFail += 1;
      else summary.requiredBlocked += 1;
    } else if (item.status === STATUS.FAIL) {
      summary.optionalFail += 1;
    } else {
      summary.optionalBlocked += 1;
    }
  }
  return summary;
}

function statusBadge(status) {
  return status === STATUS.PASS
    ? "✅ PASS"
    : status === STATUS.FAIL
      ? "❌ FAIL"
      : "⛔ BLOCKED";
}

function renderMarkdown(report) {
  const { metadata, summary, checks } = report;
  const lines = [];
  lines.push(`# 本地评测报告 · ${metadata.runId}`);
  lines.push("");
  lines.push(`- 模式：\`${metadata.mode}\``);
  lines.push(`- 网关基址（实际值）：\`${metadata.baseUrl}\``);
  lines.push(
    `- 三仓根目录：SERVER \`${metadata.repos.server}\`；` +
      `PORTAL \`${metadata.repos.portal}\`；PLATFORM \`${metadata.repos.platform}\``,
  );
  lines.push(`- 开始时间：${metadata.startedAt}`);
  lines.push(`- 结束时间：${metadata.finishedAt}`);
  lines.push(`- Node：${metadata.node}；平台：${metadata.platform}`);
  lines.push(`- 最终退出码：${metadata.exitCode}`);
  lines.push(`- 范围说明：${metadata.scopeNote}`);
  lines.push("");
  lines.push("## 汇总");
  lines.push("");
  lines.push(
    "| 总数 | PASS | FAIL | BLOCKED | 待接入 | 必需通过 | 必需失败 | 必需阻塞 |",
  );
  lines.push("| --- | --- | --- | --- | --- | --- | --- | --- |");
  lines.push(
    `| ${summary.total} | ${summary.pass} | ${summary.fail} | ` +
      `${summary.blocked} | ${summary.pending} | ${summary.requiredPass} | ` +
      `${summary.requiredFail} | ${summary.requiredBlocked} |`,
  );
  lines.push("");
  lines.push("## 检查项");
  lines.push("");

  checks.forEach((item, index) => {
    lines.push(`### ${index + 1}. ${item.label}（\`${item.id}\`）`);
    lines.push("");
    lines.push(`- 状态：${statusBadge(item.status)}`);
    lines.push(
      `- 域：\`${item.domain}\`；仓库：\`${item.repo}\`；` +
        `必需：${item.required ? "是" : "否"}`,
    );
    if (item.command) lines.push(`- 命令：\`${item.command}\``);
    if (item.url) lines.push(`- 探测：\`${item.url}\``);
    lines.push(`- 工作目录：\`${item.cwd}\`；超时：${item.timeoutMs}ms`);
    lines.push(
      `- 起止：${item.startedAt} → ${item.finishedAt ?? "—"}；` +
        `耗时：${item.durationMs}ms；退出码：${item.exitCode ?? "—"}`,
    );
    if (item.statusCode != null)
      lines.push(`- HTTP 状态码：${item.statusCode}`);
    if (item.reason) lines.push(`- 备注：${item.reason}`);
    if (item.note) lines.push(`- 接入说明：${item.note}`);
    if (item.logFile) lines.push(`- 日志：\`${item.logFile}\``);
    if (item.stdout) {
      lines.push("");
      lines.push("stdout：");
      lines.push("```");
      lines.push(item.stdout);
      lines.push("```");
    }
    if (item.stderr) {
      lines.push("");
      lines.push("stderr：");
      lines.push("```");
      lines.push(item.stderr);
      lines.push("```");
    }
    lines.push("");
  });

  return `${lines.join("\n")}\n`;
}

function renderCatalog(checks) {
  return {
    generatedAt: new Date().toISOString(),
    total: checks.length,
    checks: checks.map((item) => ({
      id: item.id,
      domain: item.domain,
      mode: item.mode,
      repo: item.repo,
      kind: item.kind,
      required: item.required,
      label: item.label,
      command: item.command,
      url: item.url,
      script: item.script,
      pending: item.pending,
      note: item.note,
    })),
  };
}

function timestampId() {
  const now = new Date();
  const pad = (value) => String(value).padStart(2, "0");
  return (
    `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}` +
    `-${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}`
  );
}

async function writeCheckLog(outputDir, item) {
  const logDir = path.join(outputDir, "logs");
  await mkdir(logDir, { recursive: true });
  const fileName = `${item.id.replace(/[^a-zA-Z0-9._-]/g, "-")}.log`;
  const lines = [
    `# ${item.id} ${item.label}`,
    `status: ${item.status}`,
    `repo: ${item.repo}`,
    `cwd: ${item.cwd}`,
    `startedAt: ${item.startedAt}`,
    `finishedAt: ${item.finishedAt ?? "—"}`,
    `durationMs: ${item.durationMs}`,
    `exitCode: ${item.exitCode ?? "—"}`,
    item.command ? `command: ${item.command}` : `url: ${item.url}`,
    item.reason ? `reason: ${item.reason}` : "",
    "",
    "--- stdout ---",
    item.stdout || "(empty)",
    "",
    "--- stderr ---",
    item.stderr || "(empty)",
    "",
  ];
  await writeFile(path.join(logDir, fileName), lines.join("\n"), "utf8");
  return path.join("logs", fileName);
}

async function syncLatest(outDir, report, outputDir) {
  const latestDir = path.join(outDir, "latest");
  await cp(outputDir, latestDir, { recursive: true, force: true });

  const indexPath = path.join(outDir, "index.json");
  let entries = [];
  try {
    entries = JSON.parse(await readFile(indexPath, "utf8")).runs ?? [];
  } catch {
    entries = [];
  }
  const entry = {
    runId: report.metadata.runId,
    mode: report.metadata.mode,
    exitCode: report.metadata.exitCode,
    finishedAt: report.metadata.finishedAt,
    baseUrl: report.metadata.baseUrl,
    summary: report.summary,
    outputDir: path.relative(outDir, outputDir),
  };
  entries = entries.filter((item) => item.runId !== entry.runId);
  entries.push(entry);
  entries.sort((a, b) => b.finishedAt.localeCompare(a.finishedAt));
  await writeFile(
    indexPath,
    `${JSON.stringify({ runs: entries }, null, 2)}\n`,
    "utf8",
  );
}

/**
 * 执行一次评测。
 *
 * @param {object} options
 * @param {"static"|"integration"|"full"} [options.mode]
 * @param {Array} [options.checks] 检查项数组，默认 createDefaultChecks()
 * @param {string} [options.baseUrl] 网关基址，默认 DEFAULT_BASE_URL
 * @param {string} [options.cwd] SERVER 仓库根目录，默认进程目录
 * @param {object} [options.repos] 三仓根目录覆盖 { server, portal, platform }
 * @param {string} [options.outDir] 输出基目录
 * @param {string} [options.runId] 运行标识
 * @param {object} [options.probe] 运行时探测结果
 * @param {boolean} [options.dryRun] 不落盘（自测使用）
 * @param {boolean} [options.skipLatest] 不更新 latest 副本与索引
 */
export async function runEvaluation(options = {}) {
  const mode = options.mode ?? "full";
  if (!MODES.includes(mode)) {
    throw new Error(`--mode 必须是 ${MODES.join("|")}，收到: ${mode}`);
  }

  const baseUrl = options.baseUrl ?? process.env.BASE_URL ?? DEFAULT_BASE_URL;
  const repos = resolveRepos(options.repos ?? {});
  const rootCwd = options.cwd ?? repos.server;
  const checks = options.checks ?? createDefaultChecks({ baseUrl });
  const runId = options.runId ?? timestampId();
  const outDir =
    options.outDir ?? path.join(repos.server, "artifacts", "local-evaluation");
  const outputDir = path.join(outDir, runId);
  const probe = options.probe ?? { docker: null, databaseUrl: null };

  const selected = selectChecksForMode(checks, mode);
  const startedAt = new Date().toISOString();

  const results = [];
  for (const check of selected) {
    const item = await evaluateCheck(check, { repos, probe });
    results.push(item);
  }

  const summary = summarize(results);
  const exitCode = summary.requiredFail + summary.requiredBlocked > 0 ? 1 : 0;
  const finishedAt = new Date().toISOString();

  const report = {
    metadata: {
      runId,
      mode,
      baseUrl,
      repos,
      startedAt,
      finishedAt,
      node: process.version,
      platform: process.platform,
      exitCode,
      scopeNote:
        "static 为三仓 verify:local；integration 为 Compose/健康/L02/T01/T02/" +
        "D02/T03/清理链路。E01 验收结论以最终 full 运行结果为准。",
    },
    summary,
    checks: results,
  };

  if (!options.dryRun) {
    await mkdir(outputDir, { recursive: true });
    for (const item of results) {
      item.logFile = await writeCheckLog(outputDir, item);
    }
    await writeFile(
      path.join(outputDir, "evaluation.json"),
      `${JSON.stringify(report, null, 2)}\n`,
      "utf8",
    );
    await writeFile(
      path.join(outputDir, "evaluation.md"),
      renderMarkdown(report),
      "utf8",
    );
    if (!options.skipLatest) {
      await syncLatest(outDir, report, outputDir);
    }
  }

  return { exitCode, report, outputDir, results, summary };
}

function printUsage() {
  process.stdout.write(
    [
      "用法：node scripts/evaluate-local.mjs [选项]",
      "",
      "选项：",
      "  --mode static|integration|full  选择检查集合（默认 full）",
      "  --base-url <url>               网关基址（默认 http://127.0.0.1:8080）",
      "  --out <目录>                   输出基目录（默认 artifacts/local-evaluation）",
      "  --run-id <标识>                运行标识，作为输出子目录名",
      "  --list                         仅输出检查目录到 catalog.json，不执行",
      "  --help                         显示本帮助",
      "",
      "输出：<输出基目录>/<run-id>/evaluation.json、evaluation.md、logs/；",
      "      另维护 latest/ 稳定副本与 index.json 运行索引。",
    ].join("\n") + "\n",
  );
}

function parseArgs(argv) {
  const opts = {
    mode: "full",
    outDir: null,
    runId: null,
    baseUrl: null,
    list: false,
    help: false,
  };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--mode") opts.mode = argv[++i];
    else if (arg === "--out") opts.outDir = argv[++i];
    else if (arg === "--run-id") opts.runId = argv[++i];
    else if (arg === "--base-url") opts.baseUrl = argv[++i];
    else if (arg === "--list") opts.list = true;
    else if (arg === "--help" || arg === "-h") opts.help = true;
    else throw new Error(`未知参数: ${arg}`);
  }
  return opts;
}

const invokedDirectly =
  process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1];

if (invokedDirectly) {
  try {
    const opts = parseArgs(process.argv.slice(2));
    if (opts.help) {
      printUsage();
      process.exit(0);
    }

    const baseUrl = opts.baseUrl ?? process.env.BASE_URL ?? DEFAULT_BASE_URL;

    if (opts.list) {
      const checks = createDefaultChecks({ baseUrl });
      const outDir =
        opts.outDir ??
        path.join(resolveRepos().server, "artifacts", "local-evaluation");
      const outputDir = path.join(outDir, opts.runId ?? "catalog");
      await mkdir(outputDir, { recursive: true });
      await writeFile(
        path.join(outputDir, "catalog.json"),
        `${JSON.stringify(renderCatalog(checks), null, 2)}\n`,
        "utf8",
      );
      process.stdout.write(`[evaluate-local] 检查目录: ${outputDir}\n`);
      process.exit(0);
    }

    const { exitCode, summary, outputDir, report } = await runEvaluation({
      mode: opts.mode,
      baseUrl,
      outDir: opts.outDir,
      runId: opts.runId,
    });
    process.stdout.write(
      `[evaluate-local] run=${report.metadata.runId} ` +
        `mode=${report.metadata.mode} baseUrl=${report.metadata.baseUrl} ` +
        `PASS=${summary.pass} FAIL=${summary.fail} ` +
        `BLOCKED=${summary.blocked} exit=${exitCode}\n`,
    );
    process.stdout.write(`[evaluate-local] 报告目录: ${outputDir}\n`);
    process.exitCode = exitCode;
  } catch (error) {
    process.stderr.write(`[evaluate-local] ${error.message}\n`);
    process.exit(1);
  }
}

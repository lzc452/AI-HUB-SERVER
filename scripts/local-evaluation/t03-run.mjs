/**
 * T03 安全矩阵 + Outbox 单 Worker 消费证据探针（纯 ESM JS）。
 *
 * 安全实测（经本地 gateway 入口 BASE_URL，默认 8080，运行时覆盖 18080）：
 * - 401 ProblemDetails（匿名受保护端点）
 * - 403 CSRF_ORIGIN_REQUIRED / CSRF_TOKEN_INVALID
 * - 409 REPLAY_HEADERS_REQUIRED / REPLAY_TIMESTAMP_INVALID / REPLAY_DETECTED
 * - 403 NOT_AUTHORIZED（普通员工越权管理面）
 * - /v1 不套用浏览器 Cookie：仅带 Cookie 无 Bearer → 401 invalid_api_key
 * - /v1 豁免 Origin/nonce/CSRF：无这些头直达鉴权守卫
 *
 * Outbox：
 * - system.probe.requested 成功完成（单 Worker 单次消费）
 * - portal.app.draft.created 非法载荷 → 重试，attempts 递增、last_error 落库
 * - 未注册事件类型 → quarantined，last_error=OUTBOX_EVENT_TYPE_UNSUPPORTED
 *
 * 复跑：`$env:BASE_URL="http://127.0.0.1:18080"; node scripts/local-evaluation/t03-run.mjs`
 * 证据：artifacts/local-evaluation/T03/results.json、security-matrix.log、outbox-snapshot.json。
 */
import { join } from "node:path";
import { writeFileSync } from "node:fs";
import {
  BASE_URL,
  WORKER_METRICS_URL,
  evidenceDir,
  writeJsonEvidence,
  httpJson,
  login,
  mutatingHeaders,
  dbQuery,
  runId,
} from "./common.mjs";

const STAGE = "T03";
const RUN_ID = runId();
const cases = [];
const logLines = [];

function log(line) {
  const stamped = `[${new Date().toISOString()}] ${line}`;
  logLines.push(stamped);
  process.stdout.write(`${stamped}\n`);
}

function check(id, title, ok, details) {
  cases.push({ id, title, status: ok ? "pass" : "fail", details });
  log(`${id} ${ok ? "PASS" : "FAIL"} ${title}`);
}

function problemDetailsFields(body) {
  if (typeof body !== "object" || body === null) return {};
  const record = body;
  return {
    type: typeof record.type === "string",
    title: typeof record.title === "string",
    status: typeof record.status === "number",
    code: typeof record.code === "string",
    message: typeof record.message === "string",
    traceId: typeof record.traceId === "string",
  };
}

async function securityMatrix() {
  // 1. 匿名受保护端点 → 401 ProblemDetails
  const anon = await httpJson("/internal/portal/dashboard");
  const anonFields = problemDetailsFields(anon.body);
  check(
    "T03-SEC-01",
    "匿名访问受保护端点 401，ProblemDetails 字段齐备",
    anon.status === 401 &&
      anon.body?.code === "IDENTITY_CREDENTIALS_REQUIRED" &&
      Object.values(anonFields).every(Boolean) &&
      anon.headers.get("content-type")?.includes("application/problem+json") ===
        true,
    {
      status: anon.status,
      contentType: anon.headers.get("content-type"),
      body: anon.body,
      fields: anonFields,
    },
  );

  // 2. Origin 不匹配 → 403 CSRF_ORIGIN_REQUIRED（中间件纯 {code} 信封）
  const badOrigin = await httpJson("/internal/model-service/keys", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      origin: "http://evil.example",
    },
    body: "{}",
  });
  check(
    "T03-SEC-02",
    "写操作 Origin 不匹配 → 403 CSRF_ORIGIN_REQUIRED",
    badOrigin.status === 403 && badOrigin.body?.code === "CSRF_ORIGIN_REQUIRED",
    { status: badOrigin.status, body: badOrigin.body },
  );

  const employee = await login("DEMO-EMPLOYEE");
  log(`employee session ${employee.employeeId} established`);

  // 3. CSRF Cookie/Token 缺失 → 403 CSRF_TOKEN_INVALID
  const cookieWithoutCsrf = Object.entries(employee.cookies)
    .filter(([key]) => key !== "csrf_token")
    .map(([key, value]) => `${key}=${value}`)
    .join("; ");
  const noCsrf = await httpJson("/internal/model-service/keys", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      origin: BASE_URL,
      cookie: cookieWithoutCsrf,
      "x-employee-id": employee.employeeId,
      "x-session-id": employee.sessionId,
    },
    body: "{}",
  });
  check(
    "T03-SEC-03",
    "Origin 正确但缺 CSRF Cookie/Token → 403 CSRF_TOKEN_INVALID",
    noCsrf.status === 403 && noCsrf.body?.code === "CSRF_TOKEN_INVALID",
    { status: noCsrf.status, body: noCsrf.body },
  );

  // 4. CSRF 通过但缺重放头 → 409 REPLAY_HEADERS_REQUIRED
  const replayHeaders = mutatingHeaders(employee, {
    "x-request-nonce": undefined,
    "x-request-timestamp": undefined,
  });
  const missingReplay = await httpJson("/internal/model-service/keys", {
    method: "POST",
    headers: replayHeaders,
    body: "{}",
  });
  check(
    "T03-SEC-04",
    "缺 nonce/timestamp → 409 REPLAY_HEADERS_REQUIRED",
    missingReplay.status === 409 &&
      missingReplay.body?.code === "REPLAY_HEADERS_REQUIRED",
    { status: missingReplay.status, body: missingReplay.body },
  );

  // 5. 时间戳越界（10 分钟前）→ 409 REPLAY_TIMESTAMP_INVALID
  const skewHeaders = mutatingHeaders(employee, {
    "x-request-timestamp": new Date(Date.now() - 10 * 60 * 1000).toISOString(),
  });
  const skew = await httpJson("/internal/model-service/keys", {
    method: "POST",
    headers: skewHeaders,
    body: "{}",
  });
  check(
    "T03-SEC-05",
    "时间戳偏离时钟 >5 分钟 → 409 REPLAY_TIMESTAMP_INVALID",
    skew.status === 409 && skew.body?.code === "REPLAY_TIMESTAMP_INVALID",
    { status: skew.status, body: skew.body },
  );

  // 6. 同一 nonce 重复提交 → 第二次 409 REPLAY_DETECTED
  const reused = mutatingHeaders(employee);
  const replayNonce = reused["x-request-nonce"];
  const replayTimestamp = reused["x-request-timestamp"];
  const first = await httpJson("/internal/model-service/keys", {
    method: "POST",
    headers: reused,
    body: "{}",
  });
  const second = await httpJson("/internal/model-service/keys", {
    method: "POST",
    headers: {
      ...reused,
      "x-request-nonce": replayNonce,
      "x-request-timestamp": replayTimestamp,
    },
    body: "{}",
  });
  check(
    "T03-SEC-06",
    "同一 nonce 二次提交 → 409 REPLAY_DETECTED",
    second.status === 409 && second.body?.code === "REPLAY_DETECTED",
    {
      firstStatus: first.status,
      firstBody: first.body,
      secondStatus: second.status,
      secondBody: second.body,
    },
  );

  // 7. 普通员工越权全平台管理面 → 403 NOT_AUTHORIZED ProblemDetails
  //    （employee 角色自带本人维度 MODEL_SERVICE_KEY_MANAGE；全平台维度
  //     MODEL_SERVICE_KEY_MANAGE_ALL 仅 super_admin 持有，选 /admin/keys 做越权对照）。
  const forbidden = await httpJson("/internal/model-service/admin/keys", {
    method: "GET",
    headers: {
      "x-employee-id": employee.employeeId,
      "x-session-id": employee.sessionId,
    },
  });
  const forbiddenFields = problemDetailsFields(forbidden.body);
  check(
    "T03-SEC-07",
    "员工缺少 MODEL_SERVICE_KEY_MANAGE_ALL → 403 NOT_AUTHORIZED",
    forbidden.status === 403 &&
      forbidden.body?.code === "NOT_AUTHORIZED" &&
      Object.values(forbiddenFields).every(Boolean),
    {
      status: forbidden.status,
      contentType: forbidden.headers.get("content-type"),
      body: forbidden.body,
      fields: forbiddenFields,
    },
  );

  // 8. /v1 仅带浏览器 Cookie、无 Bearer → 401 invalid_api_key（Cookie 不被采纳）
  const cookieOnly = await httpJson("/v1/chat/completions", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      cookie: Object.entries(employee.cookies)
        .map(([key, value]) => `${key}=${value}`)
        .join("; "),
    },
    body: JSON.stringify({ model: "mock-local-model", messages: [] }),
  });
  check(
    "T03-SEC-08",
    "/v1 只带会话 Cookie 无 Bearer → 401 invalid_api_key（不套用浏览器 Cookie）",
    cookieOnly.status === 401 &&
      cookieOnly.body?.error?.code === "invalid_api_key",
    { status: cookieOnly.status, body: cookieOnly.body },
  );

  // 9. /v1 豁免 CSRF/重放：无 Origin、无 nonce、无 Cookie，直达鉴权守卫
  const exempt = await httpJson("/v1/models");
  check(
    "T03-SEC-09",
    "/v1 不要求 Origin/CSRF/nonce（未被中间件 403/409 拦截）",
    (exempt.status === 401 || exempt.status === 503) &&
      exempt.status !== 403 &&
      exempt.status !== 409,
    { status: exempt.status, body: exempt.body },
  );
}

async function findRow(key) {
  const rows = await dbQuery(
    `select id, event_type, status, attempts, claimed_by, last_error, completed_at, idempotency_key
     from outbox_events where idempotency_key = $1`,
    [key],
  );
  return rows[0];
}

async function insertProbeEvents() {
  const keys = {
    success: `t03:probe:${RUN_ID}:success`,
    retry: `t03:probe:${RUN_ID}:retry`,
    quarantine: `t03:probe:${RUN_ID}:quarantine`,
  };
  await dbQuery(
    `insert into outbox_events
       (event_type, aggregate_type, aggregate_id, payload, idempotency_key, status, attempts)
     values
       ($1,$2,$3,$4::jsonb,$5,'pending',0),
       ($6,$7,$8,$9::jsonb,$10,'pending',0),
       ($11,$12,$13,$14::jsonb,$15,'pending',0)`,
    [
      "system.probe.requested",
      "system",
      `t03-success-${RUN_ID}`,
      JSON.stringify({ source: "t03", runId: RUN_ID }),
      keys.success,
      "portal.app.draft.created",
      "portal_app",
      `t03-retry-${RUN_ID}`,
      JSON.stringify({}),
      keys.retry,
      "t03.unsupported.event",
      "system",
      `t03-quarantine-${RUN_ID}`,
      JSON.stringify({}),
      keys.quarantine,
    ],
  );
  return keys;
}

async function waitRow(key, predicate, timeoutMs = 30_000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const row = await findRow(key);
    if (row !== undefined && predicate(row)) return row;
    await new Promise((resolve) => setTimeout(resolve, 1000));
  }
  return findRow(key);
}

async function outboxEvidence() {
  const baseline = await dbQuery(
    `select status, count(*)::text as count from outbox_events group by status order by status`,
  );
  const keys = await insertProbeEvents();
  log(`probe outbox events inserted: ${JSON.stringify(keys)}`);

  const successRow = await waitRow(
    keys.success,
    (row) => row.status === "completed",
  );
  check(
    "T03-OB-01",
    "system.probe.requested 由单 Worker 消费完成，attempts=1",
    successRow?.status === "completed" && (successRow?.attempts ?? 0) === 1,
    { row: successRow },
  );

  const retryRow = await waitRow(keys.retry, (row) => row.attempts >= 2);
  check(
    "T03-OB-02",
    "非法载荷事件进入重试，attempts 递增且 last_error 落库",
    (retryRow?.attempts ?? 0) >= 2 && retryRow?.last_error !== null,
    { row: retryRow },
  );

  const quarantineRow = await waitRow(
    keys.quarantine,
    (row) => row.status === "quarantined",
  );
  check(
    "T03-OB-03",
    "未注册事件类型被隔离，last_error=OUTBOX_EVENT_TYPE_UNSUPPORTED",
    quarantineRow?.status === "quarantined" &&
      quarantineRow?.last_error === "OUTBOX_EVENT_TYPE_UNSUPPORTED",
    { row: quarantineRow },
  );

  const probeRows = await dbQuery(
    `select id, event_type, status, attempts, claimed_by, last_error, completed_at, idempotency_key
     from outbox_events where idempotency_key like $1 order by idempotency_key`,
    [`t03:probe:${RUN_ID}:%`],
  );
  const consumers = [
    ...new Set(probeRows.map((row) => row.claimed_by).filter(Boolean)),
  ];
  const activeConsumers = (
    await dbQuery(
      `select distinct claimed_by from outbox_events where claimed_by is not null`,
    )
  ).map((row) => row.claimed_by);
  check(
    "T03-OB-04",
    "探针事件只出现单一 Worker 标识，无第二组重复消费",
    consumers.length <= 1 && activeConsumers.length <= 1,
    { consumers, activeConsumers, probeRows },
  );

  let metricsStatus = null;
  let metricsSnippet = "";
  try {
    const metrics = await httpJson(`${WORKER_METRICS_URL}/internal/metrics`);
    metricsStatus = metrics.status;
    metricsSnippet = metrics.rawText.slice(0, 1200);
  } catch (error) {
    metricsSnippet = `metrics fetch failed: ${error instanceof Error ? error.message : String(error)}`;
  }
  check("T03-OB-05", "Worker metrics 端点真实可达", metricsStatus === 200, {
    metricsStatus,
    snippet: metricsSnippet,
  });

  writeJsonEvidence(STAGE, "outbox-snapshot.json", {
    runId: RUN_ID,
    baselineByStatus: baseline,
    probeRows,
    consumers,
    activeConsumers,
    metricsStatus,
    metricsSnippet,
  });
}

async function main() {
  log(`BASE_URL=${BASE_URL} RUN_ID=${RUN_ID}`);
  await securityMatrix();
  await outboxEvidence();

  const failed = cases.filter((item) => item.status === "fail");
  const exitCode = failed.length === 0 ? 0 : 1;
  const summary = {
    stage: STAGE,
    runId: RUN_ID,
    baseUrl: BASE_URL,
    finishedAt: new Date().toISOString(),
    total: cases.length,
    passed: cases.filter((item) => item.status === "pass").length,
    failed: failed.length,
    exitCode,
    cases,
  };
  writeJsonEvidence(STAGE, "results.json", summary);
  writeFileSync(
    join(evidenceDir(STAGE), "security-matrix.log"),
    `${logLines.join("\n")}\n`,
    "utf8",
  );
  log(`SUMMARY passed=${summary.passed} failed=${summary.failed}`);
  process.exitCode = exitCode;
}

await main().catch((error) => {
  log(`FATAL ${error instanceof Error ? error.message : String(error)}`);
  process.exitCode = 1;
});

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

/**
 * T-P8-054 部署、回滚门禁与健康检查只读核对。
 *
 * 仅静态核对本机拓扑/探针/门禁/不可变清单；不连接生产、不执行部署/回滚/迁移/容器写操作。
 * 外部主机/DNS/证书/告警接收人/演练证据未连通，一律按缺口登记，不宣告健康检查成功。
 */

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), "..");

function read(relativePath) {
  return readFileSync(join(repoRoot, relativePath), "utf8");
}

const COMPOSE = read("compose.yaml");
const COMPOSE_PROD = read("compose.production.yaml");
const NGINX_PROD = read("infra/docker/nginx.production.conf");
const HEALTH_CONTROLLER = read(
  "packages/server/src/system/health/health.controller.ts",
);
const HEALTH_READER = read(
  "packages/server/src/system/health/health.reader.ts",
);
const RELEASE_GATE = read("scripts/production/release-gate.mjs");
const ROLLBACK_GATE = read("scripts/production/rollback-gate.mjs");
const RELEASE_MANIFEST = read("scripts/production/release-manifest.mjs");
const VERIFY_WF = read(".github/workflows/verify.yml");
const RELEASE_WF = read(".github/workflows/release.yml");
const DOC = read("docs/execution/T-P8-054-deploy-rollback-health-outline.md");

function serviceBlock(compose, service) {
  const marker = `  ${service}:\n`;
  const start = compose.indexOf(marker);
  assert.ok(start >= 0, `compose 缺服务块 ${service}`);
  const rest = compose.slice(start + marker.length);
  const next = rest.search(/^  \S/m);
  return next >= 0 ? rest.slice(0, next) : rest;
}

test("拓扑与反向代理路由：/internal/ /v1/ 与 /healthz 结构对齐", () => {
  for (const service of [
    "postgres",
    "garage",
    "clamav",
    "api",
    "worker",
    "proxy",
  ]) {
    assert.ok(
      COMPOSE.includes(`  ${service}:`),
      `dev compose 缺服务 ${service}`,
    );
  }
  assert.ok(NGINX_PROD.includes("location /internal/"), "/internal/ 路由存在");
  assert.ok(NGINX_PROD.includes("location /v1/"), "/v1/ 路由存在");
  assert.ok(
    NGINX_PROD.includes("location = /healthz"),
    "/healthz 探针路由存在",
  );
  assert.ok(
    NGINX_PROD.includes("/internal/metrics"),
    "metrics 公网入口有 403 约束",
  );
});

test("探针现状：live/ready 端点存在；ready 仅覆盖 PG；Worker 无 ready，生产 compose 无健康检查", () => {
  assert.ok(HEALTH_CONTROLLER.includes('@Get("live")'), "live 端点存在");
  assert.ok(HEALTH_CONTROLLER.includes('@Get("ready")'), "ready 端点存在");
  assert.ok(HEALTH_READER.includes("databaseCheck"), "ready 依赖数据库检查");
  assert.ok(HEALTH_READER.includes("postgres"), "ready 检查项仅 postgres");
  assert.ok(
    !HEALTH_READER.toLowerCase().includes("garage"),
    "ready 未覆盖对象存储",
  );
  assert.ok(
    !HEALTH_READER.toLowerCase().includes("clamav"),
    "ready 未覆盖杀毒扫描",
  );
  assert.ok(
    !HEALTH_READER.toLowerCase().includes("gateway"),
    "ready 未覆盖 LLM 网关",
  );

  const apiProd = serviceBlock(COMPOSE_PROD, "api");
  assert.ok(apiProd.includes("health/live"), "api 生产健康检查接 live");
  assert.ok(!apiProd.includes("health/ready"), "api 生产健康检查未接 ready");

  const workerProd = serviceBlock(COMPOSE_PROD, "worker");
  assert.ok(
    !workerProd.includes("healthcheck"),
    "Worker 生产 compose 无健康检查",
  );
  assert.ok(!workerProd.includes("health/ready"), "Worker 无 ready 探针");
});

test("发布/回滚门禁：不可变摘要、SBOM/出处、前向兼容与禁自动 down 迁移落码", () => {
  assert.ok(RELEASE_GATE.includes("@sha256:"), "发布门禁校验不可变摘要");
  assert.ok(RELEASE_GATE.includes("sbomPath"), "发布门禁要求 SBOM 证据");
  assert.ok(RELEASE_GATE.includes("provenancePath"), "发布门禁要求出处证据");
  assert.ok(RELEASE_GATE.includes("forwardCompatible"), "迁移计划要求前向兼容");
  assert.ok(RELEASE_GATE.includes(":latest"), "发布门禁拒绝 latest 可变标签");

  assert.ok(
    ROLLBACK_GATE.includes("forward-fix"),
    "回滚数据库模式限定 forward-fix",
  );
  assert.ok(ROLLBACK_GATE.includes("backupId"), "回滚要求备份标识");
  assert.ok(
    ROLLBACK_GATE.includes("restoreVerificationPath"),
    "回滚要求恢复验证证据",
  );
  assert.ok(ROLLBACK_GATE.includes("approvalMarker"), "回滚要求审批标记");
  assert.ok(ROLLBACK_GATE.includes("dryRun"), "回滚先 dry-run");
  assert.ok(ROLLBACK_GATE.includes("fencingRequired"), "回滚要求写隔离");
  assert.ok(
    ROLLBACK_GATE.includes("NO_AUTOMATIC_DOWN_MIGRATION"),
    "禁止自动 down 迁移",
  );

  for (const service of ["api", "worker"]) {
    assert.ok(
      RELEASE_MANIFEST.includes(`"${service}"`),
      `清单含服务 ${service}`,
    );
  }
  assert.ok(RELEASE_MANIFEST.includes(":latest"), "清单含 latest 拒绝规则");
});

test("CI 契约：verify 跑发布/回滚门禁；release 出三镜像 SBOM/出处与不可变清单", () => {
  assert.ok(
    VERIFY_WF.includes("release-gate.mjs --contract"),
    "verify 接入发布门禁",
  );
  assert.ok(
    VERIFY_WF.includes("rollback-gate.mjs --contract"),
    "verify 接入回滚门禁",
  );
  assert.ok(
    VERIFY_WF.includes("forward-fix"),
    "verify 以 forward-fix 校验回滚契约",
  );
  assert.ok(VERIFY_WF.includes("--sbom"), "构建请求 SBOM");
  assert.ok(VERIFY_WF.includes("--provenance"), "构建请求出处");

  assert.ok(RELEASE_WF.includes("sbom: true"), "release 推送携带 SBOM");
  assert.ok(
    RELEASE_WF.includes("provenance: mode=max"),
    "release 推送携带出处",
  );
  assert.ok(
    RELEASE_WF.includes("release-manifest.mjs"),
    "release 生成不可变清单",
  );
  assert.ok(
    RELEASE_WF.includes("production-approval"),
    "生产发布为人工审批检查点",
  );
});

test("执行文档登记拓扑/探针/门禁结论与生产前置条件缺口", () => {
  for (const marker of [
    "live",
    "ready",
    "healthz",
    "Worker",
    "forward-fix",
    "前向兼容",
    "不可变",
    "RPO",
    "RTO",
    "99.5",
    "DNS",
    "证书",
    "告警",
    "主机",
    "演练",
    "SBOM",
    "未验证",
    "缺口",
    "草案",
  ]) {
    assert.ok(DOC.includes(marker), `文档缺标记 ${marker}`);
  }
});

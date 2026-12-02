import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

/**
 * T-P3-023 TRACE 五维评测现状/边界静态校验。
 *
 * 只读后端源码：核对本机不存在评测读模型/表/契约/端点。
 * 有证据才实现公开只读；本轮无后端评测来源，不编造五维分数、评语或报告。
 * 不连数据库、不执行 migrate/seed/verify。
 */

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), "..");

function read(relativePath) {
  return readFileSync(join(repoRoot, relativePath), "utf8");
}

function readDirSources(relativeDir, filter) {
  return readdirSync(join(repoRoot, relativeDir))
    .filter(filter)
    .map((name) => read(join(relativeDir, name)))
    .join("\n");
}

const CONTROLLER = read("packages/server/src/portal/portal.controller.ts");
const SERVICE = read("packages/server/src/portal/portal.service.ts");
const REPOSITORY = read("packages/server/src/portal/portal.repository.ts");
const TYPES = read("packages/server/src/portal/portal.types.ts");
const E2E = read("apps/api/test/portal-anonymous.e2e-spec.ts");
const SCHEMA = read("packages/database/src/schema.ts");
const CONTRACTS = readDirSources(
  "packages/contracts/src",
  (name) => name.endsWith(".ts") && !name.endsWith(".test.ts"),
);
const MIGRATIONS = readDirSources("packages/database/src/migrations", (name) =>
  name.endsWith(".ts"),
);

/** TRACE 五维与评语/雷达字段键（目标登记，本机无列证据）。 */
const EVAL_FIELD_KEYS = [
  "trustScore",
  "reliabilityScore",
  "applicabilityScore",
  "complianceScore",
  "effectivenessScore",
  "reliability",
  "applicability",
  "effectiveness",
  "radar",
  "userReason",
  "userSummary",
  "dimensionScore",
  "overallRating",
];

test("Portal 未注册评测读端点、服务方法或仓储查询", () => {
  assert.ok(!/evaluation/i.test(CONTROLLER), "控制器不应出现 evaluation 路由");
  assert.ok(
    !/listEvaluation|getEvaluation|evaluation/i.test(SERVICE),
    "服务层不应出现评测读方法",
  );
  assert.ok(!/evaluation/i.test(REPOSITORY), "仓储层不应出现评测表查询");
});

test("契约层无 TRACE 评测 DTO/类型与五维字段", () => {
  assert.ok(!/Evaluation[A-Za-z]*\b/.test(CONTRACTS), "契约不应导出评测类型");
  for (const key of EVAL_FIELD_KEYS) {
    assert.ok(!CONTRACTS.includes(key), `契约不应投影评测字段 ${key}`);
  }
});

test("数据库层无评测表、迁移与五维分数列", () => {
  assert.ok(!/evaluation/i.test(SCHEMA), "schema 不应声明评测表接口");
  assert.ok(!/create table[^\n]*eval/i.test(MIGRATIONS), "迁移不应新建评测表");
  for (const column of [
    "trust_score",
    "reliability_score",
    "applicability_score",
    "compliance_score",
    "effectiveness_score",
    "radar",
  ]) {
    assert.ok(!MIGRATIONS.includes(column), `迁移不应含五维分数列 ${column}`);
  }
});

test("Portal 投影类型不含五维分数/评语/雷达字段", () => {
  for (const key of EVAL_FIELD_KEYS) {
    assert.ok(!TYPES.includes(key), `Portal 类型不应投影评测字段 ${key}`);
  }
});

test("安全扫描状态由 scan_status 聚合，不冒充 TRACE 评测分数", () => {
  const securityBlock = REPOSITORY.includes("securityStatus")
    ? REPOSITORY.slice(
        REPOSITORY.indexOf("securityStatus") - 280,
        REPOSITORY.indexOf("securityStatus") + 240,
      )
    : "";
  assert.ok(securityBlock.includes("scanStatus"), "安全状态应源自扫描状态字段");
  for (const key of EVAL_FIELD_KEYS) {
    assert.ok(
      !securityBlock.includes(key),
      `安全状态聚合块不应混入评测字段 ${key}`,
    );
  }
  // 需求域 priority_score / data_compliance_risk 不被 Portal 评测投影复用。
  assert.ok(!TYPES.includes("priorityScore"));
  assert.ok(!TYPES.includes("dataComplianceRisk"));
});

test("边界用例：未注册的评测端点返回 404，不当作已实现", () => {
  assert.ok(E2E.includes("/evaluation"));
  assert.ok(E2E.includes("评测端点未注册"));
});

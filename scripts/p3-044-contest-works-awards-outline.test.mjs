import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

/**
 * T-P6-044 参赛作品与荣誉榜轮廓静态校验。
 *
 * 大赛作品列表/奖项本机无模型，断言无路由/契约/表/迁移落地；实测拼写 trasce/trasceScore
 * 原样保留，不被规范化为 trace。
 */

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), "..");

function read(relativePath) {
  return readFileSync(join(repoRoot, relativePath), "utf8");
}

const CONTROLLER = read("packages/server/src/portal/portal.controller.ts");
const REPOSITORY = read("packages/server/src/portal/portal.repository.ts");
const SERVICE = read("packages/server/src/portal/portal.service.ts");
const CONTRACTS = read("packages/contracts/src/index.ts");
const SCHEMA = read("packages/database/src/schema.ts");
const DOC = read("docs/execution/T-P6-044-contest-works-awards-outline.md");

const migrations = readdirSync(
  join(repoRoot, "packages/database/src/migrations"),
);

test("作品/奖项域本机无数据面：无路由、无契约类型、无表、无迁移", () => {
  assert.ok(!CONTROLLER.toLowerCase().includes("contest"), "控制器无大赛路由");
  assert.ok(!SERVICE.toLowerCase().includes("contest"), "服务层无大赛方法");
  assert.ok(!REPOSITORY.toLowerCase().includes("contest"), "仓储层无大赛查询");
  assert.ok(!CONTRACTS.toLowerCase().includes("contest"), "契约层无大赛类型");
  assert.ok(!SCHEMA.toLowerCase().includes("contest"), "schema 无大赛表");
  assert.ok(!SCHEMA.toLowerCase().includes("award"), "schema 无奖项表");
  assert.ok(
    !migrations.some((file) => /contest|award|trasce/.test(file.toLowerCase())),
    "无大赛作品/奖项迁移",
  );
});

test("实测拼写 trasce/trasceScore 原样保留，未被规范化为 trace", () => {
  assert.ok(DOC.includes("sort=trasce"), "保留排序参数拼写 trasce");
  assert.ok(DOC.includes("trasceScore"), "保留字段拼写 trasceScore");
  // 生产源码不得出现规范化后的字段/参数拼写（文档可在说明中引用禁写变体）。
  for (const source of [CONTROLLER, SERVICE, REPOSITORY, CONTRACTS]) {
    assert.ok(!source.includes("traceScore"), "源码不得出现 traceScore");
    assert.ok(!source.includes("sort=trace"), "源码不得出现 sort=trace");
  }
});

test("周榜仍是唯一既有投票模型，未被冒充为大赛作品/奖项", () => {
  assert.ok(REPOSITORY.includes("listHunt"), "既有周榜仓储保留");
  assert.ok(
    !REPOSITORY.toLowerCase().includes("final-awards"),
    "无奖项仓储方法",
  );
});

test("执行文档登记作品/奖项字段、样本计数、赛道页签与未验证边界", () => {
  for (const marker of [
    "total=1432",
    "awardCounts",
    "gold",
    "silver",
    "bronze",
    "sparkle",
    "awardTier",
    "awardName",
    "skillSlug",
    "ownerHandle",
    "ownerNickname",
    "awardedAt",
    "seasonNumber",
    "contestId",
    "priority",
    "joinedAt",
    "summaryZh",
    "downloads",
    "stars",
    "namespace",
    "category",
    "final-awards",
    "赛道",
    "页签",
    "草案",
    "未验证",
    "历史赛季",
  ]) {
    assert.ok(DOC.includes(marker), `文档缺标记 ${marker}`);
  }
});

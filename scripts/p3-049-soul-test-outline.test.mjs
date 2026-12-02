import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

/**
 * T-P7-049 SOUL 性格测试题目结构轮廓静态校验。
 *
 * activity/soul 域本机无模型，断言无路由/契约/表/迁移落地；本机登录闸门仅作参照，
 * 不实现 souls/pick 写链路，不补全题库题面/选项/结果映射。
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
const DOC = read("docs/execution/T-P7-049-soul-test-outline.md");

const migrations = readdirSync(
  join(repoRoot, "packages/database/src/migrations"),
);

const ROUTE_RE = /\n  @(?:Get|Post|Put|Patch|Delete)\(/;

function methodBlock(source, marker, nextRe = ROUTE_RE) {
  const start = source.indexOf(marker);
  assert.ok(start >= 0, `未找到方法块 ${marker}`);
  const rest = source.slice(start + marker.length);
  const m = nextRe.exec(rest);
  return m
    ? source.slice(start, start + marker.length + m.index)
    : source.slice(start);
}

test("SOUL 测试/活动域本机无数据面：无路由、无契约类型、无表、无迁移", () => {
  const needle = [
    "soul",
    "activity",
    "souls/pick",
    "draw-state",
    "combinations",
    "persona",
  ];
  for (const source of [CONTROLLER, SERVICE, REPOSITORY]) {
    const lower = source.toLowerCase();
    for (const term of needle) {
      assert.ok(!lower.includes(term), `源码命中活动域标记 ${term}`);
    }
  }
  assert.ok(!CONTRACTS.toLowerCase().includes("soul"), "契约层无 SOUL 类型");
  assert.ok(!SCHEMA.toLowerCase().includes("soul"), "schema 无 SOUL 表");
  assert.ok(
    !migrations.some((file) =>
      /soul|activity|persona/.test(file.toLowerCase()),
    ),
    "无活动域迁移",
  );
});

test("本机登录闸门仅作参照，不冒充 souls/pick 写链路", () => {
  const vote = methodBlock(CONTROLLER, '@Post("apps-hunt/votes")');
  assert.ok(vote.includes("@CurrentActor()"), "既有写链路为登录闸门");

  const list = methodBlock(CONTROLLER, '@Get("apps-hunt")');
  assert.ok(list.includes("@OptionalAuth()"), "既有读链路匿名可读");

  assert.ok(!CONTROLLER.includes("20260415"), "控制器无活动日期段路径");
});

test("执行文档登记题量/进度/选项/结果页轮廓与未验证边界", () => {
  for (const marker of [
    "1/15",
    "15",
    "上一题",
    "disabled",
    "A/B/C",
    "A–D",
    "YYDS",
    "神人",
    "查看 Soul",
    "设定解读",
    "推荐原因",
    "souls/pick",
    "/souls",
    "20260415",
    "题库",
    "映射",
    "刷新",
    "重置",
    "401",
    "未验证",
    "草案",
  ]) {
    assert.ok(DOC.includes(marker), `文档缺标记 ${marker}`);
  }
});

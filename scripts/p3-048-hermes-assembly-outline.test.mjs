import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

/**
 * T-P7-048 Hermes 两步装配落地页与 Soul 轮播轮廓静态校验。
 *
 * activity/hermes 域本机无模型，断言无路由/契约/表/迁移落地；既有匿名/登录闸门仅作参照，
 * 不实现 combinations/draw-state 端点，不补全组合推荐结果、16 Soul 字段或抽取次数状态。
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
const DOC = read("docs/execution/T-P7-048-hermes-assembly-outline.md");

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

test("Hermes/活动域本机无数据面：无路由、无契约类型、无表、无迁移", () => {
  const needle = [
    "soul",
    "hermes",
    "activity",
    "combinations",
    "draw-state",
    "persona",
  ];
  for (const source of [CONTROLLER, SERVICE, REPOSITORY]) {
    const lower = source.toLowerCase();
    for (const term of needle) {
      assert.ok(!lower.includes(term), `源码命中活动域标记 ${term}`);
    }
  }
  assert.ok(
    !CONTRACTS.toLowerCase().includes("hermes"),
    "契约层无 Hermes 类型",
  );
  assert.ok(!SCHEMA.toLowerCase().includes("hermes"), "schema 无 Hermes 表");
  assert.ok(
    !migrations.some((file) =>
      /hermes|soul|activity|combinations/.test(file.toLowerCase()),
    ),
    "无活动域迁移",
  );
});

test("本机既有闸门仅作参照，不冒充 combinations 登录边界", () => {
  const list = methodBlock(CONTROLLER, '@Get("apps-hunt")');
  assert.ok(list.includes("@OptionalAuth()"), "既有读链路匿名可读");

  const vote = methodBlock(CONTROLLER, '@Post("apps-hunt/votes")');
  assert.ok(vote.includes("@CurrentActor()"), "既有写链路登录闸门");

  assert.ok(!CONTROLLER.includes("20260415"), "控制器无活动日期段路径");
});

test("执行文档登记两步流程/轮播字段/盲盒说明/401 边界与未验证条目", () => {
  for (const marker of [
    "选择 Soul",
    "选择技能包",
    "16",
    "每日 3 次",
    "盲盒",
    "人设解读",
    "短评",
    "上一页",
    "下一页",
    "抽取Soul卡",
    "下一步",
    "combinations",
    "draw-state",
    "20260415",
    "401",
    "unauthorized",
    "Hermes",
    "OpenClaw",
    "YYDS",
    "未验证",
    "草案",
  ]) {
    assert.ok(DOC.includes(marker), `文档缺标记 ${marker}`);
  }
});

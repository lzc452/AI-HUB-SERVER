import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

/**
 * T-P6-045 我的参赛空态与赛果阶段轮廓静态校验。
 *
 * my-entries/大赛域本机无模型，断言无路由/契约/表/迁移落地；本机登录闸门与周榜状态枚举仅作
 * 参照，不与大赛赛季状态机混用。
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
const DOC = read("docs/execution/T-P6-045-my-entries-empty-state-outline.md");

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

test("我的参赛/大赛域本机无数据面：无路由、无契约类型、无表、无迁移", () => {
  assert.ok(
    !CONTROLLER.toLowerCase().includes("my-entries"),
    "控制器无我的参赛路由",
  );
  assert.ok(!CONTROLLER.toLowerCase().includes("contest"), "控制器无大赛路由");
  assert.ok(
    !SERVICE.toLowerCase().includes("myentries"),
    "服务层无我的参赛方法",
  );
  assert.ok(
    !REPOSITORY.toLowerCase().includes("myentries"),
    "仓储层无我的参赛查询",
  );
  assert.ok(!CONTRACTS.toLowerCase().includes("contest"), "契约层无大赛类型");
  assert.ok(!SCHEMA.toLowerCase().includes("contest"), "schema 无大赛表");
  assert.ok(
    !migrations.some((file) => /contest|my_entries/.test(file.toLowerCase())),
    "无大赛域迁移",
  );
});

test("本机登录闸门与周榜状态枚举仅作参照，不与大赛状态机混用", () => {
  const vote = methodBlock(CONTROLLER, '@Post("apps-hunt/votes")');
  assert.ok(vote.includes("@CurrentActor()"), "投票写链路为登录闸门");

  const list = methodBlock(CONTROLLER, '@Get("apps-hunt")');
  assert.ok(list.includes("@OptionalAuth()"), "周榜列表匿名可读");

  assert.ok(
    SCHEMA.includes('"scheduled" | "active" | "closed"'),
    "周榜周期状态枚举为 scheduled/active/closed",
  );
});

test("执行文档登记 401/空态/赛果禁用/参赛规则与未验证边界", () => {
  for (const marker of [
    "my-entries",
    "401",
    "暂无参赛作品",
    "result",
    "disabled",
    "5 个",
    "不可重复",
    "创意脑洞",
    "实用刚需",
    "禁止内容",
    "外链",
    "投稿",
    "投票",
    "草案",
    "未验证",
    "scheduled",
    "active",
    "closed",
  ]) {
    assert.ok(DOC.includes(marker), `文档缺标记 ${marker}`);
  }
});

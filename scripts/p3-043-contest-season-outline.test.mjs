import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

/**
 * T-P6-043 大赛赛季信息与统计轮廓静态校验。
 *
 * 核对本机 apps-hunt 周榜匿名只读、表/条目投影、受众可见性、排序与投票登录闸门；大赛
 * info/seasons/school-heat/joined 本机无模型，断言无路由/契约/表/迁移落地。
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
const DOC = read("docs/execution/T-P6-043-contest-season-outline.md");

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

test("周榜列表匿名可读、投票写链路登录闸门", () => {
  const list = methodBlock(CONTROLLER, '@Get("apps-hunt")');
  assert.ok(list.includes("@OptionalAuth()"));
  assert.ok(list.includes("@CurrentActorOrNull()"));
  assert.ok(list.includes("this.portal.hunt(actor ?? null)"));

  const vote = methodBlock(CONTROLLER, '@Post("apps-hunt/votes")');
  assert.ok(vote.includes("@CurrentActor()"));
  assert.ok(!vote.includes("@OptionalAuth()"));
});

test("周榜仓储覆盖 active/closed 期次、published 条目、受众可见性与投票投影", () => {
  const list = methodBlock(REPOSITORY, "async listHunt(", /\n  async /);
  assert.ok(list.includes("portal_app_hunt_periods"));
  assert.ok(list.includes("portal_app_hunt_entries"));
  assert.ok(list.includes("portal_app_hunt_votes"));
  assert.ok(list.includes("p.status in ('active', 'closed')"));
  assert.ok(list.includes("a.status = 'published'"));
  assert.ok(list.includes("audienceVisibilityCondition"));
  assert.ok(list.includes('as "voteCount"'));
  assert.ok(list.includes('as "hasVoted"'));
  assert.ok(list.includes('"voteCount" desc'));
});

test("周榜服务层把 actor 原样透传仓储", () => {
  const block = methodBlock(
    SERVICE,
    "hunt(actor: ActorContext | null)",
    /\n  [a-zA-Z]/,
  );
  assert.ok(block.includes("this.repository.listHunt(actor)"));
});

test("大赛域本机无数据面：无路由、无契约类型、无表、无迁移", () => {
  assert.ok(!CONTROLLER.toLowerCase().includes("contest"), "控制器无大赛路由");
  assert.ok(!SERVICE.toLowerCase().includes("contest"), "服务层无大赛方法");
  assert.ok(!REPOSITORY.toLowerCase().includes("contest"), "仓储层无大赛查询");
  assert.ok(!CONTRACTS.toLowerCase().includes("contest"), "契约层无大赛类型");
  assert.ok(!SCHEMA.toLowerCase().includes("contest"), "schema 无大赛表");
  assert.ok(!SCHEMA.toLowerCase().includes("season"), "schema 无赛季表");
  assert.ok(!SCHEMA.toLowerCase().includes("school"), "schema 无校园表");
  assert.ok(
    !migrations.some((file) =>
      /contest|season|award|school/.test(file.toLowerCase()),
    ),
    "无大赛域迁移",
  );
});

test("执行文档登记 info/seasons/heat/joined 字段、样本统计与未验证边界", () => {
  for (const marker of [
    "contestId",
    "seasonNumber",
    "status",
    "startDate",
    "endDate",
    "submissionEndDate",
    "resultDate",
    "nextSeasonStart",
    "sponsors",
    "stats",
    "awards",
    "entryCount",
    "totalAuthors",
    "seasons",
    "schoolName",
    "joined",
    "trasceScore",
    "apps-hunt",
    "listHunt",
    "voteCount",
    "hasVoted",
    "匿名",
    "投票",
    "草案",
    "未验证",
    "报名",
    "投稿",
  ]) {
    assert.ok(DOC.includes(marker), `文档缺标记 ${marker}`);
  }
});
